import Link from "next/link";

export default function MockPortalDetailsPage() {
  return (
    <main
      style={{ maxWidth: 760, margin: "48px auto", fontFamily: "sans-serif" }}
      data-testid="mock-portal-details"
    >
      <h1>Application details</h1>
      <p>
        This static follow-on page makes the local backup feel like a real page
        change. It is not an approved third flow and contains no form or
        personal data.
      </p>
      <dl>
        <dt>Application</dt>
        <dd>Local demo only</dd>
        <dt>Status</dt>
        <dd>Available on the demo machine</dd>
      </dl>
      <p>
        <Link prefetch={false} href="/mock-portal">Back to application status</Link> ·{" "}
        <Link prefetch={false} href="/">Demo console</Link>
      </p>
    </main>
  );
}
