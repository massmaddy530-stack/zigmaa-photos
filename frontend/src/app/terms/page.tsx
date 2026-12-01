import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = {
  title: "Terms & Conditions · Zigmaa Moments",
};

export default function TermsPage() {
  return (
    <PolicyShell title="Terms & Conditions">
      <p>
        By accessing or subscribing to <strong>Zigmaa Moments</strong> (operated by Zigmaa Tech),
        you agree to the following terms and conditions.
      </p>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">1. Service &amp; Subscription Plans</h2>
        <p>
          Zigmaa Moments provides AI-powered event photo management, guest selfie face search,
          watermarking, and direct camera FTP / folder sync for photography studios. Plans include
          Free Trial, Pay-Per-Event (₹499), Starter Studio (₹999/month), Pro Studio (₹2,499/month),
          and Agency / Team (₹4,999/month) with defined storage and event limits.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">2. Acceptable Use</h2>
        <p>
          Studios are solely responsible for ensuring they hold necessary client permissions and
          copyrights for all photos uploaded to the platform. Uploading unlawful, abusive, or
          prohibited content is strictly forbidden and may result in immediate account suspension.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">3. Validity &amp; Storage Expiry</h2>
        <p>
          Access to dashboard uploads and event creation remains active for the duration of your
          active trial or paid subscription. Expired events may be cleaned up after their validity
          period to maintain platform storage health.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">4. Governing Law</h2>
        <p>
          These terms are governed by the laws of India. Any disputes are subject to the
          jurisdiction of courts in Tamil Nadu, India.
        </p>
      </section>
    </PolicyShell>
  );
}
