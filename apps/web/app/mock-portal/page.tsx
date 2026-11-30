import Link from "next/link";

export default function MockPortalPage() {
  return (
    <main
      style={{ maxWidth: 760, margin: "48px auto", fontFamily: "sans-serif" }}
      data-testid="mock-portal"
    >
      <h1>Application status</h1>
      <p>
        This is Disha’s local mock portal. It is the offline backup for flow-card
        walkthroughs and never sends form values anywhere.
      </p>

      <section aria-labelledby="status-section">
        <h2 id="status-section">Check your application</h2>
        <label>
          Aadhaar number
          <input name="aadhaarNumber" inputMode="numeric" autoComplete="off" />
        </label>
        <p data-testid="sensitive-field-note">
          Disha will not read, type or submit this value. Enter it yourself only
          if you choose to.
        </p>
        <button type="button" data-testid="check-status-button">
          Check status
        </button>
      </section>

      <section aria-labelledby="services-section">
        <h2 id="services-section">More services</h2>
        <Link prefetch={false} href="/mock-portal/details" data-testid="details-link">
          View details
        </Link>
        <p>This local page is not an approved third flow.</p>
      </section>

      <p>
        <Link prefetch={false} href="/">Back to demo console</Link>
      </p>
    </main>
  );
}
