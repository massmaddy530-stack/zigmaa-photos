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
  Sparkles,
} from "lucide-react";

import { PageHeader } from "@/components/app-shell";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Alert } from "@/components/ui/states";
import { cn, formatNumber } from "@/lib/format";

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

export default function PlansPage() {
  const [plans, setPlans] = React.useState<PlatformPlan[]>([]);
  const [current, setCurrent] = React.useState<CurrentPlanInfo | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    fetch("/api/plans", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return;
        setPlans(d.plans || []);
        setCurrent(d.current || null);
        setIsSuperAdmin(Boolean(d.isSuperAdmin));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentPlanObj = plans.find((p) => p.id === current?.plan);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={
          <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-ink">
            <ChevronLeft className="h-4 w-4" />
            Dashboard
          </Link>
        }
        title="Plans & Subscription"
        description="Choose a studio plan that fits your events, storage, and live camera workflow."
        actions={
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink shadow-sm hover:bg-canvas"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        }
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
                    <Sparkles className="h-3.5 w-3.5" />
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
                `Hi Zigmaa Moments team, I would like to activate/upgrade to the "${plan.name}" plan (₹${plan.price_inr}).`,
              );
              return (
                <Card
                  key={plan.id}
                  className={cn(
                    "relative flex flex-col justify-between p-6 transition-shadow hover:shadow-md",
                    isPopular && "border-brand-500 ring-2 ring-brand-500/15",
                    isCurrent && "border-emerald-500 ring-2 ring-emerald-500/15",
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
                      <span className="text-xs text-muted">/ {plan.billing_cycle}</span>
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

                  <div className="mt-6 pt-4 border-t border-line">
                    {isCurrent ? (
                      <div className="w-full rounded-xl bg-emerald-50 py-2.5 text-center text-xs font-semibold text-emerald-700">
                        Active on your studio
                      </div>
                    ) : (
                      <a
                        href={`https://wa.me/919361630080?text=${whatsappMsg}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          "flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors",
                          isPopular
                            ? "bg-[#e50914] text-white hover:bg-[#b80710]"
                            : "border border-line bg-surface text-ink hover:bg-canvas",
                        )}
                      >
                        <MessageCircle className="h-4 w-4" />
                        {plan.price_inr === 0 ? "Included on Sign Up" : "Upgrade / Activate"}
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
