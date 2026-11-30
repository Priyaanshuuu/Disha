import {
  loadApprovedFlowCards,
  loadCrawlManifest,
  loadFlowDrafts,
} from "../../../lib/flow-card-store";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(): Promise<Response> {
  const [approved, drafts, manifest] = await Promise.all([
    loadApprovedFlowCards(),
    loadFlowDrafts(),
    loadCrawlManifest(),
  ]);

  return Response.json(
    {
      approved,
      drafts,
      crawledPages: manifest.pages,
      generatedAt: manifest.generatedAt,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
