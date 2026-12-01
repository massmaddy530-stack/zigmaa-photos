import { NextRequest, NextResponse } from "next/server";
import { getStudioPlanInDb, listPlansFromDb, SUPERADMIN_EMAIL } from "@/lib/auth/db";
import { verifyMiddlewareSession, verifySessionToken } from "@/lib/auth/session";
import { authConfig, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const config = authConfig();
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  let email = "";

  if (config && token) {
    const payload = await verifySessionToken(token, config, SESSION_MAX_AGE_S);
    const midValid =
      payload !== null || (await verifyMiddlewareSession(token, config.sessionSecret, SESSION_MAX_AGE_S));
    if (midValid) {
      if (payload?.sub?.includes("@")) {
        email = payload.sub.trim().toLowerCase();
      } else {
        const raw = req.cookies.get("evp_profile")?.value;
        if (raw) {
          try {
            const parsed = JSON.parse(decodeURIComponent(raw));
            if (typeof parsed?.email === "string") email = parsed.email.trim().toLowerCase();
          } catch {}
        }
      }
    }
  }

  const [plans, studio] = await Promise.all([
    listPlansFromDb(),
    email && email !== SUPERADMIN_EMAIL ? getStudioPlanInDb(email) : Promise.resolve(null),
  ]);

  return NextResponse.json({
    plans,
    isSuperAdmin: email === SUPERADMIN_EMAIL,
    current: studio
      ? {
          plan: studio.plan,
          plan_status: studio.plan_status,
          storage_limit_gb: studio.storage_limit_gb,
          max_events: studio.max_events,
          expires_at: studio.expires_at,
        }
      : null,
  });
}
