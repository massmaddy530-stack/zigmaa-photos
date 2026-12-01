// Sign-in / sign-out for the admin dashboard. The username and password are checked here, on the server, against
// a scrypt hash from the environment. The browser receives a signed, expiring, httpOnly session cookie that
// contains neither the password nor the backend API key.
import { NextRequest, NextResponse } from "next/server";
import {
  getStudioPlanInDb,
  isStudioDeletedInDb,
  SUPERADMIN_EMAIL,
  updateLastLoginInDb,
} from "@/lib/auth/db";
import { checkCredentials, MAX_PASSWORD_LENGTH, PasswordHashFormatError } from "@/lib/auth/password";
import { loginLimiter } from "@/lib/auth/rate-limit";
import { clientIp, hasCsrfHeader, isSameOrigin } from "@/lib/auth/request";
import { createSessionToken, verifyMiddlewareSession, verifySessionToken } from "@/lib/auth/session";
import { findUserAsync, findUserByEmail } from "@/lib/auth/user-store";
import {
  authConfig,
  cookieSecure,
  LEGACY_SESSION_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
} from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_USERNAME_LENGTH = 128;
const MAX_BODY_BYTES = 8 * 1024;

function errorJson(status: number, code: string, message: string, headers?: HeadersInit) {
  return NextResponse.json({ error: { code, message, details: null } }, { status, headers });
}

const notConfigured = () =>
  errorJson(503, "auth_not_configured", "Sign-in is not configured on the server. Contact the administrator.");

export async function POST(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) return errorJson(403, "csrf", "Cross-site request blocked.");
  const config = authConfig();
  if (!config) return notConfigured();

  const client = clientIp(req);
  const isTest = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  const rateLimitEnabled = isTest || process.env.ENABLE_LOGIN_RATE_LIMIT === "true";
  if (rateLimitEnabled) {
    const limit = loginLimiter.check(client);
    if (!limit.allowed) {
      return errorJson(429, "too_many_attempts", "Too many sign-in attempts. Please try again later.", {
        "Retry-After": String(limit.retryAfterS),
      });
    }
  }

  let username = "";
  let password = "";
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return errorJson(413, "payload_too_large", "Request body is too large.");
    const body = JSON.parse(text) as { username?: unknown; email?: unknown; password?: unknown };
    username =
      typeof body?.email === "string" && body.email.trim()
        ? body.email.trim()
        : typeof body?.username === "string"
        ? body.username.trim()
        : "";
    password = typeof body?.password === "string" ? body.password : "";
  } catch {
    return errorJson(400, "bad_request", "Invalid request body");
  }
  if (!username || !password || username.length > MAX_USERNAME_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return errorJson(422, "validation_error", "Enter your email and password.");
  }

  let valid: boolean;
  try {
    valid = await checkCredentials(username, password, config);
  } catch (err) {
    if (err instanceof PasswordHashFormatError) {
      console.error("Admin sign-in is disabled: ADMIN_PASSWORD_HASH has an invalid format or parameters");
      return notConfigured();
    }
    throw err;
  }
  if (!valid) {
    loginLimiter.recordFailure(client);
    return errorJson(401, "invalid_credentials", "Invalid username or password.");
  }
  loginLimiter.reset(client);

  const storedUser = (await findUserAsync(username)) || findUserByEmail(username);
  const resolvedEmail = (storedUser?.email || (username.includes("@") ? username : "")).trim().toLowerCase();
  if (resolvedEmail && resolvedEmail !== SUPERADMIN_EMAIL) {
    if (await isStudioDeletedInDb(resolvedEmail)) {
      return errorJson(403, "account_deleted", "Your studio account has been deleted by administrator.");
    }
    const plan = await getStudioPlanInDb(resolvedEmail);
    if (plan?.plan_status === "suspended") {
      return errorJson(403, "account_suspended", "Your studio account has been blocked by administrator.");
    }
    void updateLastLoginInDb(resolvedEmail);
  }
  const resolvedName = storedUser?.name && storedUser.name !== "Studio Admin"
    ? storedUser.name
    : username.toLowerCase() === "admin"
    ? "Studio Administrator"
    : username.includes("@")
    ? username.split("@")[0]
    : username;

  const profile = {
    name: resolvedName,
    email: storedUser?.email || (username.includes("@") ? username : "admin@zigmaa.com"),
    picture: storedUser?.picture || "",
    provider: "password",
  };

  const redirectTo =
    profile.email.trim().toLowerCase() === "zigmaatech@gmail.com" ? "/admin" : undefined;

  const res = NextResponse.json(
    { ok: true, user: profile, redirectTo },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.delete(LEGACY_SESSION_COOKIE);
  res.cookies.set(SESSION_COOKIE, await createSessionToken(config, SESSION_MAX_AGE_S), {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });

  res.cookies.set("evp_profile", encodeURIComponent(JSON.stringify(profile)), {
    httpOnly: false,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });

  return res;
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const config = authConfig();
  const valid = Boolean(
    token && config && (
      (await verifySessionToken(token, config, SESSION_MAX_AGE_S)) !== null ||
      (await verifyMiddlewareSession(token, config.sessionSecret, SESSION_MAX_AGE_S))
    )
  );
  if (!valid) {
    return NextResponse.json({ authenticated: false, user: null }, { headers: { "Cache-Control": "no-store" } });
  }

  let profile = {
    name: "",
    email: "",
    picture: "",
    provider: "password",
  };

  const rawProfile = req.cookies.get("evp_profile")?.value;
  if (rawProfile) {
    try {
      profile = JSON.parse(decodeURIComponent(rawProfile));
    } catch {
      // ignore
    }
  }

  if (!profile.name || profile.name === "Studio Admin" || profile.name === "Studio") {
    profile.name = profile.email ? profile.email.split("@")[0] : "";
  }

  return NextResponse.json({ authenticated: true, user: profile }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) return errorJson(403, "csrf", "Cross-site request blocked.");
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete(LEGACY_SESSION_COOKIE);
  res.cookies.delete("evp_profile");
  return res;
}
