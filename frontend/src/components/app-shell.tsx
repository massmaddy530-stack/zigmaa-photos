"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Clock, CreditCard, FolderSync, Lock, LogOut, Square } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { CSRF_HEADER } from "@/lib/api";
import { cn } from "@/lib/format";
import {
  getFolderSyncSnapshot,
  stopFolderSync,
  subscribeFolderSync,
  type FolderSyncSnapshot,
} from "@/lib/folder-sync";

import { ProfileMenu } from "./profile-menu";
import { ZigmaaAiMascot } from "./zigmaa-ai-mascot";

export function Logo({ className }: { className?: string; admin?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <img src="/logo.png" alt="Zigmaa Logo" className="h-7 w-7 rounded-lg object-cover shadow-sm ring-1 ring-brand-500/20 sm:h-9 sm:w-9 sm:rounded-xl" />
      <span className="font-display text-[17px] font-bold tracking-wide text-ink sm:text-[21px]">
        Zigmaa <span className="text-[var(--color-brand-500)]">Moments</span>
      </span>
    </span>
  );
}

export function SignOut({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/session", { method: "DELETE", headers: CSRF_HEADER }).catch(() => undefined);
        router.replace("/login");
        router.refresh();
      }}
      className={cn("inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-brand-50 hover:text-ink disabled:opacity-50", className)}>
      <LogOut className="h-4 w-4" aria-hidden />
      <span>Sign out</span>
    </button>
  );
}

function formatPlanCountdown(plan: string, expiresAt: number | null): { text: string; urgent: boolean } | null {
  if (!expiresAt) return null;
  const isTrial = plan === "trial";
  const prefix = isTrial ? "Trial" : "Plan";
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) {
    return { text: `${prefix} expired`, urgent: true };
  }
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const timeStr = days > 0 ? `${days}d ${hours}h` : `${Math.max(1, hours)}h`;
  return {
    text: `${prefix} ends in ${timeStr}`,
    urgent: days <= 1,
  };
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [syncSnap, setSyncSnap] = useState<FolderSyncSnapshot>(() => getFolderSyncSnapshot());
  const [planBadge, setPlanBadge] = useState<{ text: string; urgent: boolean } | null>(null);
  const [lockedOut, setLockedOut] = useState<{ reason: "expired" | "suspended"; plan: string } | null>(null);

  useEffect(() => {
    return subscribeFolderSync(setSyncSnap);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/plans", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d || d.isSuperAdmin || !d.current) return;
        const cur = d.current as { plan: string; plan_status: string; expires_at: number | null };
        setPlanBadge(formatPlanCountdown(cur.plan, cur.expires_at));
        const isExpired = Boolean(cur.expires_at && cur.expires_at < Date.now());
        if (cur.plan_status === "suspended") {
          setLockedOut({ reason: "suspended", plan: cur.plan });
        } else if (isExpired) {
          setLockedOut({ reason: "expired", plan: cur.plan });
        } else {
          setLockedOut(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const isPlansPage = pathname === "/dashboard/plans";
  const showLockScreen = Boolean(lockedOut && !isPlansPage && !pathname.startsWith("/admin"));

  return (
    <div className="min-h-dvh overflow-x-hidden dashboard-background">
      {/* Top Navigation Bar: Logo & Name in top-left, Plan Countdown + Profile in top-right */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0]/80 bg-white/90 backdrop-blur-md">
        <div className="flex h-14 w-full items-center justify-between gap-2 px-3 sm:h-16 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="min-w-0 shrink truncate transition-opacity hover:opacity-90">
            <Logo />
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <Link
              href="/dashboard/ai"
              className={cn(
                "hidden sm:inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-all",
                pathname === "/dashboard/ai"
                  ? "border-[#e11d48] bg-rose-50 text-[#e11d48] shadow-sm"
                  : "border-[#E2E8F0] bg-white text-ink hover:border-rose-300 hover:bg-rose-50/70",
              )}
            >
              <ZigmaaAiMascot size="sm" />
              <span>Zigmaa AI</span>
            </Link>
            {planBadge && (
              <Link
                href="/dashboard/plans"
                className={cn(
                  "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-[10px] font-semibold transition-colors sm:gap-1.5 sm:px-3 sm:text-xs",
                  planBadge.urgent
                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
                )}
              >
                <Clock className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
                <span>{planBadge.text}</span>
              </Link>
            )}
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main className="w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {showLockScreen ? (
          <div className="mx-auto max-w-lg py-16">
            <div className="dashboard-card p-8 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-[#e50914]">
                <Lock className="h-7 w-7" />
              </div>
              <h1 className="font-display text-2xl font-semibold text-ink">
                {lockedOut?.reason === "suspended"
                  ? "Studio Account Suspended"
                  : lockedOut?.plan === "trial"
                  ? "Your Free Trial Has Ended"
                  : "Your Subscription Has Expired"}
              </h1>
              <p className="text-sm text-muted">
                {lockedOut?.reason === "suspended"
                  ? "Your studio access is currently paused. Please view plans or contact support to reactivate."
                  : "Upgrade or renew your studio plan to continue creating events, uploading photos, and using live camera sync."}
              </p>
              <div className="pt-2">
                <Link
                  href="/dashboard/plans"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#e50914] px-6 text-sm font-semibold text-white shadow-sm hover:bg-[#b80710]"
                >
                  <CreditCard className="h-4 w-4" />
                  View Plans & Upgrade
                </Link>
              </div>
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      {syncSnap.watching && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white/95 px-4 py-2.5 text-xs shadow-lg backdrop-blur-md">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-600" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
              <FolderSync className="h-3.5 w-3.5 text-emerald-700" />
              <span className="max-w-[160px] truncate">Syncing {syncSnap.folderName}</span>
            </div>
            <div className="text-[11px] text-emerald-700">
              {syncSnap.synced} uploaded · {syncSnap.eventName}
            </div>
          </div>
          <button
            type="button"
            onClick={() => stopFolderSync()}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <Square className="h-2.5 w-2.5 fill-current" />
            Stop
          </button>
        </div>
      )}

      {/* Mobile Floating Zigmaa AI Mascot with "How can I help you?" bubble */}
      {!showLockScreen && pathname !== "/dashboard/ai" && (
        <Link
          href="/dashboard/ai"
          className={cn(
            "fixed right-3 z-40 flex items-center gap-2 sm:hidden",
            syncSnap.watching ? "bottom-20" : "bottom-4",
          )}
          aria-label="Open Zigmaa AI Assistant"
        >
          <span className="rounded-full border border-rose-200 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-ink shadow-md backdrop-blur-sm">
            How can I help you?
          </span>
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-lg ring-2 ring-rose-200">
            <ZigmaaAiMascot size="sm" className="h-8 w-8 rounded-full" />
          </span>
        </Link>
      )}
    </div>
  );
}

export function PageHeader({ title, description, actions, breadcrumb }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {breadcrumb && <div className="mb-2 text-sm text-muted">{breadcrumb}</div>}
        <h1 className="font-display text-[26px] font-medium leading-tight text-ink sm:text-[32px]">{title}</h1>
        <span className="mt-2 block h-px w-12 bg-brand-400" aria-hidden />
        {description && <div className="mt-2 text-sm text-muted">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
