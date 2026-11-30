export default function MockPortalPage() {
  return (
    <main style={{ maxWidth: 760, margin: "48px auto", fontFamily: "sans-serif" }}>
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
        <p>
          Disha will not read, type or submit this value. Enter it yourself only
          if you choose to.
        </p>
        <button type="button">Check status</button>
      </section>

      <section aria-labelledby="services-section">
        <h2 id="services-section">More services</h2>
        <a href="/mock-portal/details">View details</a>
      </section>
    </main>
  );
}
