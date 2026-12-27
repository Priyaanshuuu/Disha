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

export default function MockPortalPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg,#f6fbff 0%,#eef4fb 100%)",
        padding: "40px 20px",
        fontFamily: "system-ui, sans-serif",
        color: "#0f172a",
      }}
      data-testid="mock-portal"
    >
      <div style={{ maxWidth: 860, margin: "0 auto", display: "grid", gap: 20 }}>
        <div>
          <p style={{ margin: 0, color: "#0f766e", fontWeight: 700, fontSize: 13 }}>DISHA LOCAL MOCK PORTAL</p>
          <h1 style={{ margin: "8px 0 8px", fontSize: 36, lineHeight: 1.1 }}>Application status</h1>
          <p style={{ margin: 0, color: "#475569", maxWidth: 700 }}>
            Offline demo page for testing Disha. It never sends form values anywhere.
            Use the badges to see which controls are safe/reliable for Disha auto-actions.
          </p>
        </div>

        <section style={card} aria-labelledby="status-section">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <h2 id="status-section" style={{ margin: 0, fontSize: 22 }}>Check your application</h2>
            <span style={badge("good")}>Reliable section</span>
          </div>

          <div style={{ marginTop: 18, display: "grid", gap: 10 }}>
            <label style={{ display: "grid", gap: 6, fontWeight: 600 }}>
              Aadhaar number
              <input
                name="aadhaarNumber"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Enter Aadhaar number (demo)"
                style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 15 }}
              />
            </label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={badge("warn")}>Not reliable for Disha action</span>
              <span style={{ color: "#64748b", fontSize: 13 }}>Sensitive field â€” you must fill it yourself. Disha will not read/type/submit it.</span>
            </div>
            <p data-testid="sensitive-field-note" style={{ margin: 0, color: "#64748b", fontSize: 14 }}>
              Disha will not read, type or submit this value. Enter it yourself only if you choose to.
            </p>
          </div>

          <div style={{ marginTop: 18, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              data-testid="check-status-button"
              style={{ padding: "12px 18px", borderRadius: 10, border: "none", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" }}
            >
              Check status
            </button>
            <span style={badge("good")}>Reliable for Disha click</span>
            <span style={{ color: "#64748b", fontSize: 13 }}>Safe non-sensitive button.</span>
          </div>
        </section>

        <section style={card} aria-labelledby="services-section">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <h2 id="services-section" style={{ margin: 0, fontSize: 22 }}>More services</h2>
            <span style={badge("good")}>Reliable navigation</span>
          </div>
          <div style={{ marginTop: 14, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <Link
              prefetch={false}
              href="/mock-portal/details"
              data-testid="details-link"
              style={{ color: "#0f766e", fontWeight: 700 }}
            >
              View details
            </Link>
            <span style={badge("good")}>Reliable for Disha click</span>
          </div>
          <p style={{ margin: "10px 0 0", color: "#64748b", fontSize: 14 }}>This local page is not an approved third flow.</p>
        </section>

        <section style={{ ...card, background: "#f8fafc" }} aria-labelledby="demo-controls">
          <h2 id="demo-controls" style={{ margin: 0, fontSize: 18 }}>Demo controls</h2>
          <div style={{ marginTop: 12, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <Link prefetch={false} href="/" style={{ color: "#334155", fontWeight: 700 }}>
              Back to demo console
            </Link>
            <span style={badge("warn")}>Navigation away from mock portal</span>
            <span style={{ color: "#64748b", fontSize: 13 }}>Works, but leaves this test page.</span>
          </div>
        </section>
      </div>
    </main>
  );
}

