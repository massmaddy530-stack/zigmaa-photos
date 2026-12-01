import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { listPlansFromDb, updateStudioPlanInDb } from "@/lib/auth/db";
import { verifyMiddlewareSession, verifySessionToken } from "@/lib/auth/session";
import { authConfig, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/server-config";

export function getRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

export async function resolveAuthenticatedEmail(req: NextRequest): Promise<string> {
  const config = authConfig();
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!config || !token) return "";

  const payload = await verifySessionToken(token, config, SESSION_MAX_AGE_S);
  const midValid =
    payload !== null ||
    (await verifyMiddlewareSession(token, config.sessionSecret, SESSION_MAX_AGE_S));
  if (!midValid) return "";

  if (payload?.sub?.includes("@")) {
    return payload.sub.trim().toLowerCase();
  }
  const raw = req.cookies.get("evp_profile")?.value;
  if (raw) {
    try {
      const parsed = JSON.parse(decodeURIComponent(raw));
      if (typeof parsed?.email === "string") {
        return parsed.email.trim().toLowerCase();
      }
    } catch {}
  }
  return "";
}

export function verifyRazorpaySignature(
  payload: string,
  signature: string,
  secret: string,
): boolean {
  if (!payload || !signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function activateStudioPlanFromPayment(
  email: string,
  planId: string,
): Promise<{ ok: boolean; expiresAt?: number }> {
  const plans = await listPlansFromDb();
  const plan = plans.find((p) => p.id === planId);
  if (!plan) return { ok: false };

  const days = Math.max(1, Number(plan.validity_days) || 30);
  const expiresAt = Date.now() + days * 24 * 60 * 60 * 1000;
  const ok = await updateStudioPlanInDb(email, {
    plan: plan.id,
    plan_status: "active",
    storage_limit_gb: plan.storage_limit_gb,
    max_events: plan.max_events,
    expires_at: expiresAt,
  });
  return { ok, expiresAt };
}
