import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy · Zigmaa Moments",
};

export default function RefundPage() {
  return (
    <PolicyShell title="Refund & Cancellation Policy">
      <p>
        Thank you for choosing <strong>Zigmaa Moments</strong> by Zigmaa Tech. Please review our
        refund and cancellation policy for studio subscriptions and event plans.
      </p>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">1. Free Trial</h2>
        <p>
          New studio accounts receive a Free Trial to evaluate AI face matching, guest QR links, and
          camera upload workflows before purchasing a paid plan.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">2. Cancellations</h2>
        <p>
          You may choose not to renew your monthly, yearly, or pay-per-event plan at any time. Once
          a subscription expires, no automatic recurring charges are made unless explicitly
          authorized.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">3. Refunds</h2>
        <p>
          If a payment was debited due to a duplicate transaction or technical activation failure,
          please contact us within <strong>7 days</strong> of the transaction with your payment ID
          and registered studio email. Approved refunds are processed back to the original payment
          method within <strong>5–7 business days</strong>.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">4. Support Contact</h2>
        <p>
          Email:{" "}
          <a href="mailto:zigmaatech@gmail.com" className="font-medium text-[#e50914] hover:underline">
            zigmaatech@gmail.com
          </a>{" "}
          · Phone: <strong>+91 93616 30080</strong>
        </p>
      </section>
    </PolicyShell>
  );
}
