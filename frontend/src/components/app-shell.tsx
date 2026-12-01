"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderSync, LogOut, Square } from "lucide-react";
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

export function Logo({ className }: { className?: string; admin?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <img src="/logo.png" alt="Zigmaa Logo" className="h-9 w-9 rounded-xl object-cover shadow-sm ring-1 ring-brand-500/20" />
      <span className="font-display text-[21px] font-bold tracking-wide text-ink">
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

export function AppShell({ children }: { children: ReactNode }) {
  const [syncSnap, setSyncSnap] = useState<FolderSyncSnapshot>(() => getFolderSyncSnapshot());

  useEffect(() => {
    return subscribeFolderSync(setSyncSnap);
  }, []);

  return (
    <div className="min-h-dvh dashboard-background">
      {/* Top Navigation Bar: Logo & Name in top-left, Actions & Sign Out in top-right */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0]/80 bg-white/80 backdrop-blur-md">
        <div className="flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="transition-opacity hover:opacity-90">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main className="w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {children}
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
