import Link from "next/link";
import {
  DEMO_FLOWS,
  DEMO_PENDING_EVIDENCE,
  statusLabel,
} from "../lib/demo-content";

const shell = {
  maxWidth: 980,
  margin: "40px auto",
  padding: "0 20px 48px",
  fontFamily: "Arial, Helvetica, sans-serif",
  lineHeight: 1.55,
} as const;

const card = {
  border: "1px solid #d4d4d8",
  borderRadius: 10,
  padding: 16,
  margin: "12px 0",
  background: "#fafafa",
} as const;

const badge = {
  display: "inline-block",
  fontSize: 12,
  padding: "2px 8px",
  borderRadius: 999,
  border: "1px solid #a1a1aa",
  marginLeft: 8,
} as const;

export default function Home() {
  return (
    <main style={shell} data-testid="demo-console">
      <p style={{ letterSpacing: "0.08em", textTransform: "uppercase" }}>
        Disha · local demo console
      </p>
      <h1>Voice-first guidance for government portals</h1>
      <p>
        Disha reads the page you are on, highlights the next safe step and tells
        you what to do in your language. It never clicks, types, submits, pays
        or fills sensitive fields for you.
      </p>

      <section aria-labelledby="keys-heading" data-testid="key-notice">
        <h2 id="keys-heading">Runs without secret keys</h2>
        <p>
          The main screen starts with no API keys. Live voice and strong
          reasoning are optional; if their keys are absent, those features show
          a &ldquo;key not set&rdquo; message and the offline demo still works.
        </p>
      </section>

      <section aria-labelledby="flows-heading">
        <h2 id="flows-heading">Two approved flows</h2>
        <p>
          Only these two cards are approved. The live snapshot is always the
          source of truth; flow cards are hints.
        </p>
        {DEMO_FLOWS.map((flow) => (
          <article key={flow.id} style={card} data-testid={`flow-${flow.id}`}>
            <h3>
              {flow.title}
              <span style={badge}>
                {flow.mode === "local-offline-backup" ? "Offline backup" : "Live portal"}
              </span>
            </h3>
            <p>{flow.goal}</p>
            <ol>
              {flow.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p>
              <strong>Card:</strong> <code>{flow.cardId}</code>
            </p>
            <p>{flow.fallbackNote}</p>
            {flow.mode === "local-offline-backup" ? (
              <Link
                prefetch={false}
                href="/mock-portal"
                data-testid="offline-fallback-link"
              >
                Open offline mock portal
              </Link>
            ) : (
              <span>Open the UIDAI public site in Chrome, then start the Disha panel.</span>
            )}
          </article>
        ))}
      </section>

      <section aria-labelledby="talk-heading">
        <h2 id="talk-heading">Rehearsed talk track</h2>
        <p>
          The two-minute beat sheet and the judge Q&A evidence matrix are on one
          local page. Read only the claims whose status is evidenced; say
          &ldquo;pending&rdquo; for anything else.
        </p>
        <Link prefetch={false} href="/demo/talk-track" data-testid="talk-track-link">
          Open talk track and judge Q&A evidence
        </Link>
      </section>

      <section aria-labelledby="pending-heading">
        <h2 id="pending-heading">Evidence still required</h2>
        <ul data-testid="pending-evidence-list">
          {DEMO_PENDING_EVIDENCE.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>
          Current statuses: {statusLabel("code-evidenced")}, {statusLabel("fixture-evidenced")},{" "}
          {statusLabel("documentation-evidenced")}, {statusLabel("judgement")} and{" "}
          {statusLabel("pending-live-evidence")}.
        </p>
      </section>

      <nav aria-label="Demo utilities">
        <p>
          <Link prefetch={false} href="/dashboard">Grounding dashboard</Link> ·{" "}
          <a href="/api/flows">Approved flow JSON</a>
        </p>
      </nav>
    </main>
  );
}
