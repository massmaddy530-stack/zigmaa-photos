import { NextRequest, NextResponse } from "next/server";
import { listPlansFromDb, updateStudioPlanInDb } from "@/lib/auth/db";
import { hashPassword } from "@/lib/auth/password";
import { createSessionToken } from "@/lib/auth/session";
import { isEmailRegisteredAsync, saveUserAsync, type StoredUser } from "@/lib/auth/user-store";
import { authConfig, cookieSecure, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/server-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const firstName = typeof body?.firstName === "string" ? body.firstName.trim() : "";
    const lastName = typeof body?.lastName === "string" ? body.lastName.trim() : "";
    const companyName = typeof body?.companyName === "string" ? body.companyName.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const contactNumber = typeof body?.contactNumber === "string" ? body.contactNumber.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    // Validation
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (email === "zigmaatech@gmail.com") {
      return NextResponse.json(
        { ok: false, error: "This email is reserved for Super Admin and cannot be used to create a normal user account." },
        { status: 403 }
      );
    }

    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasSymbol = /[^A-Za-z0-9]/.test(password);
    if (!password || password.length < 8 || !hasUpper || !hasLower || !hasSymbol) {
      return NextResponse.json(
        { ok: false, error: "Password must be at least 8 characters, include at least 1 uppercase letter, 1 lowercase letter, and 1 symbol." },
        { status: 400 }
      );
    }

    // Check if account already exists
    if (await isEmailRegisteredAsync(email)) {
      return NextResponse.json(
        { ok: false, error: "An account with this email address already exists. Please sign in." },
        { status: 409 }
      );
    }

    // Hash password with scrypt
    const passwordHash = await hashPassword(password);

    const newUser: StoredUser = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      email,
      passwordHash,
      name: `${firstName} ${lastName}`.trim() || email.split("@")[0],
      company: companyName || undefined,
      contact: contactNumber || undefined,
      role: "user",
      createdAt: Date.now(),
    };

    await saveUserAsync(newUser);
    const plans = await listPlansFromDb();
    const trialPlan = plans.find((p) => p.id === "trial");
    const validityDays = trialPlan?.validity_days || 1;
    await updateStudioPlanInDb(email, {
      plan: "trial",
      plan_status: "active",
      storage_limit_gb: trialPlan?.storage_limit_gb || 10,
      max_events: trialPlan?.max_events || 2,
      expires_at: Date.now() + validityDays * 24 * 60 * 60 * 1000,
    });

    const res = NextResponse.json(
      { ok: true, message: "Account created successfully!" },
      { status: 201 }
    );

    // Sign them in immediately with a session token
    const auth = authConfig();
    if (auth) {
      res.cookies.set(SESSION_COOKIE, await createSessionToken(auth, SESSION_MAX_AGE_S), {
        httpOnly: true,
        sameSite: "lax",
        secure: cookieSecure(),
        path: "/",
        maxAge: SESSION_MAX_AGE_S,
      });
    }

    const profile = {
      name: newUser.name,
      email: newUser.email,
      picture: "",
      provider: "password",
    };
    res.cookies.set("evp_profile", encodeURIComponent(JSON.stringify(profile)), {
      httpOnly: false,
      sameSite: "lax",
      secure: cookieSecure(),
      path: "/",
      maxAge: SESSION_MAX_AGE_S,
    });

    return res;
  } catch (err: unknown) {
    console.error("Sign up error:", err);
    return NextResponse.json(
      { ok: false, error: "An error occurred during account creation. Please try again." },
      { status: 500 }
    );
  }
}

