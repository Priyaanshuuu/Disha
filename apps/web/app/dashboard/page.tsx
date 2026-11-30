import {
  loadApprovedFlowCards,
  loadCrawlManifest,
  loadFlowDrafts,
  loadPortalConfigs,
} from "../../lib/flow-card-store";

// This review-only dashboard reads local grounding files at request time.
export const instant = false;

function Json({ value }: { value: unknown }) {
  return <pre>{JSON.stringify(value, null, 2)}</pre>;
}

export default async function DashboardPage() {
  const [cards, drafts, manifest, portals] = await Promise.all([
    loadApprovedFlowCards(),
    loadFlowDrafts(),
    loadCrawlManifest(),
    loadPortalConfigs(),
  ]);

  return (
    <main style={{ maxWidth: 1100, margin: "32px auto", fontFamily: "sans-serif" }}>
      <h1>Disha grounding dashboard</h1>
      <p>
        Approved flow cards are hints only. Every answer is confirmed against a
        fresh live snapshot. Stale cards lose their selector hints and drift is
        recorded in <code>logs/agent-events.ndjson</code>.
      </p>

      <h2>Demo portals</h2>
      <Json value={portals} />

      <h2>Approved flow cards ({cards.length})</h2>
      <ul>
        {cards.map((card) => (
          <li key={card.id}>
            <strong>{card.id}</strong> — {card.portal}: {card.goal} (
            {card.steps.length} steps)
          </li>
        ))}
      </ul>

      <h2>Crawled pages ({manifest.pages.length})</h2>
      <table border={1} cellPadding={6} cellSpacing={0}>
        <thead>
          <tr>
            <th>URL</th>
            <th>Signature</th>
            <th>Diff</th>
            <th>Candidates</th>
          </tr>
        </thead>
        <tbody>
          {manifest.pages.map((page) => (
            <tr key={page.url}>
              <td>{page.url}</td>
              <td>{page.signature}</td>
              <td>{page.diff}</td>
              <td>{page.candidates.length}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Drafts awaiting human approval ({drafts.length})</h2>
      <Json value={drafts} />
    </main>
  );
}
