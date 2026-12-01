import { NextRequest, NextResponse } from "next/server";
import { listPlansFromDb } from "@/lib/auth/db";
import { hasCsrfHeader, isSameOrigin } from "@/lib/auth/request";
import { getRazorpayCredentials, resolveAuthenticatedEmail } from "@/lib/payments/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }

  const creds = getRazorpayCredentials();
  if (!creds) {
    return NextResponse.json(
      { error: "Razorpay is not configured on the server" },
      { status: 503 },
    );
  }

  const email = await resolveAuthenticatedEmail(req);
  if (!email) {
    return NextResponse.json({ error: "Please sign in first" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const planId = typeof body?.planId === "string" ? body.planId.trim() : "";
  if (!planId) {
    return NextResponse.json({ error: "planId is required" }, { status: 400 });
  }

  const plans = await listPlansFromDb();
  const plan = plans.find((p) => p.id === planId);
  if (!plan || plan.price_inr <= 0) {
    return NextResponse.json({ error: "Invalid paid plan" }, { status: 400 });
  }

  const amountPaise = Math.round(plan.price_inr * 100);
  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString("base64");

  const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: `zm_${Date.now().toString(36)}`,
      notes: {
        app: "zigmaa-moments",
        studio_email: email,
        plan_id: plan.id,
      },
    }),
  });

  const orderData = await rzpRes.json().catch(() => null);
  if (!rzpRes.ok || !orderData?.id) {
    return NextResponse.json(
      { error: orderData?.error?.description || "Failed to create Razorpay order" },
      { status: 502 },
    );
  }

  return NextResponse.json({
    orderId: orderData.id,
    amount: orderData.amount,
    currency: orderData.currency,
    keyId: creds.keyId,
    planId: plan.id,
    planName: plan.name,
    userEmail: email,
  });
}
