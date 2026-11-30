import { appendFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  FlowCardSchema,
  type FlowCard,
  type Snapshot,
} from "@disha/shared";
import {
  FlowDraftSchema,
  PortalConfigSchema,
  type FlowDraft,
  type PortalConfig,
} from "@disha/crawler";

const DATA_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "data",
  "grounding",
);
const FLOW_CARDS_FILE = resolve(DATA_DIR, "flow-cards.json");
const FLOW_DRAFTS_FILE = resolve(DATA_DIR, "flow-drafts.json");
const CRAWL_MANIFEST_FILE = resolve(DATA_DIR, "crawl-manifest.json");
const PORTALS_FILE = resolve(DATA_DIR, "portals.json");
const CRAWL_LOG_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "logs",
  "crawl-log.ndjson",
);

export interface CrawledPageLike {
  url: string;
  crawledAt: string;
  httpStatus: number;
  robotsRule: string;
  signature: string;
  candidates: Array<{ id: string; role: string; name: string }>;
  headings: string[];
  forms: Array<{
    name: string;
    fieldCount: number;
    sensitiveFieldCount: number;
    submitLabel: string;
  }>;
  links: string[];
  diff: "new" | "changed" | "unchanged";
}

export interface CrawlManifest {
  version: number;
  generatedAt: string;
  pages: CrawledPageLike[];
}

export interface CrawlReportLike {
  portal: string;
  status: "ok" | "refused";
  refusalReason?: string;
  startedAt: string;
  finishedAt: string;
  robots: unknown;
  robotsFetched: boolean;
  pages: CrawledPageLike[];
  skipped: Array<{ url: string; reason: string }>;
  log: unknown[];
}

export interface FlowCardSelection {
  card: FlowCard | null;
  drift: string[];
  score: number;
}

interface CacheEntry<T> {
  mtimeMs: number;
  value: T;
}

let cardsCache: CacheEntry<FlowCard[]> | null = null;

async function readJsonWithStat<T>(file: string): Promise<CacheEntry<T>> {
  const info = await stat(file);
  const value = JSON.parse(await readFile(file, "utf8")) as T;
  return { mtimeMs: info.mtimeMs, value };
}

function fresh<T>(cache: CacheEntry<T> | null, entry: CacheEntry<T>): boolean {
  return cache !== null && cache.mtimeMs === entry.mtimeMs;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function urlHost(value: string): string {
  try {
    const parsed = new URL(value);
    return parsed.port
      ? `${parsed.hostname.toLowerCase()}:${parsed.port}`
      : parsed.hostname.toLowerCase();
  } catch {
    return "";
  }
}

function hostnameOf(hostWithPort: string): string {
  return hostWithPort.split(":")[0] ?? hostWithPort;
}

function sameOrSubdomain(liveHost: string, sourceHost: string): boolean {
  const live = hostnameOf(liveHost);
  const source = hostnameOf(sourceHost);
  return Boolean(
    source &&
      (live === source || live.endsWith(`.${source}`) || source.endsWith(`.${live}`)),
  );
}

function hostMatches(card: FlowCard, snapshot: Snapshot): boolean {
  const liveHost = urlHost(snapshot.url);
  return card.sourceUrls.some((sourceUrl) => {
    const sourceHost = urlHost(sourceUrl);
    return sameOrSubdomain(liveHost, sourceHost);
  });
}

function pathMatches(card: FlowCard, snapshot: Snapshot): boolean {
  let livePath = "";
  try {
    livePath = new URL(snapshot.url).pathname.toLowerCase();
  } catch {
    return false;
  }
  return card.sourceUrls.some((sourceUrl) => {
    try {
      const sourcePath = new URL(sourceUrl).pathname.toLowerCase();
      if (!sourcePath || sourcePath === "/") {
        return false;
      }
      return livePath.includes(sourcePath) || sourcePath.includes(livePath);
    } catch {
      return false;
    }
  });
}

/** Drift is advisory. The live snapshot still wins, and stale selector hints are removed. */
export function assessFlowCardDrift(
  card: FlowCard,
  snapshot: Snapshot,
): string[] {
  const findings: string[] = [];
  if (!hostMatches(card, snapshot)) {
    findings.push("source-host-mismatch");
  }
  const expectedSignatures = card.steps
    .map((step) => step.expectedNextSignature)
    .filter((value): value is string => Boolean(value));
  if (
    expectedSignatures.length > 0 &&
    !expectedSignatures.includes(snapshot.signature)
  ) {
    findings.push("signature-drift");
  }
  return findings;
}

function cardScore(
  card: FlowCard,
  input: { snapshot: Snapshot; hint?: string; language?: string },
): number {
  let score = 0;
  if (hostMatches(card, input.snapshot)) {
    score += 6;
  } else {
    return -1;
  }
  if (pathMatches(card, input.snapshot)) {
    score += 2;
  }

  const haystack = normalize(
    `${input.hint ?? ""} ${input.language ?? ""} ${input.snapshot.title}`,
  );
  for (const phrase of card.languageHints) {
    if (haystack.includes(normalize(phrase))) {
      score += 3;
      break;
    }
  }

  const goalWords = normalize(card.goal)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3);
  const hintText = normalize(
    `${input.hint ?? ""} ${input.snapshot.title} ${input.snapshot.candidates
      .map((candidate) => candidate.name)
      .join(" ")}`,
  );
  if (goalWords.some((word) => hintText.includes(word))) {
    score += 2;
  }
  return score;
}

export function selectApprovedFlowCard(
  cards: FlowCard[],
  input: { snapshot: Snapshot; hint?: string; language?: string },
): FlowCardSelection {
  const ranked = cards
    .map((card) => ({ card, score: cardScore(card, input) }))
    .filter((entry) => entry.score >= 6)
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best) {
    return { card: null, drift: [], score: -1 };
  }

  const drift = assessFlowCardDrift(best.card, input.snapshot);
  const card: FlowCard =
    drift.length > 0
      ? {
          ...best.card,
          steps: best.card.steps.map((step) => ({
            ...step,
            selectorHints: [],
            expectedNextSignature: undefined,
          })),
        }
      : best.card;

  return { card, drift, score: best.score };
}

export async function loadApprovedFlowCards(): Promise<FlowCard[]> {
  const entry = await readJsonWithStat<unknown>(FLOW_CARDS_FILE);
  if (fresh(cardsCache, entry)) {
    return cardsCache!.value;
  }
  const cards = z.array(FlowCardSchema).parse(entry.value);
  cardsCache = { mtimeMs: entry.mtimeMs, value: cards };
  return cards;
}

export async function loadFlowDrafts(): Promise<FlowDraft[]> {
  const entry = await readJsonWithStat<unknown>(FLOW_DRAFTS_FILE);
  return z.array(FlowDraftSchema).parse(entry.value);
}

export async function loadCrawlManifest(): Promise<CrawlManifest> {
  const entry = await readJsonWithStat<CrawlManifest>(CRAWL_MANIFEST_FILE);
  return entry.value;
}

export async function loadPortalConfigs(): Promise<PortalConfig[]> {
  const entry = await readJsonWithStat<unknown>(PORTALS_FILE);
  return z.array(PortalConfigSchema).parse(entry.value);
}

export async function saveCrawlReport(report: CrawlReportLike): Promise<void> {
  const manifest = await loadCrawlManifest();
  const byUrl = new Map(manifest.pages.map((page) => [page.url, page]));
  for (const page of report.pages) {
    byUrl.set(page.url, page);
  }
  const nextManifest: CrawlManifest = {
    version: 1,
    generatedAt: report.finishedAt,
    pages: [...byUrl.values()],
  };
  await writeFile(
    CRAWL_MANIFEST_FILE,
    `${JSON.stringify(nextManifest, null, 2)}\n`,
    "utf8",
  );

  await mkdir(dirname(CRAWL_LOG_FILE), { recursive: true });
  const lines = [
    {
      ts: report.finishedAt,
      event: "crawl.report",
      portal: report.portal,
      status: report.status,
      refusalReason: report.refusalReason ?? null,
      robotsFetched: report.robotsFetched,
      pageCount: report.pages.length,
      skippedCount: report.skipped.length,
    },
    ...report.log,
  ].map((entry) => JSON.stringify(entry));
  await appendFile(CRAWL_LOG_FILE, `${lines.join("\n")}\n`, "utf8");
}
