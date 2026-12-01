"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  ChevronLeft,
  Clock,
  Crown,
  HardDrive,
  Images,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";

import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Alert } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CSRF_HEADER, errorMessage } from "@/lib/api";
import { cn, formatNumber } from "@/lib/format";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface PlatformPlan {
  id: string;
  name: string;
  price_inr: number;
  billing_cycle: string;
  storage_limit_gb: number;
  max_events: number;
  validity_days: number;
}

interface CurrentPlanInfo {
  plan: string;
  plan_status: "active" | "suspended";
  storage_limit_gb: number;
  max_events: number;
  expires_at: number | null;
}

function formatRemaining(expiresAt: number | null): string {
  if (!expiresAt) return "No expiry (Unlimited)";
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) return "Expired";
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `${days} day${days === 1 ? "" : "s"} ${hours} hr${hours === 1 ? "" : "s"} left`;
  return `${Math.max(1, hours)} hr${hours === 1 ? "" : "s"} left`;
}

function formatBillingLabel(plan: PlatformPlan): string {
  if (plan.id === "trial") {
    return `${plan.validity_days} day${plan.validity_days === 1 ? "" : "s"}`;
  }
  return plan.billing_cycle;
}

export default function PlansPage() {
  const toast = useToast();
  const [plans, setPlans] = React.useState<PlatformPlan[]>([]);
  const [current, setCurrent] = React.useState<CurrentPlanInfo | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [payingPlanId, setPayingPlanId] = React.useState<string | null>(null);

  const fetchPlans = React.useCallback(async () => {
    try {
      const r = await fetch(`/api/plans?_t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      setPlans(d.plans || []);
      setCurrent(d.current || null);
      setIsSuperAdmin(Boolean(d.isSuperAdmin));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void fetchPlans();
  }, [fetchPlans]);

  const handleRazorpayUpgrade = async (plan: PlatformPlan) => {
    setPayingPlanId(plan.id);
    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        throw new Error("Could not load Razorpay checkout. Please check your internet connection.");
      }

      const orderRes = await fetch("/api/payments/razorpay/order", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({ planId: plan.id }),
      });
      const orderJson = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok || !orderJson.orderId) {
        throw new Error(orderJson.error || "Could not initiate payment");
      }

      const rzp = new window.Razorpay({
        key: orderJson.keyId,
        amount: orderJson.amount,
        currency: orderJson.currency,
        name: "Zigmaa Moments",
        description: `${orderJson.planName} Plan`,
        order_id: orderJson.orderId,
        prefill: {
          email: orderJson.userEmail || "",
        },
        theme: { color: "#e50914" },
        modal: {
          ondismiss: () => setPayingPlanId(null),
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch("/api/payments/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json", ...CSRF_HEADER },
              body: JSON.stringify({
                ...response,
                planId: plan.id,
              }),
            });
            const verifyJson = await verifyRes.json().catch(() => ({}));
            if (!verifyRes.ok || !verifyJson.ok) {
              throw new Error(verifyJson.error || "Payment verification failed");
            }
            toast.success(
              "Plan Activated!",
              `Your ${plan.name} plan is now active. Enjoy Zigmaa Moments!`,
            );
            await fetchPlans();
            window.location.href = "/dashboard";
          } catch (err) {
            toast.error("Verification failed", errorMessage(err));
          } finally {
            setPayingPlanId(null);
          }
        },
      });
      rzp.open();
    } catch (err) {
      toast.error("Payment failed", errorMessage(err));
      setPayingPlanId(null);
    }
  };

  const currentPlanObj = plans.find((p) => p.id === current?.plan);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink shadow-sm hover:bg-canvas"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        }
        title="Plans & Subscription"
        description="Choose a studio plan that fits your events, storage, and live camera workflow."
      />

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          {/* Current Subscription Banner */}
          {isSuperAdmin ? (
            <Alert tone="info" title="Super Admin Account">
              You are signed in as the platform owner with unlimited access. Manage plans in{" "}
              <Link href="/admin" className="font-semibold underline">
                Super Admin Panel
              </Link>
              .
            </Alert>
          ) : current ? (
            <Card className="border-brand-200 bg-gradient-to-r from-brand-50/70 via-white to-white p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Current Plan: {currentPlanObj?.name || current.plan.toUpperCase()}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-brand-600" />
                      <strong className="text-ink">{formatRemaining(current.expires_at)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <HardDrive className="h-3.5 w-3.5 text-brand-600" />
                      Storage Limit: <strong className="text-ink">{current.storage_limit_gb} GB</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Images className="h-3.5 w-3.5 text-brand-600" />
                      Max Events: <strong className="text-ink">{current.max_events}</strong>
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          ) : null}

          {/* All Plans Grid */}
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => {
              const isCurrent = current?.plan === plan.id;
              const isPopular = plan.id === "pro";
              const whatsappMsg = encodeURIComponent(
                `Hi Zigmaa Moments team, I would like to activate/upgrade to the "${plan.name}" plan (₹${plan.price_inr} / ${formatBillingLabel(plan)}).`,
              );
              return (
                <Card
                  key={plan.id}
                  className={cn(
                    "relative flex flex-col justify-between p-6 transition-shadow hover:shadow-md",
                    isPopular && !isCurrent && "border-brand-500 ring-2 ring-brand-500/15",
                    isCurrent && "border-emerald-500 ring-2 ring-emerald-500/20",
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-ink">{plan.name}</h2>
                      {isCurrent ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Current Plan
                        </span>
                      ) : isPopular ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                          <Crown className="h-3 w-3" /> Popular
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="font-display text-3xl font-bold text-ink">
                        {plan.price_inr === 0 ? "Free" : `₹${formatNumber(plan.price_inr)}`}
                      </span>
                      <span className="text-xs text-muted">/ {formatBillingLabel(plan)}</span>
                    </div>

                    <ul className="mt-5 space-y-2.5 text-xs text-ink/85">
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>
                          <strong>{plan.storage_limit_gb} GB</strong> Cloud Storage
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>
                          Up to <strong>{plan.max_events >= 999 ? "Unlimited" : plan.max_events}</strong>{" "}
                          Events
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>
                          <strong>{plan.validity_days} day{plan.validity_days === 1 ? "" : "s"}</strong>{" "}
                          access validity
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>AI Face Search + Watermark + Client Selection ZIP</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>Direct Camera FTP & Live Folder Sync</span>
                      </li>
                    </ul>
                  </div>

                  <div className="mt-6 border-t border-line pt-4">
                    {isCurrent ? (
                      <div className="w-full rounded-xl bg-emerald-600 py-2.5 text-center text-xs font-semibold text-white shadow-sm">
                        Active on your studio
                      </div>
                    ) : plan.price_inr > 0 ? (
                      <div className="space-y-2">
                        <Button
                          type="button"
                          loading={payingPlanId === plan.id}
                          disabled={payingPlanId !== null}
                          onClick={() => void handleRazorpayUpgrade(plan)}
                          className="w-full rounded-xl bg-[#e50914] py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#b80710]"
                        >
                          Upgrade / Activate (₹{formatNumber(plan.price_inr)})
                        </Button>
                        <a
                          href={`https://wa.me/918870235207?text=${whatsappMsg}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex w-full items-center justify-center gap-1.5 text-[11px] font-medium text-muted hover:text-ink"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Or pay via WhatsApp UPI
                        </a>
                      </div>
                    ) : (
                      <a
                        href={`https://wa.me/918870235207?text=${whatsappMsg}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e50914] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#b80710]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Upgrade / Activate
                      </a>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
