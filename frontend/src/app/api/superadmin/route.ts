import { NextRequest, NextResponse } from "next/server";
import {
  listStudiosFromDb,
  SUPERADMIN_EMAIL,
  updateStudioPlanInDb,
} from "@/lib/auth/db";
import { hasCsrfHeader, isSameOrigin } from "@/lib/auth/request";
import { verifyMiddlewareSession, verifySessionToken } from "@/lib/auth/session";
import { API_BASE_URL, authConfig, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveSuperAdmin(req: NextRequest): Promise<{ ok: true; email: string; adminApiKey: string } | { ok: false; res: NextResponse }> {
  const config = authConfig();
  if (!config) {
    return { ok: false, res: NextResponse.json({ error: "Auth not configured" }, { status: 503 }) };
  }
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    return { ok: false, res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const payload = await verifySessionToken(token, config, SESSION_MAX_AGE_S);
  const midValid = payload !== null || (await verifyMiddlewareSession(token, config.sessionSecret, SESSION_MAX_AGE_S));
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

  const [studios, backendRes, healthRes] = await Promise.all([
    listStudiosFromDb(),
    fetch(`${API_BASE_URL}/api/v1/superadmin/overview`, {
      headers: {
        Authorization: `Bearer ${auth.adminApiKey}`,
        "X-User-Email": auth.email,
      },
      cache: "no-store",
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`${API_BASE_URL}/health`, { cache: "no-store" })
      .then((r) => r.json().catch(() => null))
      .catch(() => null),
  ]);

  const byStudio: Record<string, { events_count: number; photos_count: number; storage_bytes: number }> =
    backendRes?.by_studio ?? {};

  const mergedStudios = studios.map((s) => {
    const usage = byStudio[s.email] ?? { events_count: 0, photos_count: 0, storage_bytes: 0 };
    return {
      ...s,
      events_count: usage.events_count,
      photos_count: usage.photos_count,
      storage_bytes: usage.storage_bytes,
    };
  });

  return NextResponse.json({
    studios: mergedStudios,
    totals: backendRes?.totals ?? { events: 0, photos: 0, faces: 0, storage_bytes: 0 },
    events: backendRes?.events ?? [],
    server: backendRes?.server ?? null,
    health: healthRes ?? null,
  });
}

const PLAN_PRESETS: Record<string, { storage_limit_gb: number; max_events: number }> = {
  trial: { storage_limit_gb: 10, max_events: 2 },
  per_event: { storage_limit_gb: 25, max_events: 1 },
  starter: { storage_limit_gb: 50, max_events: 5 },
  pro: { storage_limit_gb: 250, max_events: 999 },
  agency: { storage_limit_gb: 1000, max_events: 9999 },
};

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

  const updates: {
    plan?: string;
    plan_status?: "active" | "suspended";
    storage_limit_gb?: number;
    max_events?: number;
    expires_at?: number | null;
  } = {};

  if (typeof body.plan === "string") {
    updates.plan = body.plan;
    const preset = PLAN_PRESETS[body.plan];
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
    const base = typeof body.currentExpiresAt === "number" && body.currentExpiresAt > Date.now()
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

export async function DELETE(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }
  const auth = await resolveSuperAdmin(req);
  if (!auth.ok) return auth.res;

  const eventId = req.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId required" }, { status: 400 });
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
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
