import type { Metadata } from "next";
import { Mail, Phone, Globe } from "lucide-react";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = {
  title: "Contact Us · Zigmaa Moments",
};

export default function ContactPage() {
  return (
    <PolicyShell title="Contact Us">
      <p>
        Need help with studio onboarding, Razorpay billing, custom storage limits, or camera FTP
        setup? Reach out to the <strong>Zigmaa Tech</strong> support team.
      </p>

      <div className="grid gap-4 sm:grid-cols-3 pt-2">
        <div className="rounded-2xl border border-line bg-canvas/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Mail className="h-4 w-4 text-[#e50914]" />
            <span>Email Support</span>
          </div>
          <a
            href="mailto:zigmaatech@gmail.com"
            className="mt-2 block text-sm font-semibold text-ink hover:text-[#e50914]"
          >
            zigmaatech@gmail.com
          </a>
        </div>

        <div className="rounded-2xl border border-line bg-canvas/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Phone className="h-4 w-4 text-[#e50914]" />
            <span>Phone / WhatsApp</span>
          </div>
          <a
            href="tel:+919361630080"
            className="mt-2 block text-sm font-semibold text-ink hover:text-[#e50914]"
          >
            +91 93616 30080
          </a>
        </div>

        <div className="rounded-2xl border border-line bg-canvas/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Globe className="h-4 w-4 text-[#e50914]" />
            <span>Platform</span>
          </div>
          <div className="mt-2 text-sm font-semibold text-ink">zigmaamoments.com</div>
        </div>
      </div>

      <section className="space-y-1 pt-2 text-xs text-muted">
        <p>
          <strong>Legal Entity:</strong> Zigmaa Tech
        </p>
        <p>
          <strong>Support Hours:</strong> Monday – Saturday, 9:30 AM – 7:00 PM IST
        </p>
      </section>
    </PolicyShell>
  );
}
