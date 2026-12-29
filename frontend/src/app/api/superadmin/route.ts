import { NextRequest, NextResponse } from "next/server";
import {
  deleteStudioFromDb,
  listPlansFromDb,
  listStudiosFromDb,
  SUPERADMIN_EMAIL,
  syncKnownStudiosToDb,
  updatePlanInDb,
  updateStudioPlanInDb,
} from "@/lib/auth/db";
import { getAllUsers, deleteUserFromStore } from "@/lib/auth/user-store";
import { removeUserEvent } from "@/lib/auth/user-events";
import { hasCsrfHeader, isSameOrigin } from "@/lib/auth/request";
import { verifyMiddlewareSession, verifySessionToken } from "@/lib/auth/session";
import { API_BASE_URL, authConfig, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveSuperAdmin(
  req: NextRequest,
): Promise<{ ok: true; email: string; adminApiKey: string } | { ok: false; res: NextResponse }> {
  const config = authConfig();
  if (!config) {
    return { ok: false, res: NextResponse.json({ error: "Auth not configured" }, { status: 503 }) };
  }
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const payload = await verifySessionToken(token, config, SESSION_MAX_AGE_S);
  const midValid =
    payload !== null || (await verifyMiddlewareSession(token, config.sessionSecret, SESSION_MAX_AGE_S));
  if (!midValid) {
    return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  let email = payload?.sub?.includes("@") ? payload.sub.trim().toLowerCase() : "";
  if (!email) {
    const raw = req.cookies.get("evp_profile")?.value;
    if (raw) {
      try {
        const parsed = JSON.parse(decodeURIComponent(raw));
        if (typeof parsed?.email === "string") email = parsed.email.trim().toLowerCase();
      } catch {}
    }
  }
  if (email !== SUPERADMIN_EMAIL) {
    return { ok: false, res: NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 }) };
  }
  return { ok: true, email, adminApiKey: config.adminApiKey };
}

export async function GET(req: NextRequest) {
  const auth = await resolveSuperAdmin(req);
  if (!auth.ok) return auth.res;

  const [plans, backendRes] = await Promise.all([
    listPlansFromDb(),
    fetch(`${API_BASE_URL}/api/v1/superadmin/overview`, {
      headers: {
        Authorization: `Bearer ${auth.adminApiKey}`,
        "X-User-Email": auth.email,
      },
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  const knownUsers = getAllUsers();

  const byStudio: Record<string, { events_count: number; photos_count: number; storage_bytes: number }> =
    backendRes?.by_studio ?? {};

  const eventOwners = Object.keys(byStudio)
    .filter((em) => em && em !== "unassigned" && em !== SUPERADMIN_EMAIL && em.includes("@"))
    .map((em) => ({ id: `usr_${em}`, email: em, name: em.split("@")[0], role: "user" }));

  await syncKnownStudiosToDb([...knownUsers, ...eventOwners]);
  const studios = await listStudiosFromDb();

  const mergedStudios = studios.map((s) => {
    const usage = byStudio[s.email] ?? { events_count: 0, photos_count: 0, storage_bytes: 0 };
    return {
      ...s,
      events_count: usage.events_count,
      photos_count: usage.photos_count,
      storage_bytes: usage.storage_bytes,
    };
  });

  // Compute revenue & renewals summary
  const planPriceMap = new Map(plans.map((p) => [p.id, p.price_inr]));
  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let activePaidCount = 0;
  let estimatedMrrInr = 0;
  let expiringSoonCount = 0;

  for (const s of mergedStudios) {
    if (s.email === SUPERADMIN_EMAIL) continue;
    const isExpired = s.expires_at ? s.expires_at < now : false;
    if (s.plan_status === "active" && !isExpired) {
      const price = planPriceMap.get(s.plan) ?? 0;
      if (price > 0) {
        activePaidCount++;
        estimatedMrrInr += price;
      }
      if (s.expires_at && s.expires_at - now <= sevenDaysMs) {
        expiringSoonCount++;
      }
    }
  }

  return NextResponse.json({
    backendOk: Boolean(backendRes),
    studios: mergedStudios,
    plans,
    revenue: {
      activePaidCount,
      estimatedMrrInr,
      expiringSoonCount,
    },
    totals: backendRes?.totals ?? { events: 0, photos: 0, faces: 0, storage_bytes: 0 },
    events: backendRes?.events ?? [],
  });
}

export async function PATCH(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }
  const auth = await resolveSuperAdmin(req);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.email !== "string") {
    return NextResponse.json({ error: "email is required" }, { status: 400 });
  }
  const targetEmail = body.email.trim().toLowerCase();
  if (targetEmail === SUPERADMIN_EMAIL && body.plan_status === "suspended") {
    return NextResponse.json({ error: "Cannot suspend Super Admin" }, { status: 400 });
  }

  const plans = await listPlansFromDb();
  const planMap = new Map(plans.map((p) => [p.id, p]));

  const updates: {
    plan?: string;
    plan_status?: "active" | "suspended";
    storage_limit_gb?: number;
    max_events?: number;
    expires_at?: number | null;
  } = {};

  if (typeof body.plan === "string") {
    updates.plan = body.plan;
    const preset = planMap.get(body.plan);
    if (preset && body.applyPreset !== false) {
      updates.storage_limit_gb = preset.storage_limit_gb;
      updates.max_events = preset.max_events;
    }
  }
  if (body.plan_status === "active" || body.plan_status === "suspended") {
    updates.plan_status = body.plan_status;
  }
  if (typeof body.storage_limit_gb === "number" && body.storage_limit_gb > 0) {
    updates.storage_limit_gb = Math.round(body.storage_limit_gb);
  }
  if (typeof body.max_events === "number" && body.max_events > 0) {
    updates.max_events = Math.round(body.max_events);
  }
  if (typeof body.extendDays === "number" && body.extendDays > 0) {
    const base =
      typeof body.currentExpiresAt === "number" && body.currentExpiresAt > Date.now()
        ? body.currentExpiresAt
        : Date.now();
    updates.expires_at = base + body.extendDays * 24 * 60 * 60 * 1000;
    updates.plan_status = "active";
  } else if (body.expires_at !== undefined) {
    updates.expires_at = body.expires_at;
  }

  const ok = await updateStudioPlanInDb(targetEmail, updates);
  if (!ok) {
    return NextResponse.json({ error: "Failed to update studio in DB" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function PUT(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }
  const auth = await resolveSuperAdmin(req);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.id !== "string" || typeof body.name !== "string") {
    return NextResponse.json({ error: "Invalid plan payload" }, { status: 400 });
  }

  const ok = await updatePlanInDb({
    id: body.id.trim(),
    name: body.name.trim(),
    price_inr: Number(body.price_inr) || 0,
    billing_cycle: typeof body.billing_cycle === "string" ? body.billing_cycle.trim() : "monthly",
    storage_limit_gb: Number(body.storage_limit_gb) || 50,
    max_events: Number(body.max_events) || 5,
    validity_days: Number(body.validity_days) || 30,
  });
  if (!ok) {
    return NextResponse.json({ error: "Failed to save plan" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }
  const auth = await resolveSuperAdmin(req);
  if (!auth.ok) return auth.res;

  const studioEmail = req.nextUrl.searchParams.get("studioEmail");
  if (studioEmail) {
    if (studioEmail.trim().toLowerCase() === SUPERADMIN_EMAIL) {
      return NextResponse.json({ error: "Cannot delete Super Admin account" }, { status: 400 });
    }
    deleteUserFromStore(studioEmail);
    const ok = await deleteStudioFromDb(studioEmail);
    if (!ok) {
      return NextResponse.json({ error: "Failed to delete studio user" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const eventId = req.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId or studioEmail required" }, { status: 400 });
  }

  const res = await fetch(`${API_BASE_URL}/api/v1/superadmin/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${auth.adminApiKey}`,
      "X-User-Email": auth.email,
    },
  });
  if (!res.ok) {
    return NextResponse.json({ error: "Failed to delete event" }, { status: res.status });
  }
  await removeUserEvent(auth.email, eventId).catch(() => {});
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }
  const auth = await resolveSuperAdmin(req);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => null);
  if (body?.action === "cleanup_expired") {
    const res = await fetch(`${API_BASE_URL}/api/v1/superadmin/cleanup-expired`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.adminApiKey}`,
        "X-User-Email": auth.email,
      },
    });
    const data = await res.json().catch(() => ({ deleted_events: 0 }));
    return NextResponse.json(data, { status: res.status });
  }

  if (body?.action === "bulk_delete_studios" && Array.isArray(body.emails)) {
    let deleted = 0;
    for (const rawEmail of body.emails) {
      if (typeof rawEmail !== "string") continue;
      const email = rawEmail.trim().toLowerCase();
      if (!email || email === SUPERADMIN_EMAIL) continue;
      deleteUserFromStore(email);
      const ok = await deleteStudioFromDb(email);
      if (ok) deleted++;
    }
    return NextResponse.json({ ok: true, deleted });
  }

  if (
    body?.action === "bulk_status_studios" &&
    Array.isArray(body.emails) &&
    (body.plan_status === "active" || body.plan_status === "suspended")
  ) {
    let updated = 0;
    for (const rawEmail of body.emails) {
      if (typeof rawEmail !== "string") continue;
      const email = rawEmail.trim().toLowerCase();
      if (!email || email === SUPERADMIN_EMAIL) continue;
      const ok = await updateStudioPlanInDb(email, { plan_status: body.plan_status });
      if (ok) updated++;
    }
    return NextResponse.json({ ok: true, updated });
  }

  if (body?.action === "bulk_delete_events" && Array.isArray(body.eventIds)) {
    let deleted = 0;
    for (const rawId of body.eventIds) {
      if (typeof rawId !== "string" || !rawId.trim()) continue;
      const res = await fetch(
        `${API_BASE_URL}/api/v1/superadmin/events/${encodeURIComponent(rawId.trim())}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${auth.adminApiKey}`,
            "X-User-Email": auth.email,
          },
        },
      ).catch(() => null);
      if (res?.ok) {
        await removeUserEvent(auth.email, rawId.trim()).catch(() => {});
        deleted++;
      }
    }
    return NextResponse.json({ ok: true, deleted });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
