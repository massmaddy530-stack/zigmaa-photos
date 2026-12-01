"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Clock,
  CreditCard,
  ExternalLink,
  Eye,
  HardDrive,
  Images,
  IndianRupee,
  LayoutDashboard,
  Menu,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Users,
  X,
} from "lucide-react";

import { ProfileMenu } from "@/components/profile-menu";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Card, CardHeader, Field, Input, Select, Skeleton } from "@/components/ui/primitives";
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
  last_login_at?: number | null;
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

interface PlatformPlan {
  id: string;
  name: string;
  price_inr: number;
  billing_cycle: string;
  storage_limit_gb: number;
  max_events: number;
  validity_days: number;
}

interface SuperAdminPayload {
  backendOk: boolean;
  studios: StudioRow[];
  plans: PlatformPlan[];
  revenue: {
    activePaidCount: number;
    estimatedMrrInr: number;
    expiringSoonCount: number;
  };
  totals: {
    events: number;
    photos: number;
    faces: number;
    storage_bytes: number;
  };
  events: AdminEventRow[];
}

type AdminSection = "overview" | "studios" | "events" | "plans";

type ConfirmState =
  | { kind: "delete_studio"; studio: StudioRow }
  | { kind: "delete_event"; event: AdminEventRow }
  | { kind: "bulk_delete_studios"; emails: string[] }
  | { kind: "bulk_delete_events"; eventIds: string[] }
  | { kind: "cleanup_expired" }
  | null;

function formatGb(bytes: number): string {
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${mb.toFixed(1)} MB`;
}

function estimateR2CostInr(bytes: number): number {
  const gb = bytes / (1024 ** 3);
  const billableGb = Math.max(0, gb - 10);
  return Math.round(billableGb * 1.3);
}

export default function SuperAdminPage() {
  const toast = useToast();
  const [data, setData] = React.useState<SuperAdminPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [forbidden, setForbidden] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [section, setSection] = React.useState<AdminSection>("overview");
  const [sidebarOpen, setSidebarOpen] = React.useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [studioFilter, setStudioFilter] = React.useState<"all" | "active" | "trial" | "expired">("all");
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [cleaning, setCleaning] = React.useState(false);
  const [studioQuery, setStudioQuery] = React.useState("");
  const [eventQuery, setEventQuery] = React.useState("");
  const [confirmState, setConfirmState] = React.useState<ConfirmState>(null);
  const [selectedStudios, setSelectedStudios] = React.useState<Set<string>>(new Set());
  const [selectedEvents, setSelectedEvents] = React.useState<Set<string>>(new Set());
  const [detailStudioEmail, setDetailStudioEmail] = React.useState<string | null>(null);
  const [actionMenu, setActionMenu] = React.useState<{
    studio: StudioRow;
    top: number;
    left: number;
  } | null>(null);

  // Studio Manage Modal
  const [editingStudio, setEditingStudio] = React.useState<StudioRow | null>(null);
  const [editPlan, setEditPlan] = React.useState("trial");
  const [customStorageGb, setCustomStorageGb] = React.useState(10);
  const [customMaxEvents, setCustomMaxEvents] = React.useState(2);
  const [validityAmount, setValidityAmount] = React.useState(30);
  const [validityUnit, setValidityUnit] = React.useState<"days" | "months" | "years" | "keep" | "none">("keep");

  // Editable plans state
  const [planDrafts, setPlanDrafts] = React.useState<PlatformPlan[]>([]);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/superadmin?_t=${Date.now()}`, { cache: "no-store" });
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
      setPlanDrafts(json.plans || []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  React.useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [actionMenu]);

  const openStudioDetail = (s: StudioRow) => {
    setDetailStudioEmail(s.email);
    setEditPlan(s.plan);
    setCustomStorageGb(s.storage_limit_gb);
    setCustomMaxEvents(s.max_events);
    setValidityAmount(30);
    setValidityUnit("keep");
    setActionMenu(null);
  };

  const openManageModal = (s: StudioRow) => {
    setEditingStudio(s);
    setEditPlan(s.plan);
    setCustomStorageGb(s.storage_limit_gb);
    setCustomMaxEvents(s.max_events);
    setValidityAmount(30);
    setValidityUnit("keep");
  };

  const updateStudio = async (
    email: string,
    payload: Record<string, unknown>,
    successTitle: string,
    successDesc?: string,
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
      toast.success(successTitle, successDesc);
      setEditingStudio(null);
      await loadData();
    } catch (err) {
      toast.error("Action failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveStudioModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = detailStudioEmail || editingStudio?.email;
    if (!targetEmail) return;
    const payload: Record<string, unknown> = {
      plan: editPlan,
      applyPreset: false,
      storage_limit_gb: Math.max(1, customStorageGb),
      max_events: Math.max(1, customMaxEvents),
    };

    if (validityUnit === "none") {
      payload.expires_at = null;
    } else if (validityUnit !== "keep" && validityAmount > 0) {
      const multiplier =
        validityUnit === "years" ? 365 : validityUnit === "months" ? 30 : 1;
      const days = Math.max(1, Math.round(validityAmount * multiplier));
      payload.expires_at = Date.now() + days * 24 * 60 * 60 * 1000;
      payload.plan_status = "active";
    }

    await updateStudio(
      targetEmail,
      payload,
      "Studio settings updated",
      `Saved plan, storage limit (${customStorageGb} GB), and validity for ${targetEmail}.`,
    );
  };

  const bulkStatusStudios = async (emails: string[], plan_status: "active" | "suspended") => {
    if (emails.length === 0) return;
    setBusyKey("__bulk__");
    try {
      const res = await fetch("/api/superadmin", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify({ action: "bulk_status_studios", emails, plan_status }),
      });
      if (!res.ok) throw new Error("Bulk update failed");
      toast.success(
        plan_status === "suspended" ? "Studios blocked" : "Studios activated",
        `Updated ${emails.length} studio account(s).`,
      );
      setSelectedStudios(new Set());
      await loadData();
    } catch (err) {
      toast.error("Bulk action failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    if (confirmState.kind === "delete_studio") {
      const studio = confirmState.studio;
      setBusyKey(studio.email);
      try {
        const res = await fetch(
          `/api/superadmin?studioEmail=${encodeURIComponent(studio.email)}`,
          { method: "DELETE", headers: { ...CSRF_HEADER } },
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Delete failed");
        }
        setData((prev) =>
          prev
            ? { ...prev, studios: prev.studios.filter((s) => s.email !== studio.email) }
            : prev,
        );
        toast.success("Studio deleted", `${studio.email} was removed from the platform.`);
        setConfirmState(null);
        await loadData();
      } catch (err) {
        toast.error("Delete failed", errorMessage(err));
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (confirmState.kind === "delete_event") {
      const ev = confirmState.event;
      setBusyKey(ev.id);
      try {
        const res = await fetch(`/api/superadmin?eventId=${encodeURIComponent(ev.id)}`, {
          method: "DELETE",
          headers: { ...CSRF_HEADER },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Delete failed");
        }
        setData((prev) =>
          prev
            ? {
                ...prev,
                events: prev.events.filter((item) => item.id !== ev.id),
                totals: {
                  ...prev.totals,
                  events: Math.max(0, prev.totals.events - 1),
                  photos: Math.max(0, prev.totals.photos - ev.photo_count),
                  storage_bytes: Math.max(0, prev.totals.storage_bytes - ev.storage_bytes),
                },
              }
            : prev,
        );
        toast.success("Event deleted", `"${ev.name}" and its photos were removed.`);
        setConfirmState(null);
        await loadData();
      } catch (err) {
        toast.error("Delete failed", errorMessage(err));
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (confirmState.kind === "bulk_delete_studios") {
      setBusyKey("__bulk__");
      try {
        const res = await fetch("/api/superadmin", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...CSRF_HEADER },
          body: JSON.stringify({ action: "bulk_delete_studios", emails: confirmState.emails }),
        });
        if (!res.ok) throw new Error("Bulk delete failed");
        const removed = new Set(confirmState.emails);
        setData((prev) =>
          prev ? { ...prev, studios: prev.studios.filter((s) => !removed.has(s.email)) } : prev,
        );
        setSelectedStudios(new Set());
        toast.success("Studios deleted", `Removed ${confirmState.emails.length} studio account(s).`);
        setConfirmState(null);
        await loadData();
      } catch (err) {
        toast.error("Bulk delete failed", errorMessage(err));
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (confirmState.kind === "bulk_delete_events") {
      setBusyKey("__bulk__");
      try {
        const res = await fetch("/api/superadmin", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...CSRF_HEADER },
          body: JSON.stringify({ action: "bulk_delete_events", eventIds: confirmState.eventIds }),
        });
        if (!res.ok) throw new Error("Bulk delete failed");
        const removed = new Set(confirmState.eventIds);
        setData((prev) =>
          prev ? { ...prev, events: prev.events.filter((e) => !removed.has(e.id)) } : prev,
        );
        setSelectedEvents(new Set());
        toast.success("Events deleted", `Removed ${confirmState.eventIds.length} event(s).`);
        setConfirmState(null);
        await loadData();
      } catch (err) {
        toast.error("Bulk delete failed", errorMessage(err));
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (confirmState.kind === "cleanup_expired") {
      setCleaning(true);
      try {
        const res = await fetch("/api/superadmin", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...CSRF_HEADER },
          body: JSON.stringify({ action: "cleanup_expired" }),
        });
        const json = await res.json().catch(() => ({ deleted_events: 0 }));
        toast.success(
          "Expired events cleaned",
          `Removed ${json.deleted_events || 0} expired event(s).`,
        );
        setConfirmState(null);
        await loadData();
      } catch (err) {
        toast.error("Cleanup failed", errorMessage(err));
      } finally {
        setCleaning(false);
      }
    }
  };

  const savePlan = async (plan: PlatformPlan) => {
    setBusyKey(plan.id);
    try {
      const res = await fetch("/api/superadmin", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...CSRF_HEADER },
        body: JSON.stringify(plan),
      });
      if (!res.ok) throw new Error("Could not save plan");
      toast.success("Plan updated", `Saved "${plan.name}" pricing & limits.`);
      await loadData();
    } catch (err) {
      toast.error("Save failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const filteredStudios = React.useMemo(() => {
    if (!data) return [];
    const now = Date.now();
    const q = studioQuery.trim().toLowerCase();
    return data.studios.filter((s) => {
      const isExpired = s.expires_at ? s.expires_at < now : false;
      if (studioFilter === "active" && (s.plan_status !== "active" || isExpired)) return false;
      if (studioFilter === "trial" && s.plan !== "trial") return false;
      if (studioFilter === "expired" && s.plan_status !== "suspended" && !isExpired) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.plan.toLowerCase().includes(q)
      );
    });
  }, [data, studioQuery, studioFilter]);

  const filteredEvents = React.useMemo(() => {
    if (!data) return [];
    const q = eventQuery.trim().toLowerCase();
    if (!q) return data.events;
    return data.events.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.owner_email.toLowerCase().includes(q) ||
        e.slug.toLowerCase().includes(q),
    );
  }, [data, eventQuery]);

  const now = Date.now();
  const activeStudiosCount = data
    ? data.studios.filter((s) => s.plan_status === "active" && (!s.expires_at || s.expires_at >= now)).length
    : 0;
  const trialStudiosCount = data
    ? data.studios.filter((s) => s.plan === "trial").length
    : 0;
  const expiredOrSuspendedCount = data
    ? data.studios.filter((s) => s.plan_status === "suspended" || (s.expires_at && s.expires_at < now)).length
    : 0;

  const expiringStudios = data
    ? data.studios
        .filter((s) => s.expires_at && s.expires_at - now <= 7 * 24 * 60 * 60 * 1000)
        .sort((a, b) => (a.expires_at || 0) - (b.expires_at || 0))
    : [];

  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "studios", label: "Studios & Users", icon: Building2, badge: data?.studios.length },
    { id: "events", label: "Events & Cleanup", icon: CalendarDays, badge: data?.events.length },
    { id: "plans", label: "Plans & Billing", icon: CreditCard },
  ];

  const sectionTitle =
    navItems.find((n) => n.id === section)?.label ?? "Overview";

  if (forbidden) {
    return (
      <div className="min-h-dvh dashboard-background flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <Alert tone="error" title="Super Admin Access Required">
            This page is restricted to the Zigmaa Moments owner account (
            <strong>zigmaatech@gmail.com</strong>).
          </Alert>
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
          >
            ← Back to Studio Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh overflow-hidden dashboard-background flex flex-col lg:flex-row">
      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-64 flex-col border-r border-line bg-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt="Zigmaa Logo"
                  className="h-9 w-9 rounded-xl object-cover shadow-sm ring-1 ring-brand-500/20"
                />
                <div className="min-w-0">
                  <div className="font-display text-base font-bold leading-tight text-ink">
                    Zigmaa <span className="text-[#e50914]">Moments</span>
                  </div>
                  <div className="text-[11px] font-medium text-muted">Owner Control</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close sidebar"
                className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors",
                        active
                          ? "bg-[#e50914] text-white shadow-sm"
                          : "text-ink/80 hover:bg-canvas hover:text-ink",
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            active ? "bg-white/20 text-white" : "bg-canvas text-muted",
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="border-t border-line p-3">
              <Link
                href="/dashboard"
                className="flex w-full items-center justify-between rounded-xl border border-line bg-canvas/60 px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas"
              >
                <span>Open Studio View</span>
                <ExternalLink className="h-3.5 w-3.5 text-muted" />
              </Link>
            </div>
          </aside>
        </div>
      )}

      {/* Full-Height Fixed Left Sidebar (Desktop, Collapsible to Icon Rail) */}
      <aside
        className={cn(
          "hidden lg:flex lg:h-full lg:shrink-0 lg:flex-col lg:border-r lg:border-line lg:bg-white transition-all duration-200",
          sidebarOpen ? "lg:w-64" : "lg:w-[72px]",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-line",
            sidebarOpen ? "justify-between gap-2 px-4" : "justify-center px-2",
          )}
        >
          {sidebarOpen ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/logo.png"
                  alt="Zigmaa Logo"
                  className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-brand-500/20"
                />
                <div className="min-w-0">
                  <div className="truncate font-display text-base font-bold leading-tight text-ink">
                    Zigmaa <span className="text-[#e50914]">Moments</span>
                  </div>
                  <div className="text-[11px] font-medium text-muted">Owner Control</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-canvas hover:text-ink"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="group relative flex h-10 w-10 items-center justify-center rounded-xl transition hover:bg-canvas"
            >
              <img
                src="/logo.png"
                alt="Zigmaa Logo"
                className="h-9 w-9 rounded-xl object-cover shadow-sm ring-1 ring-brand-500/20"
              />
            </button>
          )}
        </div>

        <div className={cn("flex-1 overflow-y-auto py-4", sidebarOpen ? "px-3" : "px-2")}>
          {sidebarOpen && (
            <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Menu
            </div>
          )}
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={!sidebarOpen ? item.label : undefined}
                  onClick={() => setSection(item.id)}
                  className={cn(
                    "flex w-full items-center rounded-xl text-sm font-medium transition-colors",
                    sidebarOpen ? "justify-between gap-2.5 px-3 py-2.5 text-left" : "justify-center p-2.5",
                    active
                      ? "bg-[#e50914] text-white shadow-sm"
                      : "text-ink/80 hover:bg-canvas hover:text-ink",
                  )}
                >
                  <span className={cn("flex items-center", sidebarOpen ? "gap-2.5" : "justify-center")}>
                    <Icon className="h-4 w-4 shrink-0" />
                    {sidebarOpen && <span className="truncate">{item.label}</span>}
                  </span>
                  {sidebarOpen && item.badge !== undefined && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        active ? "bg-white/20 text-white" : "bg-canvas text-muted",
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={cn("border-t border-line", sidebarOpen ? "p-3" : "p-2")}>
          <Link
            href="/dashboard"
            title={!sidebarOpen ? "Open Studio View" : undefined}
            className={cn(
              "flex w-full items-center rounded-xl border border-line bg-canvas/60 text-xs font-semibold text-ink transition-colors hover:bg-canvas",
              sidebarOpen ? "justify-between px-3 py-2.5" : "justify-center p-2.5",
            )}
          >
            {sidebarOpen && <span className="truncate">Open Studio View</span>}
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted" />
          </Link>
        </div>
      </aside>

      {/* Main Column (Scrolls Independently) */}
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-y-auto">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-line bg-white p-1.5 text-ink hover:bg-canvas lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                title="Expand sidebar"
                className="hidden rounded-lg border border-line bg-white p-1.5 text-muted hover:bg-canvas hover:text-ink lg:inline-flex"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <h1 className="font-display text-lg font-semibold text-ink sm:text-xl">
              {sectionTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadData()}
              loading={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Super Admin
            </span>
            <ProfileMenu />
          </div>
        </header>

        {/* Mobile Nav Bar */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-line bg-white px-4 py-2.5 lg:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[#e50914] text-white"
                    : "bg-canvas text-ink/80 hover:text-ink",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Page Body */}
        <main className="flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
          {data && !data.backendOk && (
            <Alert tone="warning" title="Backend needs restart">
              Restart <code>zigmaa-backend</code> on KVM 2 so platform events and storage totals load live.
            </Alert>
          )}

          {error && <Alert tone="error">{error}</Alert>}

          {loading && !data ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 rounded-2xl" />
              ))}
            </div>
          ) : data ? (
            <>
              {/* SECTION 1: PLATFORM OVERVIEW */}
              {section === "overview" && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Card className="p-5">
                      <div className="flex items-center justify-between text-xs font-medium text-muted">
                        <span>Total Studios</span>
                        <Users className="h-4 w-4 text-brand-600" />
                      </div>
                      <div className="mt-2 text-2xl font-bold text-ink">
                        {formatNumber(data.studios.length)}
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        {activeStudiosCount} active · {trialStudiosCount} trial ·{" "}
                        {expiredOrSuspendedCount} expired/blocked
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
                        {formatNumber(data.totals.photos)} photos ·{" "}
                        {formatNumber(data.totals.faces)} faces
                      </div>
                    </Card>

                    <Card className="p-5">
                      <div className="flex items-center justify-between text-xs font-medium text-muted">
                        <span>Total Cloud Storage Used</span>
                        <HardDrive className="h-4 w-4 text-emerald-600" />
                      </div>
                      <div className="mt-2 text-2xl font-bold text-ink">
                        {formatGb(data.totals.storage_bytes)}
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        Est. R2 cost: ~₹{estimateR2CostInr(data.totals.storage_bytes)}/mo
                      </div>
                    </Card>

                    <Card className="p-5">
                      <div className="flex items-center justify-between text-xs font-medium text-muted">
                        <span>Revenue & Renewals</span>
                        <IndianRupee className="h-4 w-4 text-amber-600" />
                      </div>
                      <div className="mt-2 text-2xl font-bold text-ink">
                        ₹{formatNumber(data.revenue.estimatedMrrInr)}/mo
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        {data.revenue.activePaidCount} paid · {data.revenue.expiringSoonCount}{" "}
                        expiring soon
                      </div>
                    </Card>
                  </div>

                  {/* Two Overview Data Panels (replacing Quick Actions) */}
                  <div className="grid gap-5 lg:grid-cols-2">
                    <Card>
                      <CardHeader
                        title="Recent Studios"
                        description="Latest studio accounts and their storage consumption"
                        action={
                          <button
                            type="button"
                            onClick={() => setSection("studios")}
                            className="text-xs font-semibold text-brand-700 hover:underline"
                          >
                            View all →
                          </button>
                        }
                      />
                      <div className="divide-y divide-line p-5">
                        {data.studios.slice(0, 5).map((s) => (
                          <div key={s.email} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-ink">{s.name}</div>
                              <div className="truncate text-xs text-muted">{s.email}</div>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="text-xs font-semibold uppercase text-ink">
                                {s.plan}
                              </div>
                              <div className="text-[11px] text-muted">
                                {formatGb(s.storage_bytes)} / {s.storage_limit_gb} GB
                              </div>
                            </div>
                          </div>
                        ))}
                        {data.studios.length === 0 && (
                          <p className="text-xs text-muted">No studios registered yet.</p>
                        )}
                      </div>
                    </Card>

                    <Card>
                      <CardHeader
                        title="Expiring Soon & Renewals"
                        description="Studios whose trial or subscription expires within 7 days"
                        action={
                          <button
                            type="button"
                            onClick={() => setSection("studios")}
                            className="text-xs font-semibold text-brand-700 hover:underline"
                          >
                            Manage →
                          </button>
                        }
                      />
                      <div className="divide-y divide-line p-5">
                        {expiringStudios.slice(0, 5).map((s) => {
                          const isExp = s.expires_at ? s.expires_at < now : false;
                          return (
                            <div key={s.email} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium text-ink">{s.name}</div>
                                <div className="truncate text-xs text-muted">{s.email}</div>
                              </div>
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                                  isExp
                                    ? "bg-rose-50 text-rose-700"
                                    : "bg-amber-50 text-amber-800",
                                )}
                              >
                                {isExp
                                  ? "Expired"
                                  : s.expires_at
                                  ? new Date(s.expires_at).toLocaleDateString()
                                  : ""}
                              </span>
                            </div>
                          );
                        })}
                        {expiringStudios.length === 0 && (
                          <p className="text-xs text-muted">No upcoming renewals in the next 7 days.</p>
                        )}
                      </div>
                    </Card>
                  </div>
                </div>
              )}

              {/* SECTION 2: STUDIOS & USERS */}
              {section === "studios" && (() => {
                const detailStudio = detailStudioEmail
                  ? data.studios.find((s) => s.email === detailStudioEmail) ?? null
                  : null;

                if (detailStudio) {
                  const expired = detailStudio.expires_at ? detailStudio.expires_at < Date.now() : false;
                  const usedGb = detailStudio.storage_bytes / (1024 ** 3);
                  const storagePct =
                    detailStudio.storage_limit_gb > 0
                      ? Math.min(100, Math.round((usedGb / detailStudio.storage_limit_gb) * 100))
                      : 0;
                  const studioEvents = data.events.filter(
                    (ev) => ev.owner_email.toLowerCase() === detailStudio.email.toLowerCase(),
                  );
                  const isBusy = busyKey === detailStudio.email;
                  const initials = (detailStudio.name || detailStudio.email).slice(0, 2).toUpperCase();

                  return (
                    <div className="space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDetailStudioEmail(null)}
                          icon={<ArrowLeft className="h-4 w-4" />}
                        >
                          Back to Studios
                        </Button>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant={detailStudio.plan_status === "suspended" ? "primary" : "outline"}
                            disabled={isBusy}
                            onClick={() =>
                              void updateStudio(
                                detailStudio.email,
                                {
                                  plan_status:
                                    detailStudio.plan_status === "suspended" ? "active" : "suspended",
                                },
                                detailStudio.plan_status === "suspended"
                                  ? "Studio activated"
                                  : "Studio blocked",
                                detailStudio.email,
                              )
                            }
                            icon={
                              detailStudio.plan_status === "suspended" ? (
                                <ShieldCheck className="h-3.5 w-3.5" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                              )
                            }
                          >
                            {detailStudio.plan_status === "suspended" ? "Activate Account" : "Block Account"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmState({ kind: "delete_studio", studio: detailStudio })
                            }
                            icon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                          >
                            Delete Studio
                          </Button>
                        </div>
                      </div>

                      {/* Studio Identity & Activity Header */}
                      <Card className="p-5 sm:p-6">
                        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-center gap-4">
                            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-brand-50 text-lg font-bold text-[#e50914] ring-1 ring-brand-200">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-xl font-bold text-ink">
                                  {detailStudio.name}
                                </h2>
                                <span
                                  className={cn(
                                    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                                    detailStudio.plan_status === "suspended"
                                      ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                                      : expired
                                      ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                                      : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
                                  )}
                                >
                                  {detailStudio.plan_status === "suspended"
                                    ? "Blocked"
                                    : expired
                                    ? "Expired"
                                    : "Active"}
                                </span>
                              </div>
                              <p className="text-sm text-muted">{detailStudio.email}</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-right">
                            <div>
                              <span className="text-muted">Joined:</span>{" "}
                              <strong className="text-ink">
                                {detailStudio.created_at
                                  ? new Date(detailStudio.created_at).toLocaleDateString()
                                  : "—"}
                              </strong>
                            </div>
                            <div>
                              <span className="text-muted">Last Login:</span>{" "}
                              <strong className="text-ink">
                                {detailStudio.last_login_at
                                  ? new Date(detailStudio.last_login_at).toLocaleString()
                                  : "Active Session"}
                              </strong>
                            </div>
                            <div>
                              <span className="text-muted">Company:</span>{" "}
                              <strong className="text-ink">{detailStudio.company || "—"}</strong>
                            </div>
                            <div>
                              <span className="text-muted">Contact:</span>{" "}
                              <strong className="text-ink">{detailStudio.contact || "—"}</strong>
                            </div>
                          </div>
                        </div>
                      </Card>

                      {/* Studio Usage Stats */}
                      <div className="grid gap-4 sm:grid-cols-3">
                        <Card className="p-5">
                          <div className="text-xs font-medium text-muted">Events Created</div>
                          <div className="mt-1.5 text-2xl font-bold text-ink">
                            {detailStudio.events_count}{" "}
                            <span className="text-sm font-normal text-muted">
                              / {detailStudio.max_events} limit
                            </span>
                          </div>
                        </Card>
                        <Card className="p-5">
                          <div className="text-xs font-medium text-muted">Total Photos</div>
                          <div className="mt-1.5 text-2xl font-bold text-ink">
                            {formatNumber(detailStudio.photos_count)}
                          </div>
                        </Card>
                        <Card className="p-5">
                          <div className="flex items-center justify-between text-xs font-medium text-muted">
                            <span>Cloud Storage Used</span>
                            <span>{storagePct}%</span>
                          </div>
                          <div className="mt-1.5 text-xl font-bold text-ink">
                            {formatGb(detailStudio.storage_bytes)}{" "}
                            <span className="text-sm font-normal text-muted">
                              / {detailStudio.storage_limit_gb} GB
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                storagePct > 85 ? "bg-rose-500" : "bg-emerald-500",
                              )}
                              style={{ width: `${storagePct}%` }}
                            />
                          </div>
                        </Card>
                      </div>

                      {/* Plan, Limits & Validity Editor */}
                      <Card>
                        <CardHeader
                          title="Plan, Limits & Validity"
                          description={`Current expiry: ${
                            detailStudio.expires_at
                              ? new Date(detailStudio.expires_at).toLocaleString()
                              : "No expiry"
                          }`}
                        />
                        <form onSubmit={handleSaveStudioModal} className="space-y-4 p-5">
                          <div className="grid gap-4 sm:grid-cols-3">
                            <Field label="Subscription Plan" htmlFor="detail-plan">
                              <Select
                                id="detail-plan"
                                value={editPlan}
                                onChange={(e) => {
                                  const nextPlan = e.target.value;
                                  setEditPlan(nextPlan);
                                  const preset = data.plans.find((p) => p.id === nextPlan);
                                  if (preset) {
                                    setCustomStorageGb(preset.storage_limit_gb);
                                    setCustomMaxEvents(preset.max_events);
                                    setValidityAmount(preset.validity_days);
                                    setValidityUnit("days");
                                  }
                                }}
                              >
                                {data.plans.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} (₹{p.price_inr})
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            <Field label="Storage Limit (GB)" htmlFor="detail-storage">
                              <Input
                                id="detail-storage"
                                type="number"
                                min={1}
                                value={customStorageGb}
                                onChange={(e) => setCustomStorageGb(Number(e.target.value) || 1)}
                              />
                            </Field>

                            <Field label="Max Events Limit" htmlFor="detail-max-events">
                              <Input
                                id="detail-max-events"
                                type="number"
                                min={1}
                                value={customMaxEvents}
                                onChange={(e) => setCustomMaxEvents(Number(e.target.value) || 1)}
                              />
                            </Field>
                          </div>

                          <Field label="Access Validity (Manual Days / Months / Years)" htmlFor="detail-validity">
                            <div className="grid max-w-md grid-cols-2 gap-2">
                              <Select
                                id="detail-validity"
                                value={validityUnit}
                                onChange={(e) =>
                                  setValidityUnit(
                                    e.target.value as "days" | "months" | "years" | "keep" | "none",
                                  )
                                }
                              >
                                <option value="keep">Keep Current Expiry</option>
                                <option value="days">Set Days from Today</option>
                                <option value="months">Set Months from Today</option>
                                <option value="years">Set Years from Today</option>
                                <option value="none">No Expiry (Unlimited)</option>
                              </Select>
                              {(validityUnit === "days" ||
                                validityUnit === "months" ||
                                validityUnit === "years") && (
                                <Input
                                  type="number"
                                  min={1}
                                  value={validityAmount}
                                  onChange={(e) => setValidityAmount(Number(e.target.value) || 1)}
                                  placeholder="Count"
                                />
                              )}
                            </div>
                          </Field>

                          <div className="flex justify-end border-t border-line pt-4">
                            <Button type="submit" loading={isBusy} icon={<Save className="h-4 w-4" />}>
                              Save Plan & Limits
                            </Button>
                          </div>
                        </form>
                      </Card>

                      {/* Studio's Events */}
                      <Card>
                        <CardHeader
                          title={`Studio Events (${studioEvents.length})`}
                          description="All events owned by this studio"
                        />
                        {studioEvents.length === 0 ? (
                          <div className="p-6 text-center text-sm text-muted">
                            This studio has not created any events yet.
                          </div>
                        ) : (
                          <div className="divide-y divide-line">
                            {studioEvents.map((ev) => (
                              <div
                                key={ev.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-ink">{ev.name}</span>
                                    <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[11px] text-muted">
                                      {ev.slug}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted">
                                    <span>Photos: {ev.photo_count}</span>
                                    <span>Storage: {formatGb(ev.storage_bytes)}</span>
                                    {ev.created_at && <span>Created: {formatDate(ev.created_at)}</span>}
                                    {ev.guest_link_expires_at && (
                                      <span>Expires: {formatDate(ev.guest_link_expires_at)}</span>
                                    )}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={busyKey === ev.id}
                                  onClick={() => setConfirmState({ kind: "delete_event", event: ev })}
                                  icon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                                >
                                  Delete
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </Card>
                    </div>
                  );
                }

                const allFilteredSelected =
                  filteredStudios.length > 0 &&
                  filteredStudios.every((s) => selectedStudios.has(s.email));

                return (
                  <div className="space-y-4">
                    <Card className="p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: "all", label: `All (${data.studios.length})` },
                              { id: "active", label: `Active (${activeStudiosCount})` },
                              { id: "trial", label: `Trial (${trialStudiosCount})` },
                              { id: "expired", label: `Expired / Blocked (${expiredOrSuspendedCount})` },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setStudioFilter(tab.id)}
                              className={cn(
                                "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                                studioFilter === tab.id
                                  ? "bg-[#e50914] text-white shadow-xs"
                                  : "bg-canvas text-ink/75 hover:bg-zinc-200/70 hover:text-ink",
                              )}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                        <div className="relative w-full lg:max-w-xs">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                          <Input
                            type="search"
                            placeholder="Search name, email, or plan"
                            value={studioQuery}
                            onChange={(e) => setStudioQuery(e.target.value)}
                            className="pl-9 text-xs"
                          />
                        </div>
                      </div>
                    </Card>

                    {selectedStudios.size > 0 && (
                      <Card className="border-brand-200 bg-brand-50/60 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-ink">
                            {selectedStudios.size} studio(s) selected
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyKey === "__bulk__"}
                              onClick={() =>
                                void bulkStatusStudios(Array.from(selectedStudios), "active")
                              }
                            >
                              Activate Selected
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyKey === "__bulk__"}
                              onClick={() =>
                                void bulkStatusStudios(Array.from(selectedStudios), "suspended")
                              }
                            >
                              Block Selected
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyKey === "__bulk__"}
                              onClick={() =>
                                setConfirmState({
                                  kind: "bulk_delete_studios",
                                  emails: Array.from(selectedStudios),
                                })
                              }
                              icon={<Trash2 className="h-3.5 w-3.5" />}
                            >
                              Delete Selected
                            </Button>
                            <button
                              type="button"
                              onClick={() => setSelectedStudios(new Set())}
                              className="text-xs font-medium text-muted hover:text-ink"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                      </Card>
                    )}

                    {filteredStudios.length === 0 ? (
                      <Card>
                        <EmptyState
                          icon={<Users className="h-6 w-6 text-muted" />}
                          title="No studios found"
                          description="Signed-up studio accounts matching your filter will appear here."
                        />
                      </Card>
                    ) : (
                      <Card className="overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left text-sm">
                            <thead>
                              <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold uppercase tracking-wider text-muted">
                                <th className="w-10 px-4 py-3">
                                  <input
                                    type="checkbox"
                                    aria-label="Select all studios"
                                    checked={allFilteredSelected}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedStudios(new Set(filteredStudios.map((s) => s.email)));
                                      } else {
                                        setSelectedStudios(new Set());
                                      }
                                    }}
                                    className="h-4 w-4 rounded border-line accent-[#e50914] cursor-pointer"
                                  />
                                </th>
                                <th className="px-3 py-3">Studio / Gmail</th>
                                <th className="px-3 py-3">Plan</th>
                                <th className="px-3 py-3">Expiry</th>
                                <th className="px-3 py-3">Status</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {filteredStudios.map((s) => {
                                const expired = s.expires_at ? s.expires_at < Date.now() : false;
                                const initials = (s.name || s.email).slice(0, 2).toUpperCase();
                                const planObj = data.plans.find((p) => p.id === s.plan);
                                const isSelected = selectedStudios.has(s.email);

                                return (
                                  <tr
                                    key={s.email}
                                    className={cn(
                                      "transition-colors hover:bg-canvas/40",
                                      isSelected && "bg-brand-50/30",
                                    )}
                                  >
                                    <td className="px-4 py-3">
                                      <input
                                        type="checkbox"
                                        aria-label={`Select ${s.email}`}
                                        checked={isSelected}
                                        onChange={(e) => {
                                          setSelectedStudios((prev) => {
                                            const next = new Set(prev);
                                            if (e.target.checked) next.add(s.email);
                                            else next.delete(s.email);
                                            return next;
                                          });
                                        }}
                                        className="h-4 w-4 rounded border-line accent-[#e50914] cursor-pointer"
                                      />
                                    </td>
                                    <td className="px-3 py-3">
                                      <button
                                        type="button"
                                        onClick={() => openStudioDetail(s)}
                                        className="flex items-center gap-2.5 text-left group"
                                      >
                                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-[#e50914] ring-1 ring-brand-200">
                                          {initials}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="truncate font-semibold text-ink group-hover:text-[#e50914] transition-colors">
                                            {s.name}
                                          </div>
                                          <div className="truncate text-xs text-muted">
                                            {s.email}
                                          </div>
                                        </div>
                                      </button>
                                    </td>

                                    <td className="px-3 py-3 whitespace-nowrap">
                                      <span className="inline-flex items-center rounded-lg border border-line bg-canvas/70 px-2.5 py-1 text-xs font-medium text-ink">
                                        {planObj ? planObj.name : s.plan.toUpperCase()}
                                      </span>
                                    </td>

                                    <td className="px-3 py-3 whitespace-nowrap text-xs text-muted">
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="h-3 w-3" />
                                        {s.expires_at
                                          ? new Date(s.expires_at).toLocaleDateString()
                                          : "No expiry"}
                                      </span>
                                    </td>

                                    <td className="px-3 py-3 whitespace-nowrap">
                                      <span
                                        className={cn(
                                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                                          s.plan_status === "suspended"
                                            ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                                            : expired
                                            ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                                            : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
                                        )}
                                      >
                                        {s.plan_status === "suspended"
                                          ? "Blocked"
                                          : expired
                                          ? "Expired"
                                          : "Active"}
                                      </span>
                                    </td>

                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                      <button
                                        type="button"
                                        aria-label={`Actions for ${s.email}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          setActionMenu((prev) =>
                                            prev?.studio.email === s.email
                                              ? null
                                              : {
                                                  studio: s,
                                                  top: rect.bottom + 6,
                                                  left: Math.min(rect.right - 180, window.innerWidth - 196),
                                                },
                                          );
                                        }}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-muted transition hover:bg-canvas hover:text-ink"
                                      >
                                        <MoreVertical className="h-4 w-4" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </Card>
                    )}
                  </div>
                );
              })()}

              {/* SECTION 3: EVENTS & STORAGE CLEANUP */}
              {section === "events" && (() => {
                const allEventsSelected =
                  filteredEvents.length > 0 &&
                  filteredEvents.every((ev) => selectedEvents.has(ev.id));

                return (
                  <div className="space-y-4">
                    <Card className="p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3 flex-1">
                          {filteredEvents.length > 0 && (
                            <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                              <input
                                type="checkbox"
                                checked={allEventsSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedEvents(new Set(filteredEvents.map((ev) => ev.id)));
                                  } else {
                                    setSelectedEvents(new Set());
                                  }
                                }}
                                className="h-4 w-4 rounded border-line accent-[#e50914] cursor-pointer"
                              />
                              Select All
                            </label>
                          )}
                          <div className="relative max-w-sm flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                            <Input
                              type="search"
                              placeholder="Search event name or studio email"
                              value={eventQuery}
                              onChange={(e) => setEventQuery(e.target.value)}
                              className="pl-9 text-xs"
                            />
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={cleaning}
                          onClick={() => setConfirmState({ kind: "cleanup_expired" })}
                          icon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                        >
                          Clean Expired Events
                        </Button>
                      </div>
                    </Card>

                    {selectedEvents.size > 0 && (
                      <Card className="border-brand-200 bg-brand-50/60 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-ink">
                            {selectedEvents.size} event(s) selected
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyKey === "__bulk__"}
                              onClick={() =>
                                setConfirmState({
                                  kind: "bulk_delete_events",
                                  eventIds: Array.from(selectedEvents),
                                })
                              }
                              icon={<Trash2 className="h-3.5 w-3.5" />}
                            >
                              Delete Selected
                            </Button>
                            <button
                              type="button"
                              onClick={() => setSelectedEvents(new Set())}
                              className="text-xs font-medium text-muted hover:text-ink"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                      </Card>
                    )}

                    {filteredEvents.length === 0 ? (
                      <Card>
                        <EmptyState
                          icon={<CalendarDays className="h-6 w-6 text-muted" />}
                          title="No events found"
                          description="Studio events will appear here."
                        />
                      </Card>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredEvents.map((ev) => {
                          const isSelected = selectedEvents.has(ev.id);
                          return (
                            <Card
                              key={ev.id}
                              className={cn("p-4", isSelected && "border-brand-300 bg-brand-50/20")}
                            >
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-start gap-3 min-w-0">
                                  <input
                                    type="checkbox"
                                    aria-label={`Select event ${ev.name}`}
                                    checked={isSelected}
                                    onChange={(e) => {
                                      setSelectedEvents((prev) => {
                                        const next = new Set(prev);
                                        if (e.target.checked) next.add(ev.id);
                                        else next.delete(ev.id);
                                        return next;
                                      });
                                    }}
                                    className="mt-1 h-4 w-4 rounded border-line accent-[#e50914] cursor-pointer"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-ink">{ev.name}</span>
                                      <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[11px] text-muted">
                                        {ev.slug}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                                      <span>Studio: {ev.owner_email}</span>
                                      <span>Photos: {ev.photo_count}</span>
                                      <span>Storage: {formatGb(ev.storage_bytes)}</span>
                                      {ev.created_at && <span>Created: {formatDate(ev.created_at)}</span>}
                                      {ev.guest_link_expires_at && (
                                        <span>Expires: {formatDate(ev.guest_link_expires_at)}</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={busyKey === ev.id}
                                  onClick={() => setConfirmState({ kind: "delete_event", event: ev })}
                                  icon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                                >
                                  Delete
                                </Button>
                              </div>
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* SECTION 4: PLANS & BILLING */}
              {section === "plans" && (
                <div className="space-y-4">
                  <Alert tone="info" title="Plans & Billing (Monthly / Yearly / Trial)">
                    Edit plan prices, billing cycles (Monthly or Yearly), storage limits, and
                    validity days below. Changes reflect immediately on the user Plans page.
                  </Alert>

                  <div className="grid gap-4 md:grid-cols-2">
                    {planDrafts.map((plan, idx) => (
                      <Card key={plan.id}>
                        <CardHeader
                          title={plan.name}
                          description={`Plan ID: ${plan.id}`}
                        />
                        <div className="space-y-3 p-5">
                          <div className="grid grid-cols-2 gap-3">
                            <Field label="Price (₹ INR)" htmlFor={`plan-price-${plan.id}`}>
                              <Input
                                id={`plan-price-${plan.id}`}
                                type="number"
                                value={plan.price_inr}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 0;
                                  setPlanDrafts((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, price_inr: v } : p)),
                                  );
                                }}
                              />
                            </Field>
                            <Field label="Billing Cycle" htmlFor={`plan-cycle-${plan.id}`}>
                              <Select
                                id={`plan-cycle-${plan.id}`}
                                value={plan.billing_cycle}
                                disabled={plan.id === "trial"}
                                onChange={(e) => {
                                  const cycle = e.target.value;
                                  setPlanDrafts((prev) =>
                                    prev.map((p, i) =>
                                      i === idx
                                        ? {
                                            ...p,
                                            billing_cycle: cycle,
                                            validity_days:
                                              cycle === "yearly"
                                                ? 365
                                                : cycle === "monthly"
                                                ? 30
                                                : p.validity_days,
                                          }
                                        : p,
                                    ),
                                  );
                                }}
                              >
                                {plan.id === "trial" ? (
                                  <option value={plan.billing_cycle}>
                                    {plan.validity_days} day(s)
                                  </option>
                                ) : (
                                  <>
                                    <option value="monthly">Monthly (30 days)</option>
                                    <option value="yearly">Yearly (365 days)</option>
                                    <option value="per event">Per Event</option>
                                  </>
                                )}
                              </Select>
                            </Field>
                          </div>

                          <div className="grid grid-cols-3 gap-3">
                            <Field label="Storage (GB)" htmlFor={`plan-gb-${plan.id}`}>
                              <Input
                                id={`plan-gb-${plan.id}`}
                                type="number"
                                value={plan.storage_limit_gb}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 1;
                                  setPlanDrafts((prev) =>
                                    prev.map((p, i) =>
                                      i === idx ? { ...p, storage_limit_gb: v } : p,
                                    ),
                                  );
                                }}
                              />
                            </Field>
                            <Field label="Max Events" htmlFor={`plan-ev-${plan.id}`}>
                              <Input
                                id={`plan-ev-${plan.id}`}
                                type="number"
                                value={plan.max_events}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 1;
                                  setPlanDrafts((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, max_events: v } : p)),
                                  );
                                }}
                              />
                            </Field>
                            <Field label="Validity (Days)" htmlFor={`plan-days-${plan.id}`}>
                              <Input
                                id={`plan-days-${plan.id}`}
                                type="number"
                                value={plan.validity_days}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 1;
                                  setPlanDrafts((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, validity_days: v } : p)),
                                  );
                                }}
                              />
                            </Field>
                          </div>

                          <Button
                            className="w-full"
                            size="sm"
                            loading={busyKey === plan.id}
                            onClick={() => void savePlan(plan)}
                            icon={<Save className="h-3.5 w-3.5" />}
                          >
                            Save Plan
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Studio Limits & Manual Validity Modal */}
      <Modal
        open={Boolean(editingStudio)}
        onClose={() => setEditingStudio(null)}
        size="sm"
        title={editingStudio ? `Manage Studio — ${editingStudio.name}` : "Manage Studio"}
        description={editingStudio?.email}
      >
        {editingStudio && (
          <form onSubmit={handleSaveStudioModal} className="space-y-4">
            <Field label="Subscription Plan" htmlFor="modal-plan">
              <Select
                id="modal-plan"
                value={editPlan}
                onChange={(e) => setEditPlan(e.target.value)}
              >
                {data?.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (₹{p.price_inr} / {p.billing_cycle})
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Storage Limit (GB)" htmlFor="custom-storage-gb">
                <Input
                  id="custom-storage-gb"
                  type="number"
                  min={1}
                  value={customStorageGb}
                  onChange={(e) => setCustomStorageGb(Number(e.target.value) || 1)}
                />
              </Field>
              <Field label="Max Events Limit" htmlFor="custom-max-events">
                <Input
                  id="custom-max-events"
                  type="number"
                  min={1}
                  value={customMaxEvents}
                  onChange={(e) => setCustomMaxEvents(Number(e.target.value) || 1)}
                />
              </Field>
            </div>

            <Field label="Access Validity (Manual Days / Months / Years)" htmlFor="validity-unit">
              <div className="grid grid-cols-2 gap-2">
                <Select
                  id="validity-unit"
                  value={validityUnit}
                  onChange={(e) =>
                    setValidityUnit(
                      e.target.value as "days" | "months" | "years" | "keep" | "none",
                    )
                  }
                >
                  <option value="keep">Keep Current Expiry</option>
                  <option value="days">Set Days from Today</option>
                  <option value="months">Set Months from Today</option>
                  <option value="years">Set Years from Today</option>
                  <option value="none">No Expiry (Unlimited)</option>
                </Select>
                {(validityUnit === "days" ||
                  validityUnit === "months" ||
                  validityUnit === "years") && (
                  <Input
                    type="number"
                    min={1}
                    value={validityAmount}
                    onChange={(e) => setValidityAmount(Number(e.target.value) || 1)}
                    placeholder="Count"
                  />
                )}
              </div>
            </Field>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setEditingStudio(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={busyKey === editingStudio.email}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Proper In-App Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={() => void executeConfirm()}
        danger
        loading={
          confirmState?.kind === "cleanup_expired"
            ? cleaning
            : confirmState?.kind === "delete_studio"
            ? busyKey === confirmState.studio.email
            : confirmState?.kind === "delete_event"
            ? busyKey === confirmState.event.id
            : confirmState?.kind === "bulk_delete_studios" ||
              confirmState?.kind === "bulk_delete_events"
            ? busyKey === "__bulk__"
            : false
        }
        title={
          confirmState?.kind === "delete_studio"
            ? "Delete Studio Account?"
            : confirmState?.kind === "delete_event"
            ? "Delete Event Permanently?"
            : confirmState?.kind === "bulk_delete_studios"
            ? `Delete ${confirmState.emails.length} Studio(s)?`
            : confirmState?.kind === "bulk_delete_events"
            ? `Delete ${confirmState.eventIds.length} Event(s)?`
            : "Clean Expired Events?"
        }
        description={
          confirmState?.kind === "delete_studio"
            ? `Are you sure you want to delete "${confirmState.studio.name}" (${confirmState.studio.email})? They will no longer be able to sign in.`
            : confirmState?.kind === "delete_event"
            ? `Permanently delete "${confirmState.event.name}" and all ${confirmState.event.photo_count} photos from database and cloud storage?`
            : confirmState?.kind === "bulk_delete_studios"
            ? `Permanently delete ${confirmState.emails.length} selected studio account(s)?`
            : confirmState?.kind === "bulk_delete_events"
            ? `Permanently delete ${confirmState.eventIds.length} selected event(s) and all their photos?`
            : "This will permanently delete all expired events and free up Cloudflare R2 storage."
        }
        confirmLabel={
          confirmState?.kind === "cleanup_expired" ? "Clean Expired" : "Delete"
        }
      />

      {/* 3-Dots Row Action Portal Menu */}
      {actionMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: Math.min(actionMenu.top, window.innerHeight - 160),
              left: actionMenu.left,
              width: 180,
              zIndex: 9999,
            }}
            className="rounded-xl border border-line bg-white p-1.5 shadow-2xl ring-1 ring-black/5"
          >
            <button
              type="button"
              onClick={() => openStudioDetail(actionMenu.studio)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-canvas"
            >
              <Eye className="h-3.5 w-3.5 text-muted" />
              <span>Manage & Details</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const s = actionMenu.studio;
                setActionMenu(null);
                void updateStudio(
                  s.email,
                  { plan_status: s.plan_status === "suspended" ? "active" : "suspended" },
                  s.plan_status === "suspended" ? "Studio activated" : "Studio blocked",
                  s.email,
                );
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-canvas"
            >
              {actionMenu.studio.plan_status === "suspended" ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Activate Studio</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                  <span>Block Studio</span>
                </>
              )}
            </button>
            <div className="my-1 border-t border-line" />
            <button
              type="button"
              onClick={() => {
                const s = actionMenu.studio;
                setActionMenu(null);
                setConfirmState({ kind: "delete_studio", studio: s });
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Studio</span>
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
