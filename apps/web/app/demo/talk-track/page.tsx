import Link from "next/link";
import {
  DEMO_BEATS,
  DEMO_PENDING_EVIDENCE,
  JUDGE_QA,
  statusLabel,
} from "../../../lib/demo-content";

const shell = {
  maxWidth: 1080,
  margin: "40px auto",
  padding: "0 20px 48px",
  fontFamily: "Arial, Helvetica, sans-serif",
  lineHeight: 1.55,
} as const;

const table = {
  borderCollapse: "collapse",
  width: "100%",
  margin: "12px 0 28px",
} as const;

const cell = {
  border: "1px solid #d4d4d8",
  padding: 8,
  verticalAlign: "top",
} as const;

export default function TalkTrackPage() {
  return (
    <main style={shell} data-testid="talk-track">
      <p style={{ letterSpacing: "0.08em", textTransform: "uppercase" }}>
        Disha · rehearsal sheet
      </p>
      <h1>Two-minute talk track and judge Q&A evidence</h1>
      <p>
        This is a local, read-only sheet. A status of {statusLabel("pending-live-evidence")}{" "}
        means say it is pending. Do not turn a fixture or code check into a live
        demo claim.
      </p>

      <section aria-labelledby="beats-heading">
        <h2 id="beats-heading">Beat sheet</h2>
        <table style={table}>
          <thead>
            <tr>
              <th style={cell}>Time</th>
              <th style={cell}>Beat</th>
              <th style={cell}>Show</th>
              <th style={cell}>Evidence</th>
              <th style={cell}>Status</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_BEATS.map((beat) => (
              <tr key={beat.time}>
                <td style={cell}>{beat.time}</td>
                <td style={cell}>{beat.beat}</td>
                <td style={cell}>{beat.show}</td>
                <td style={cell}>
                  <code>{beat.evidence}</code>
                </td>
                <td style={cell}>{statusLabel(beat.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="qa-heading">
        <h2 id="qa-heading">Judge Q&A checked against repo evidence</h2>
        <p>
          These answers match the current code and docs. The live Q&A rehearsal
          is still pending; read the status column before answering.
        </p>
        {JUDGE_QA.map((entry) => (
          <article key={entry.question} style={{ margin: "16px 0" }}>
            <h3>{entry.question}</h3>
            <p>{entry.answer}</p>
            <p>
              <strong>Evidence:</strong>{" "}
              {entry.evidence.map((item, index) => (
                <span key={item}>
                  {index > 0 ? " · " : ""}
                  <code>{item}</code>
                </span>
              ))}
            </p>
            <p>
              <strong>Status:</strong> {statusLabel(entry.status)}
            </p>
          </article>
        ))}
      </section>

      <section aria-labelledby="pending-heading">
        <h2 id="pending-heading">Evidence still required</h2>
        <ul data-testid="pending-evidence-list">
          {DEMO_PENDING_EVIDENCE.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <p>
        <Link prefetch={false} href="/">Back to demo console</Link> ·{" "}
        <Link prefetch={false} href="/mock-portal">Offline mock portal</Link>
      </p>
    </main>
  );
}
