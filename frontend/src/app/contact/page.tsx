import type { Metadata } from "next";
import { Mail, Phone, Globe, MapPin } from "lucide-react";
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
            href="mailto:info@zigmaatech.com"
            className="mt-2 block text-sm font-semibold text-ink hover:text-[#e50914]"
          >
            info@zigmaatech.com
          </a>
        </div>

        <div className="rounded-2xl border border-line bg-canvas/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Phone className="h-4 w-4 text-[#e50914]" />
            <span>Phone / WhatsApp</span>
          </div>
          <a
            href="tel:+918870235207"
            className="mt-2 block text-sm font-semibold text-ink hover:text-[#e50914]"
          >
            +91 88702 35207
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

      <div className="rounded-2xl border border-line bg-canvas/50 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted">
          <MapPin className="h-4 w-4 text-[#e50914]" />
          <span>Registered Business Address</span>
        </div>
        <p className="mt-2 text-sm font-medium text-ink">
          26B/41A, Ebenezer Castle, Kamaraj Nagar 3rd Street, Thoothukudi - 628008.
        </p>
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
