"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Clock,
  HardDrive,
  Images,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";

import { AppShell, PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Select, Skeleton } from "@/components/ui/primitives";
import { Alert, EmptyState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CSRF_HEADER, errorMessage } from "@/lib/api";
import { cn, formatDate, formatNumber } from "@/lib/format";

interface StudioRow {
  id: string;
  email: string;
  name: string;
  company?: string;
  contact?: string;
  role: string;
  plan: string;
  plan_status: "active" | "suspended";
  storage_limit_gb: number;
  max_events: number;
  expires_at: number | null;
  created_at: number;
  events_count: number;
  photos_count: number;
  storage_bytes: number;
}

interface AdminEventRow {
  id: string;
  slug: string;
  name: string;
  owner_email: string;
  status: string;
  created_at: string | null;
  guest_link_expires_at: string | null;
  photo_count: number;
  storage_bytes: number;
}

interface SuperAdminPayload {
  studios: StudioRow[];
  totals: {
    events: number;
    photos: number;
    faces: number;
    storage_bytes: number;
  };
  events: AdminEventRow[];
  server: {
    disk_total_gb: number;
    disk_used_gb: number;
    disk_percent: number;
    mem_total_gb: number;
    mem_used_gb: number;
    mem_percent: number;
  } | null;
  health: {
    status: string;
    checks: Record<string, string>;
  } | null;
}

function formatGb(bytes: number): string {
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${mb.toFixed(1)} MB`;
}

function estimateR2CostInr(bytes: number): number {
  const gb = bytes / (1024 ** 3);
  const billableGb = Math.max(0, gb - 10); // 10 GB free tier
  return Math.round(billableGb * 1.3);
}

const PLAN_LABELS: Record<string, string> = {
  trial: "Free Trial (10 GB / 2 Events)",
  per_event: "Pay-Per-Event ₹499 (25 GB)",
  starter: "Starter ₹999/mo (50 GB / 5 Events)",
  pro: "Pro Studio ₹2,499/mo (250 GB)",
  agency: "Agency ₹4,999/mo (1 TB)",
};

export default function SuperAdminPage() {
  const toast = useToast();
  const [data, setData] = React.useState<SuperAdminPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [forbidden, setForbidden] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<"studios" | "events" | "server">("studios");
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [cleaning, setCleaning] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/superadmin", { cache: "no-store" });
      if (res.status === 403 || res.status === 401) {
        setForbidden(true);
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to load admin overview");
      }
      const json = (await res.json()) as SuperAdminPayload;
      setData(json);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateStudio = async (
    email: string,
    payload: Record<string, unknown>,
    successMsg: string,
  ) => {
    setBusyKey(email);
    try {
      const res = await fetch("/api/superadmin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({ email, ...payload }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Update failed");
      }
      toast.success(successMsg);
      await loadData();
    } catch (err) {
      toast.error("Action failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const deleteEvent = async (ev: AdminEventRow) => {
    if (!confirm(`Delete "${ev.name}" and all its ${ev.photo_count} photos permanently?`)) return;
    setBusyKey(ev.id);
    try {
      const res = await fetch(`/api/superadmin?eventId=${encodeURIComponent(ev.id)}`, {
        method: "DELETE",
        headers: { ...CSRF_HEADER },
      });
      if (!res.ok) throw new Error("Delete failed");
      toast.success(`Deleted "${ev.name}"`);
      await loadData();
    } catch (err) {
      toast.error("Delete failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const cleanupExpired = async () => {
    if (!confirm("Delete all expired events and free up Cloudflare R2 storage?")) return;
    setCleaning(true);
    try {
      const res = await fetch("/api/superadmin", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({ action: "cleanup_expired" }),
      });
      const json = await res.json().catch(() => ({ deleted_events: 0 }));
      toast.success(`Cleaned ${json.deleted_events || 0} expired event(s)`);
      await loadData();
    } catch (err) {
      toast.error("Cleanup failed", errorMessage(err));
    } finally {
      setCleaning(false);
    }
  };

  return (
    <AppShell>
      {forbidden ? (
        <div className="mx-auto max-w-lg py-12">
          <Alert tone="error" title="Super Admin Access Required">
            This page is restricted to the Zigmaa Moments owner account (
            <strong>zigmaatech@gmail.com</strong>).
          </Alert>
          <div className="mt-4">
            <Link href="/dashboard" className="text-sm font-medium text-brand-700 hover:underline">
              ← Back to Studio Dashboard
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <PageHeader
            breadcrumb={
              <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-ink">
                <ChevronLeft className="h-4 w-4" />
                Studio Dashboard
              </Link>
            }
            title="Zigmaa Moments — Super Admin"
            description="Manage studio subscriptions, platform R2 storage, events cleanup, and KVM 2 server health."
            actions={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadData()}
                loading={loading}
                icon={<RefreshCw className="h-4 w-4" />}
              >
                Refresh
              </Button>
            }
          />

          {error && <Alert tone="error">{error}</Alert>}

          {loading && !data ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 rounded-2xl" />
              ))}
            </div>
          ) : data ? (
            <>
              {/* Overview Stats */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-muted">
                    <span>Registered Studios</span>
                    <Users className="h-4 w-4 text-brand-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-ink">
                    {formatNumber(data.studios.length)}
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    {data.studios.filter((s) => s.plan_status === "active").length} active ·{" "}
                    {data.studios.filter((s) => s.plan_status === "suspended").length} suspended
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-muted">
                    <span>Total Events & Photos</span>
                    <Images className="h-4 w-4 text-sky-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-ink">
                    {formatNumber(data.totals.events)} events
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    {formatNumber(data.totals.photos)} photos · {formatNumber(data.totals.faces)} faces
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-muted">
                    <span>Cloudflare R2 Storage</span>
                    <HardDrive className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-ink">
                    {formatGb(data.totals.storage_bytes)}
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    Est. R2 cost: ~₹{estimateR2CostInr(data.totals.storage_bytes)}/mo (10 GB free)
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-muted">
                    <span>KVM 2 Server</span>
                    <Server className="h-4 w-4 text-amber-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-ink">
                    {data.health?.status === "ok" ? "Healthy" : data.health?.status || "Online"}
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    {data.server
                      ? `RAM ${data.server.mem_percent}% · Disk ${data.server.disk_percent}%`
                      : "Server metrics ready"}
                  </div>
                </Card>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-line pb-3">
                <Button
                  size="sm"
                  variant={tab === "studios" ? "primary" : "outline"}
                  onClick={() => setTab("studios")}
                  icon={<Building2 className="h-4 w-4" />}
                >
                  Studios & Plans ({data.studios.length})
                </Button>
                <Button
                  size="sm"
                  variant={tab === "events" ? "primary" : "outline"}
                  onClick={() => setTab("events")}
                  icon={<CalendarDays className="h-4 w-4" />}
                >
                  All Events & Cleanup ({data.events.length})
                </Button>
                <Button
                  size="sm"
                  variant={tab === "server" ? "primary" : "outline"}
                  onClick={() => setTab("server")}
                  icon={<Activity className="h-4 w-4" />}
                >
                  Server Health
                </Button>
              </div>

              {/* Tab 1: Studios & Plans */}
              {tab === "studios" && (
                <div className="space-y-3">
                  {data.studios.length === 0 ? (
                    <Card>
                      <EmptyState
                        icon={<Users className="h-6 w-6 text-muted" />}
                        title="No studios yet"
                        description="Signed-up studio accounts will appear here."
                      />
                    </Card>
                  ) : (
                    data.studios.map((s) => {
                      const isOwner = s.email === "zigmaatech@gmail.com";
                      const isBusy = busyKey === s.email;
                      const expired = s.expires_at ? s.expires_at < Date.now() : false;
                      return (
                        <Card key={s.email} className="p-4 sm:p-5">
                          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-ink">{s.name}</span>
                                <span className="text-xs text-muted">({s.email})</span>
                                {isOwner && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                                    <Sparkles className="h-3 w-3" /> Super Admin
                                  </span>
                                )}
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                    s.plan_status === "suspended"
                                      ? "bg-rose-50 text-rose-700"
                                      : expired
                                      ? "bg-amber-50 text-amber-800"
                                      : "bg-emerald-50 text-emerald-700",
                                  )}
                                >
                                  {s.plan_status === "suspended"
                                    ? "Suspended"
                                    : expired
                                    ? "Expired"
                                    : "Active"}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                                <span>
                                  Events: <strong className="text-ink">{s.events_count}</strong> /{" "}
                                  {s.max_events}
                                </span>
                                <span>
                                  Photos: <strong className="text-ink">{s.photos_count}</strong>
                                </span>
                                <span>
                                  Storage:{" "}
                                  <strong className="text-ink">{formatGb(s.storage_bytes)}</strong> /{" "}
                                  {s.storage_limit_gb} GB
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {s.expires_at
                                    ? `Expires ${new Date(s.expires_at).toLocaleDateString()}`
                                    : "No expiry"}
                                </span>
                              </div>
                            </div>

                            {!isOwner && (
                              <div className="flex flex-wrap items-center gap-2">
                                <Select
                                  value={s.plan}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    void updateStudio(
                                      s.email,
                                      { plan: e.target.value, applyPreset: true },
                                      `Updated ${s.email} to ${e.target.value}`,
                                    )
                                  }
                                  className="h-9 w-56 text-xs"
                                >
                                  {Object.entries(PLAN_LABELS).map(([k, label]) => (
                                    <option key={k} value={k}>
                                      {label}
                                    </option>
                                  ))}
                                </Select>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void updateStudio(
                                      s.email,
                                      { extendDays: 30, currentExpiresAt: s.expires_at },
                                      `Extended ${s.email} by 30 days`,
                                    )
                                  }
                                >
                                  +30 Days
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void updateStudio(
                                      s.email,
                                      { extendDays: 365, currentExpiresAt: s.expires_at },
                                      `Extended ${s.email} by 1 Year`,
                                    )
                                  }
                                >
                                  +1 Year
                                </Button>

                                <Button
                                  size="sm"
                                  variant={s.plan_status === "suspended" ? "primary" : "outline"}
                                  disabled={isBusy}
                                  onClick={() =>
                                    void updateStudio(
                                      s.email,
                                      {
                                        plan_status:
                                          s.plan_status === "suspended" ? "active" : "suspended",
                                      },
                                      s.plan_status === "suspended"
                                        ? `Activated ${s.email}`
                                        : `Suspended ${s.email}`,
                                    )
                                  }
                                  icon={
                                    s.plan_status === "suspended" ? (
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                    ) : (
                                      <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                                    )
                                  }
                                >
                                  {s.plan_status === "suspended" ? "Activate" : "Suspend"}
                                </Button>
                              </div>
                            )}
                          </div>
                        </Card>
                      );
                    })
                  )}
                </div>
              )}

              {/* Tab 2: All Events & Cleanup */}
              {tab === "events" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-muted">
                      Delete old or expired events to keep Cloudflare R2 storage costs low.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={cleaning}
                      onClick={() => void cleanupExpired()}
                      icon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                    >
                      Clean Expired Events
                    </Button>
                  </div>

                  <div className="space-y-2.5">
                    {data.events.map((ev) => (
                      <Card key={ev.id} className="p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-ink">{ev.name}</span>
                              <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[11px] text-muted">
                                {ev.slug}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                              <span>Owner: {ev.owner_email}</span>
                              <span>Photos: {ev.photo_count}</span>
                              <span>Size: {formatGb(ev.storage_bytes)}</span>
                              {ev.created_at && <span>Created: {formatDate(ev.created_at)}</span>}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyKey === ev.id}
                            onClick={() => void deleteEvent(ev)}
                            icon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                          >
                            Delete
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab 3: Server Health */}
              {tab === "server" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Card>
                    <CardHeader title="Backend Services" description="Live KVM 2 service checks" />
                    <div className="space-y-2.5 p-5 text-sm">
                      {data.health?.checks ? (
                        Object.entries(data.health.checks).map(([k, v]) => (
                          <div
                            key={k}
                            className="flex items-center justify-between rounded-xl border border-line bg-canvas/60 px-3.5 py-2"
                          >
                            <span className="font-medium capitalize text-ink">
                              {k.replace(/_/g, " ")}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {v}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-muted">No health checks reported.</p>
                      )}
                    </div>
                  </Card>

                  <Card>
                    <CardHeader title="KVM 2 Resources" description="Disk & RAM usage" />
                    <div className="space-y-3 p-5 text-sm">
                      {data.server ? (
                        <>
                          <div className="rounded-xl border border-line bg-canvas/60 p-3.5">
                            <div className="flex justify-between text-xs font-medium">
                              <span>NVMe Disk</span>
                              <span>
                                {data.server.disk_used_gb} GB / {data.server.disk_total_gb} GB (
                                {data.server.disk_percent}%)
                              </span>
                            </div>
                            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full bg-brand-600"
                                style={{ width: `${Math.min(100, data.server.disk_percent)}%` }}
                              />
                            </div>
                          </div>
                          <div className="rounded-xl border border-line bg-canvas/60 p-3.5">
                            <div className="flex justify-between text-xs font-medium">
                              <span>Memory (RAM)</span>
                              <span>
                                {data.server.mem_used_gb} GB / {data.server.mem_total_gb} GB (
                                {data.server.mem_percent}%)
                              </span>
                            </div>
                            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full bg-emerald-600"
                                style={{ width: `${Math.min(100, data.server.mem_percent)}%` }}
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-muted">Server stats unavailable.</p>
                      )}
                    </div>
                  </Card>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
