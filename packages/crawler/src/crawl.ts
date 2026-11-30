import {
  DEFAULT_USER_AGENT,
  CrawlReportSchema,
  PortalConfigSchema,
  type CrawlLogEntry,
  type CrawlReport,
  type CrawledPage,
  type PortalConfig,
  type RobotsPolicy,
  type SkipReason,
} from "./schemas";
import { crawlDelayMs, isPathAllowed, parseRobotsTxt } from "./robots";
import {
  extractLinks,
  hostAllowed,
  hostnameOf,
  normalizeUrl,
  pathAndQueryOf,
  sitemapLocs,
} from "./discovery";
import { extractCrawledPage } from "./extract";

export interface CrawlOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  previousPages?: CrawledPage[];
}

interface QueueItem {
  url: string;
  depth: number;
  source: "start" | "sitemap" | "link";
}

const SENSITIVE_PATH =
  /(?:^|\/)(?:login|sign-?in|log-?in|logout|captcha|otp|password|passcode|reset|forgot-password|auth|authorize|profile|account|dashboard|payments?|aadhaar|aadhar|pancard|pan|kyc|personal|cvv|card|pin|verify)(?:\/|$)/i;

function looksSensitivePath(url: string): boolean {
  try {
    return SENSITIVE_PATH.test(decodeURIComponent(new URL(url).pathname));
  } catch {
    return false;
  }
}

function timeoutSignal(): AbortSignal | undefined {
  try {
    if (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) {
      return AbortSignal.timeout(10_000);
    }
  } catch {
    // Older runtimes simply have no fetch timeout helper.
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function responseOk(response: Response): boolean {
  return response.ok ?? (response.status >= 200 && response.status < 300);
}

function retryAfterMs(response: Response, now: () => Date, fallback: number): number {
  const header = response.headers?.get?.("retry-after");
  if (!header) return fallback;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, date - now().getTime());
  return fallback;
}

/**
 * Deterministic polite crawl core: no clicks, no form filling, no credentials.
 * Network, clock and pacing are injectable so tests never touch the network.
 */
export async function crawlPortal(
  config: PortalConfig,
  options: CrawlOptions = {},
): Promise<CrawlReport> {
  const parsed = PortalConfigSchema.parse(config);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? (() => Promise.resolve());
  const previousPages = options.previousPages ?? [];

  const startedAt = now().toISOString();
  const logs: CrawlLogEntry[] = [];
  const skipped: SkipReason[] = [];
  const skippedKeys = new Set<string>();
  const pages: CrawledPage[] = [];
  let robots: RobotsPolicy = parseRobotsTxt("");
  let robotsFetched = false;

  const log = (
    level: CrawlLogEntry["level"],
    message: string,
    extra: Pick<CrawlLogEntry, "url" | "status"> = {},
  ): void => {
    logs.push({ at: now().toISOString(), level, message, ...extra });
  };
  const skipOnce = (url: string, reason: string): void => {
    const key = `${url}|${reason}`;
    if (skippedKeys.has(key)) return;
    skippedKeys.add(key);
    skipped.push({ url, reason });
    log("warn", `${reason}: ${url}`, { url });
  };
  const report = (status: "ok" | "refused", refusalReason?: string): CrawlReport =>
    CrawlReportSchema.parse({
      portal,
      status,
      refusalReason,
      startedAt,
      finishedAt: now().toISOString(),
      robots,
      robotsFetched,
      pages,
      skipped,
      log: logs,
    });

  const startInputs = [
    ...(parsed.startUrls ?? []),
    ...(parsed.startUrl ? [parsed.startUrl] : []),
  ];
  const startUrls = [
    ...new Set(
      startInputs
        .map((value) => normalizeUrl(value))
        .filter((value): value is string => Boolean(value)),
    ),
  ];

  const hostInputs = [
    ...(parsed.allowedHosts ?? []),
    ...(parsed.allowedHost ? [parsed.allowedHost] : []),
  ];
  const allowedHosts = hostInputs.length
    ? hostInputs
    : [
        ...new Set(
          startUrls
            .map((url) => hostnameOf(url))
            .filter((host): host is string => Boolean(host)),
        ),
      ];

  const portal =
    parsed.portal ?? hostnameOf(startUrls[0] ?? "") ?? "portal";
  const userAgent = parsed.userAgent ?? DEFAULT_USER_AGENT;
  const maxDepth = parsed.maxDepth ?? 3;
  const maxPages = parsed.maxPages ?? 20;
  let baseDelayMs = parsed.minDelayMs ?? 2000;

  if (startUrls.length === 0 || allowedHosts.length === 0) {
    log("error", "No usable start URL or allowlisted host; refusing to crawl.");
    return report("refused", "no-valid-start-url");
  }

  // Enforce the allowlist before even requesting robots.txt.
  const allowlistedStarts = startUrls.filter((url) =>
    hostAllowed(hostnameOf(url) ?? "", allowedHosts),
  );
  for (const url of startUrls) {
    if (!allowlistedStarts.includes(url)) skipOnce(url, "host-not-allowlisted");
  }
  if (allowlistedStarts.length === 0) {
    log("error", "No start URL is in the allowlist; refusing to crawl.");
    return report("refused", "no-allowlisted-start-url");
  }

  const requestedHosts = new Set<string>();
  const slowdownByHost = new Map<string, number>();

  const beforeRequest = async (url: string): Promise<void> => {
    const host = hostnameOf(url) ?? "unknown";
    const delay = slowdownByHost.get(host) ?? (requestedHosts.has(host) ? baseDelayMs : 0);
    if (delay > 0) {
      log("info", `Pacing ${host}: waiting ${delay}ms before request`, { url });
      await sleep(delay);
    }
    requestedHosts.add(host);
  };

  const requestInit = (): RequestInit => ({
    cache: "no-store",
    headers: {
      "user-agent": userAgent,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: timeoutSignal(),
  });

  const fetchPage = async (url: string, purpose: string): Promise<Response | undefined> => {
    await beforeRequest(url);
    try {
      return (await fetchImpl(url, requestInit())) as Response;
    } catch (error) {
      log("error", `${purpose} request failed: ${errorMessage(error)}`, { url });
      return undefined;
    }
  };

  const robotsUrl = new URL("/robots.txt", allowlistedStarts[0]).toString();
  let robotsResponse = await fetchPage(robotsUrl, "robots.txt");
  if (!robotsResponse) {
    return report(
      "refused",
      "robots.txt request failed (timeout or network error); refusing to crawl",
    );
  }
  robotsFetched = true;

  if (robotsResponse.status === 429) {
    const delay = retryAfterMs(robotsResponse, now, baseDelayMs * 2);
    slowdownByHost.set(hostnameOf(robotsUrl) ?? "unknown", Math.max(delay, baseDelayMs) * 2);
    log("warn", `robots.txt rate limited; waiting ${delay}ms before one retry`, {
      url: robotsUrl,
      status: 429,
    });
    await sleep(delay);
    robotsResponse = await fetchPage(robotsUrl, "robots.txt retry");
  }

  if (!robotsResponse) {
    return report("refused", "robots.txt unavailable after retry; refusing to crawl");
  }
  if (robotsResponse.status >= 500) {
    log("error", "robots.txt returned 5xx; refusing to crawl", {
      url: robotsUrl,
      status: robotsResponse.status,
    });
    return report("refused", "robots-5xx");
  }
  if (robotsResponse.status === 401 || robotsResponse.status === 403) {
    log("error", "robots.txt access denied; treating as full disallow", {
      url: robotsUrl,
      status: robotsResponse.status,
    });
    return report("refused", "robots-access-denied");
  }

  let robotsText = "";
  if (responseOk(robotsResponse)) {
    try {
      robotsText = await robotsResponse.text();
    } catch (error) {
      log("error", `robots.txt could not be read: ${errorMessage(error)}`, {
        url: robotsUrl,
      });
      return report("refused", "robots-unreadable");
    }
  } else {
    log("warn", `robots.txt returned ${robotsResponse.status}; using no rules`, {
      url: robotsUrl,
      status: robotsResponse.status,
    });
  }

  robots = parseRobotsTxt(robotsText, userAgent);
  baseDelayMs = Math.max(baseDelayMs, crawlDelayMs(robots) ?? 0);
  log(
    "info",
    `robots.txt parsed: matched group ${robots.matchedUserAgent}, ${robots.sitemaps.length} sitemap(s), delay ${baseDelayMs}ms`,
    { url: robotsUrl },
  );

  const allowedStarts: string[] = [];
  for (const url of allowlistedStarts) {
    const host = hostnameOf(url) ?? "";
    if (!hostAllowed(host, allowedHosts)) {
      skipOnce(url, "host-not-allowlisted");
      continue;
    }
    if (!isPathAllowed(robots, pathAndQueryOf(url))) {
      skipOnce(url, "robots-disallowed");
      continue;
    }
    if (looksSensitivePath(url)) {
      skipOnce(url, "login-or-personal-path");
      continue;
    }
    allowedStarts.push(url);
  }
  if (allowedStarts.length === 0) {
    log("error", "robots.txt or allowlist blocks every start URL; refusing to crawl.");
    return report("refused", "all-start-urls-blocked");
  }

  const queue: QueueItem[] = [];
  const queued = new Set<string>();
  const enqueue = (url: string, depth: number, source: QueueItem["source"]): void => {
    if (queued.has(url)) return;
    queued.add(url);
    queue.push({ url, depth, source });
  };

  const previousByUrl = new Map<string, string>();
  for (const page of previousPages) {
    const url = normalizeUrl(page.url);
    if (url) previousByUrl.set(url, page.signature);
  }

  const collectSitemap = async (sitemapUrl: string, depth: number): Promise<void> => {
    if (depth > 2) return;
    const host = hostnameOf(sitemapUrl) ?? "";
    if (!hostAllowed(host, allowedHosts)) {
      skipOnce(sitemapUrl, "sitemap-host-not-allowlisted");
      return;
    }
    const response = await fetchPage(sitemapUrl, "sitemap");
    if (!response || !responseOk(response)) {
      skipOnce(sitemapUrl, "sitemap-unavailable");
      return;
    }
    const xml = await response.text();
    const locs = sitemapLocs(xml);
    log("info", `Sitemap ${sitemapUrl} declared ${locs.length} location(s)`, {
      url: sitemapUrl,
    });

    for (const loc of locs) {
      const normalized = normalizeUrl(loc);
      if (!normalized) continue;
      const locHost = hostnameOf(normalized) ?? "";
      if (!hostAllowed(locHost, allowedHosts)) {
        skipOnce(normalized, "sitemap-host-not-allowlisted");
        continue;
      }
      if (!isPathAllowed(robots, pathAndQueryOf(normalized))) {
        skipOnce(normalized, "robots-disallowed");
        continue;
      }
      if (looksSensitivePath(normalized)) {
        skipOnce(normalized, "login-or-personal-path");
        continue;
      }
      if (/\.xml(?:\?|$)/i.test(pathAndQueryOf(normalized))) {
        await collectSitemap(normalized, depth + 1);
      } else {
        enqueue(normalized, 0, "sitemap");
      }
    }
  };

  for (const sitemap of robots.sitemaps) {
    const normalized = normalizeUrl(sitemap);
    if (!normalized) {
      skipOnce(sitemap, "invalid-sitemap-url");
      continue;
    }
    await collectSitemap(normalized, 0);
  }

  // Sitemap URLs are discovered first; homepage links are the shallow BFS fallback.
  for (const start of allowedStarts) enqueue(start, 0, "start");

  while (queue.length > 0 && pages.length < maxPages) {
    const item = queue.shift()!;
    const host = hostnameOf(item.url) ?? "";

    if (!hostAllowed(host, allowedHosts)) {
      skipOnce(item.url, "host-not-allowlisted");
      continue;
    }
    if (!isPathAllowed(robots, pathAndQueryOf(item.url))) {
      skipOnce(item.url, "robots-disallowed");
      continue;
    }
    if (looksSensitivePath(item.url)) {
      skipOnce(item.url, "login-or-personal-path");
      continue;
    }
    if (item.depth > maxDepth) {
      skipOnce(item.url, "max-depth-exceeded");
      continue;
    }

    const response = await fetchPage(item.url, "page");
    if (!response) continue;

    if (response.status === 429) {
      const delay = retryAfterMs(response, now, baseDelayMs * 2);
      slowdownByHost.set(host, Math.max(delay, baseDelayMs) * 2);
      skipOnce(item.url, `rate-limited-retry-after-${Math.round(delay)}ms`);
      log("warn", `429 from ${host}; sleeping ${delay}ms and slowing later requests`, {
        url: item.url,
        status: 429,
      });
      await sleep(delay);
      continue;
    }
    if (response.status === 401 || response.status === 403) {
      skipOnce(item.url, "authentication-required");
      continue;
    }
    if (response.status >= 500) {
      skipOnce(item.url, "server-error");
      continue;
    }
    if (!responseOk(response)) {
      skipOnce(item.url, `http-${response.status}`);
      continue;
    }

    const contentType = response.headers?.get?.("content-type") ?? "";
    if (contentType && !/html|text\/plain/i.test(contentType)) {
      skipOnce(item.url, "non-html-content");
      continue;
    }

    let html: string;
    try {
      html = await response.text();
    } catch (error) {
      skipOnce(item.url, `unreadable-body: ${errorMessage(error)}`);
      continue;
    }
    if (/\b(?:captcha|recaptcha|hcaptcha)\b/i.test(html)) {
      skipOnce(item.url, "captcha-or-login-wall");
      continue;
    }

    const page = extractCrawledPage({
      html,
      url: item.url,
      crawledAt: now().toISOString(),
      robotsRule: robots.matchedUserAgent,
      previousSignature: previousByUrl.get(item.url),
    });
    pages.push({ ...page, httpStatus: response.status });
    log("info", `Fetched ${item.url} (depth ${item.depth}, ${item.source}); rule ${robots.matchedUserAgent}`, {
      url: item.url,
      status: response.status,
    });

    if (item.depth >= maxDepth) continue;
    const pageHost = hostnameOf(item.url) ?? "";
    for (const link of extractLinks(html, item.url)) {
      const linkHost = hostnameOf(link) ?? "";
      if (linkHost !== pageHost || !hostAllowed(linkHost, allowedHosts)) {
        skipOnce(link, "external-host-not-followed");
        continue;
      }
      if (!isPathAllowed(robots, pathAndQueryOf(link))) {
        skipOnce(link, "robots-disallowed");
        continue;
      }
      if (looksSensitivePath(link)) {
        skipOnce(link, "login-or-personal-path");
        continue;
      }
      enqueue(link, item.depth + 1, "link");
    }
  }

  if (pages.length >= maxPages && queue.length > 0) {
    log("info", `Reached maxPages=${maxPages}; stopping crawl.`);
  }
  return report("ok");
}
