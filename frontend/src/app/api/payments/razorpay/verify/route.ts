import { NextRequest, NextResponse } from "next/server";
import { hasCsrfHeader, isSameOrigin } from "@/lib/auth/request";
import {
  activateStudioPlanFromPayment,
  getRazorpayCredentials,
  resolveAuthenticatedEmail,
  verifyRazorpaySignature,
} from "@/lib/payments/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!hasCsrfHeader(req) || !isSameOrigin(req)) {
    return NextResponse.json({ error: "CSRF blocked" }, { status: 403 });
  }

  const creds = getRazorpayCredentials();
  if (!creds) {
    return NextResponse.json({ error: "Razorpay not configured" }, { status: 503 });
  }

  const email = await resolveAuthenticatedEmail(req);
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const orderId = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id.trim() : "";
  const paymentId = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id.trim() : "";
  const signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature.trim() : "";
  const planId = typeof body?.planId === "string" ? body.planId.trim() : "";

  if (!orderId || !paymentId || !signature || !planId) {
    return NextResponse.json({ error: "Missing payment verification fields" }, { status: 400 });
  }

  const valid = verifyRazorpaySignature(`${orderId}|${paymentId}`, signature, creds.keySecret);
  if (!valid) {
    return NextResponse.json({ error: "Invalid payment signature" }, { status: 400 });
  }

  const result = await activateStudioPlanFromPayment(email, planId);
  if (!result.ok) {
    return NextResponse.json({ error: "Failed to activate plan" }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    planId,
    paymentId,
    expiresAt: result.expiresAt,
  });
}
