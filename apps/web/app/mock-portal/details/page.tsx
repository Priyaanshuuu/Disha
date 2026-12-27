import Link from "next/link";
import type { CSSProperties } from "react";

const card: CSSProperties = {
  background: "#fff",
  border: "1px solid #dbe4ee",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 8px 24px rgba(15,23,42,0.05)",
};

const badge = (tone: "good" | "warn"): CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "4px 10px",
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 700,
  background: tone === "good" ? "#ecfdf5" : "#fff7ed",
  color: tone === "good" ? "#166534" : "#9a3412",
  border: `1px solid ${tone === "good" ? "#bbf7d0" : "#fed7aa"}`,
});

export default function MockPortalDetailsPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg,#f6fbff 0%,#eef4fb 100%)",
        padding: "40px 20px",
        fontFamily: "system-ui, sans-serif",
        color: "#0f172a",
      }}
      data-testid="mock-portal-details"
    >
      <div style={{ maxWidth: 860, margin: "0 auto", display: "grid", gap: 20 }}>
        <div>
          <p style={{ margin: 0, color: "#0f766e", fontWeight: 700, fontSize: 13 }}>DISHA LOCAL MOCK PORTAL</p>
          <h1 style={{ margin: "8px 0 8px", fontSize: 36, lineHeight: 1.1 }}>Application details</h1>
          <p style={{ margin: 0, color: "#475569", maxWidth: 700 }}>
            Static follow-on page for testing page changes and next-step guidance. This local page is not an approved third flow and contains no form or personal data.
          </p>
        </div>

        <section style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: 22 }}>Details</h2>
            <span style={badge("good")}>Reliable page</span>
          </div>
          <dl style={{ marginTop: 16, display: "grid", gridTemplateColumns: "160px 1fr", gap: "10px 16px" }}>
            <dt style={{ fontWeight: 700, color: "#334155" }}>Application</dt>
            <dd style={{ margin: 0 }}>Local demo only</dd>
            <dt style={{ fontWeight: 700, color: "#334155" }}>Status</dt>
            <dd style={{ margin: 0 }}>Available on the demo machine</dd>
            <dt style={{ fontWeight: 700, color: "#334155" }}>Next step</dt>
            <dd style={{ margin: 0 }}>Use Disha to go back or continue.</dd>
          </dl>
        </section>

        <section style={{ ...card, background: "#f8fafc" }} aria-labelledby="nav-controls">
          <h2 id="nav-controls" style={{ margin: 0, fontSize: 18 }}>Navigation</h2>
          <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <Link prefetch={false} href="/mock-portal" style={{ color: "#0f766e", fontWeight: 700 }}>
                Back to application status
              </Link>
              <span style={badge("good")}>Reliable for Disha click</span>
              <span style={{ color: "#64748b", fontSize: 13 }}>Returns to the main mock portal page.</span>
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <Link prefetch={false} href="/" style={{ color: "#334155", fontWeight: 700 }}>
                Back to demo console
              </Link>
              <span style={badge("warn")}>Navigation away from mock portal</span>
              <span style={{ color: "#64748b", fontSize: 13 }}>Works, but leaves the mock flow.</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

