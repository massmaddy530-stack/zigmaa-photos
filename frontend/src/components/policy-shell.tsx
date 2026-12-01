import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export function PolicyShell({
  title,
  updatedAt = "December 1, 2026",
  children,
}: {
  title: string;
  updatedAt?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh dashboard-background text-ink flex flex-col">
      <header className="border-b border-line bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/login" className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Zigmaa Moments"
              className="h-9 w-9 rounded-xl object-cover shadow-sm ring-1 ring-brand-500/20"
            />
            <span className="font-display text-base font-bold text-ink">
              Zigmaa <span className="text-[#e50914]">Moments</span>
            </span>
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-xs transition hover:bg-canvas"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="rounded-3xl border border-line bg-white p-6 shadow-sm sm:p-10">
          <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">{title}</h1>
          <p className="mt-1 text-xs text-muted">Last updated: {updatedAt}</p>
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-ink/85">{children}</div>
        </div>
      </main>

      <footer className="border-t border-line bg-white/80 py-6 text-center text-xs text-muted">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4">
          <span>© {new Date().getFullYear()} Zigmaa Tech · Zigmaa Moments</span>
          <Link href="/privacy" className="hover:text-ink hover:underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-ink hover:underline">
            Terms &amp; Conditions
          </Link>
          <Link href="/refund" className="hover:text-ink hover:underline">
            Refund Policy
          </Link>
          <Link href="/contact" className="hover:text-ink hover:underline">
            Contact Us
          </Link>
        </div>
      </footer>
    </div>
  );
}
