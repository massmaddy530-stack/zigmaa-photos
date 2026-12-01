import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = {
  title: "Privacy Policy · Zigmaa Moments",
};

export default function PrivacyPage() {
  return (
    <PolicyShell title="Privacy Policy">
      <p>
        Zigmaa Moments (operated by Zigmaa Tech) respects the privacy of photography studios, event
        organizers, and event guests using our platform at{" "}
        <strong>https://zigmaamoments.com</strong>.
      </p>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">1. Information We Collect</h2>
        <p>
          When studios register, we collect studio name, owner name, email address, phone number,
          and subscription plan details. For event guests, selfie photos submitted for AI face
          matching are used strictly to locate matching event photos during the session and are not
          sold or shared with third parties.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">2. Photo &amp; Cloud Storage</h2>
        <p>
          Event photos uploaded by studios are stored securely on encrypted cloud object storage
          (Cloudflare R2) and are accessible only via private event links or QR codes controlled by
          the studio owner.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">3. Payments &amp; Security</h2>
        <p>
          All subscription payments are processed securely through Razorpay. Zigmaa Moments does not
          store raw credit/debit card numbers, UPI PINs, or netbanking passwords on its servers.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">4. Contact</h2>
        <p>
          For privacy questions or data deletion requests, contact us at{" "}
          <a href="mailto:zigmaatech@gmail.com" className="font-medium text-[#e50914] hover:underline">
            zigmaatech@gmail.com
          </a>
          .
        </p>
      </section>
    </PolicyShell>
  );
}
