import { NextRequest, NextResponse } from "next/server";
import {
  activateStudioPlanFromPayment,
  verifyRazorpaySignature,
} from "@/lib/payments/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
  const rawBody = await req.text();

  if (webhookSecret) {
    const signature = req.headers.get("x-razorpay-signature") || "";
    if (!verifyRazorpaySignature(rawBody, signature, webhookSecret)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
    }
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: { notes?: Record<string, string> } };
      order?: { entity?: { notes?: Record<string, string> } };
    };
  } | null = null;

  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (event?.event !== "payment.captured" && event?.event !== "order.paid") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const notes =
    event?.payload?.payment?.entity?.notes ||
    event?.payload?.order?.entity?.notes ||
    {};

  // Ignore payments from other apps sharing the same Razorpay account (e.g. PaySlip Pro)
  if (notes.app !== "zigmaa-moments") {
    return NextResponse.json({ ok: true, ignored: "other_app" });
  }

  const email = (notes.studio_email || "").trim().toLowerCase();
  const planId = (notes.plan_id || "").trim();
  if (!email || !planId) {
    return NextResponse.json({ ok: true, ignored: "missing_notes" });
  }

  await activateStudioPlanFromPayment(email, planId);
  return NextResponse.json({ ok: true, activated: true });
}
