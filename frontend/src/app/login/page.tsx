import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: { absolute: "Sign in · Zigmaa Moments" },
  description:
    "Sign in to Zigmaa Moments — AI event photo sharing, guest selfie face match, and direct camera FTP for photography studios.",
  alternates: { canonical: "https://zigmaamoments.com/login" },
};

export default async function LoginPage() {
  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#0d0102] flex items-center justify-center lg:justify-start">
      {/* Full-bleed Luxury Studio Photography Background */}
      <img
        src="/zigmaa-login-hero.png"
        alt="Zigmaa Moments Photography Studio"
        className="absolute inset-0 h-full w-full object-cover object-center select-none pointer-events-none"
      />

      {/* Cinematic subtle contrast vignette & gradient overlays */}
      <div className="absolute inset-0 bg-black/40 pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/30 to-black/10 pointer-events-none" />

      {/* Floating Glassmorphic Login Card positioned to the left (matching the reference design) */}
      <div className="relative z-10 w-full min-h-dvh flex items-center justify-center lg:justify-start px-4 sm:px-8 lg:px-16 xl:px-24 py-3 sm:py-4">
        <div className="w-full max-w-[420px] rounded-[28px] border border-white/15 bg-black/50 backdrop-blur-2xl p-5 sm:p-6 shadow-[0_25px_60px_rgba(0,0,0,0.85),-8px_0_35px_rgba(229,9,20,0.28)] ring-1 ring-white/10 transition-all">
          <Suspense>
            <LoginForm />
          </Suspense>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-white/10 pt-2.5 text-[11px] text-white/50">
            <Link href="/privacy" className="hover:text-white/85 transition-colors">
              Privacy
            </Link>
            <span>·</span>
            <Link href="/terms" className="hover:text-white/85 transition-colors">
              Terms
            </Link>
            <span>·</span>
            <Link href="/refund" className="hover:text-white/85 transition-colors">
              Refund
            </Link>
            <span>·</span>
            <Link href="/contact" className="hover:text-white/85 transition-colors">
              Contact
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
