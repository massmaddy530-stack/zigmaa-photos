"""Super Admin platform endpoints — overview, all-events storage breakdown, cleanup & server health."""

from __future__ import annotations

import logging
import shutil
import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from app.api.deps import SessionDep, StorageDep
from app.core.security import require_admin
from app.models import Event, FaceEmbedding, Photo, PhotoWatermarkDerivative
from app.services.storage import StorageError

logger = logging.getLogger(__name__)

SUPERADMIN_EMAIL = "zigmaatech@gmail.com"

router = APIRouter(
    prefix="/api/v1/superadmin",
    tags=["superadmin"],
    dependencies=[Depends(require_admin)],
)


def _require_superadmin(x_user_email: str | None) -> None:
    if not x_user_email or x_user_email.strip().lower() != SUPERADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super Admin access required")


def _server_stats() -> dict:
    disk_total_gb = 0.0
    disk_used_gb = 0.0
    disk_percent = 0.0
    try:
        du = shutil.disk_usage("/")
        disk_total_gb = round(du.total / (1024 ** 3), 1)
        disk_used_gb = round(du.used / (1024 ** 3), 1)
        disk_percent = round((du.used / du.total) * 100, 1) if du.total else 0.0
    except Exception:
        pass

    mem_total_gb = 0.0
    mem_used_gb = 0.0
    mem_percent = 0.0
    try:
        meminfo: dict[str, int] = {}
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                parts = line.split(":")
                if len(parts) == 2:
                    val = parts[1].strip().split()[0]
                    if val.isdigit():
                        meminfo[parts[0]] = int(val)
        total_kb = meminfo.get("MemTotal", 0)
        avail_kb = meminfo.get("MemAvailable", 0)
        if total_kb > 0:
            used_kb = max(0, total_kb - avail_kb)
            mem_total_gb = round(total_kb / (1024 ** 2), 2)
            mem_used_gb = round(used_kb / (1024 ** 2), 2)
            mem_percent = round((used_kb / total_kb) * 100, 1)
    except Exception:
        pass

    return {
        "disk_total_gb": disk_total_gb,
        "disk_used_gb": disk_used_gb,
        "disk_percent": disk_percent,
        "mem_total_gb": mem_total_gb,
        "mem_used_gb": mem_used_gb,
        "mem_percent": mem_percent,
    }


@router.get("/overview")
async def superadmin_overview(
    session: SessionDep,
    x_user_email: Annotated[str | None, Header(alias="X-User-Email")] = None,
) -> dict:
    _require_superadmin(x_user_email)

    total_events = (await session.execute(select(func.count(Event.id)))).scalar_one()
    total_photos = (await session.execute(select(func.count(Photo.id)))).scalar_one()
    total_faces = (await session.execute(select(func.count(FaceEmbedding.id)))).scalar_one()
    total_bytes = (
        await session.execute(select(func.coalesce(func.sum(Photo.size_bytes), 0)))
    ).scalar_one()

    # Per-studio breakdown
    studio_rows = (
        await session.execute(
            select(
                Event.owner_email,
                func.count(func.distinct(Event.id)).label("events_count"),
                func.count(Photo.id).label("photos_count"),
                func.coalesce(func.sum(Photo.size_bytes), 0).label("storage_bytes"),
            )
            .outerjoin(Photo, Photo.event_id == Event.id)
            .group_by(Event.owner_email)
        )
    ).all()

    by_studio: dict[str, dict[str, int]] = {}
    for r in studio_rows:
        key = (r.owner_email or "unassigned").strip().lower()
        cur = by_studio.setdefault(key, {"events_count": 0, "photos_count": 0, "storage_bytes": 0})
        cur["events_count"] += int(r.events_count)
        cur["photos_count"] += int(r.photos_count)
        cur["storage_bytes"] += int(r.storage_bytes)

    # All events with counts & sizes
    event_rows = (
        await session.execute(
            select(
                Event.id,
                Event.slug,
                Event.name,
                Event.owner_email,
                Event.status,
                Event.created_at,
                Event.guest_link_expires_at,
                func.count(Photo.id).label("photo_count"),
                func.coalesce(func.sum(Photo.size_bytes), 0).label("storage_bytes"),
            )
            .outerjoin(Photo, Photo.event_id == Event.id)
            .group_by(Event.id)
            .order_by(Event.created_at.desc())
            .limit(200)
        )
    ).all()

    events_list = [
        {
            "id": str(r.id),
            "slug": r.slug,
            "name": r.name,
            "owner_email": r.owner_email or "unassigned",
            "status": r.status.value if hasattr(r.status, "value") else str(r.status),
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "guest_link_expires_at": r.guest_link_expires_at.isoformat() if r.guest_link_expires_at else None,
            "photo_count": int(r.photo_count),
            "storage_bytes": int(r.storage_bytes),
        }
        for r in event_rows
    ]

    return {
        "totals": {
            "events": int(total_events),
            "photos": int(total_photos),
            "faces": int(total_faces),
            "storage_bytes": int(total_bytes),
        },
        "by_studio": by_studio,
        "events": events_list,
        "server": _server_stats(),
    }


async def _delete_event_and_objects(event: Event, session: SessionDep, storage: StorageDep) -> None:
    keys = [
        k
        for row in (
            await session.execute(
                select(Photo.original_key, Photo.thumbnail_key, Photo.preview_key).where(
                    Photo.event_id == event.id
                )
            )
        ).all()
        for k in row
        if k
    ]
    if event.cover_key:
        keys.append(event.cover_key)
    deriv_keys = (
        await session.execute(
            select(PhotoWatermarkDerivative.storage_key).where(
                PhotoWatermarkDerivative.event_id == event.id
            )
        )
    ).scalars().all()
    keys.extend(k for k in deriv_keys if k)

    await session.delete(event)
    await session.commit()

    if keys:
        try:
            await run_in_threadpool(storage.delete_many, keys)
        except StorageError as exc:
            logger.warning("R2 cleanup partial for event %s: %s", event.id, exc)


@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def superadmin_delete_event(
    event_id: uuid.UUID,
    session: SessionDep,
    storage: StorageDep,
    x_user_email: Annotated[str | None, Header(alias="X-User-Email")] = None,
) -> None:
    _require_superadmin(x_user_email)
    event = await session.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    await _delete_event_and_objects(event, session, storage)


@router.post("/cleanup-expired")
async def superadmin_cleanup_expired(
    session: SessionDep,
    storage: StorageDep,
    x_user_email: Annotated[str | None, Header(alias="X-User-Email")] = None,
) -> dict[str, int]:
    _require_superadmin(x_user_email)
    now = datetime.now(timezone.utc)
    expired = (
        await session.execute(
            select(Event).where(
                Event.guest_link_expires_at.is_not(None),
                Event.guest_link_expires_at < now,
            )
        )
    ).scalars().all()
    deleted = 0
    for ev in expired:
        await _delete_event_and_objects(ev, session, storage)
        deleted += 1
    return {"deleted_events": deleted}
