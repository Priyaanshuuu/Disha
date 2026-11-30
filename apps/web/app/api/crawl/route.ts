import { z } from "zod";
import { crawlPortal } from "@disha/crawler";
import {
  loadPortalConfigs,
  saveCrawlReport,
  type CrawlReportLike,
} from "../../../lib/flow-card-store";

const CRAWL_TOKEN_ENV = "DISHA_CRAWL_TOKEN";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const CrawlRequestSchema = z.object({
  portal: z.string().min(1).max(80),
});

function errorResponse(message: string, status: number): Response {
  return Response.json(
    { error: message },
    { status, headers: NO_STORE_HEADERS },
  );
}

function isLocalRequest(request: Request): boolean {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return ["localhost", "127.0.0.1", "::1"].includes(host);
  } catch {
    return false;
  }
}

function authorized(request: Request): boolean {
  const configuredToken = process.env[CRAWL_TOKEN_ENV];
  if (configuredToken) {
    return request.headers.get("x-disha-crawl-token") === configuredToken;
  }
  return isLocalRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  if (!authorized(request)) {
    return errorResponse("Crawl trigger is not authorized", 403);
  }

  const rawBody: unknown = await request.json().catch(() => null);
  const parsedBody = CrawlRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse("Invalid crawl request", 400);
  }

  const configs = await loadPortalConfigs();
  const config = configs.find(
    (portal) => portal.portal === parsedBody.data.portal,
  );
  if (!config) {
    return errorResponse("Portal is not on the crawl allowlist", 404);
  }

  const report = await crawlPortal(config, { fetchImpl: globalThis.fetch });
  await saveCrawlReport(report as unknown as CrawlReportLike);

  return Response.json(
    {
      portal: report.portal,
      status: report.status,
      refusalReason: report.refusalReason ?? null,
      robotsFetched: report.robotsFetched,
      startedAt: report.startedAt,
      finishedAt: report.finishedAt,
      pages: report.pages.map((page) => ({
        url: page.url,
        signature: page.signature,
        diff: page.diff,
      })),
      skipped: report.skipped,
      log: report.log,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
