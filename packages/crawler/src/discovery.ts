const TRACKING_PARAM =
  /^(utm_|fbclid$|gclid$|gclsrc$|msclkid$|mc_cid$|mc_eid$|ref$|ref_src$|source$|campaign$)/i;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(value: string): string {
  return value.replace(
    /&(amp|lt|gt|quot|apos|nbsp|#x[0-9a-f]+|#\d+);/gi,
    (entity, name: string) => {
      const lower = name.toLowerCase();
      if (lower in NAMED_ENTITIES) return NAMED_ENTITIES[lower]!;
      try {
        const code =
          lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
      } catch {
        return entity;
      }
    },
  );
}

/** Remove blocks that never contain user-visible page structure. */
export function stripNonContent(html: string): string {
  return html.replace(
    /<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    " ",
  );
}

/** Absolute, fragment-free, tracking-stripped URL; undefined if unusable. */
export function normalizeUrl(raw: string, base?: string): string | undefined {
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    url.hash = "";

    const kept = [...url.searchParams.entries()]
      .filter(([key]) => !TRACKING_PARAM.test(key))
      .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    url.search = "";
    for (const [key, value] of kept) url.searchParams.append(key, value);
    return url.toString();
  } catch {
    return undefined;
  }
}

export function hostnameOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return undefined;
  }
}

export function pathAndQueryOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || "/";
  } catch {
    return "/";
  }
}

function normalizedHostEntry(entry: string): string {
  return entry
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
}

/** Exact hosts plus optional `.example.gov.in` / `*.example.gov.in` suffixes. */
export function hostAllowed(host: string, allowedHosts: string[]): boolean {
  const hostname = host.toLowerCase().replace(/\.$/, "");
  return allowedHosts.some((entry) => {
    const allowed = normalizedHostEntry(entry);
    if (!allowed) return false;
    if (allowed.startsWith("*.")) {
      const suffix = allowed.slice(1); // ".example.gov.in"
      return hostname === suffix.slice(1) || hostname.endsWith(suffix);
    }
    if (allowed.startsWith(".")) return hostname.endsWith(allowed);
    return hostname === allowed;
  });
}

export function extractLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  const hrefPattern = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

  for (const match of stripNonContent(html).matchAll(hrefPattern)) {
    const raw = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!raw || raw.startsWith("#")) continue;
    if (/^(javascript|mailto|tel|data|blob):/i.test(raw)) continue;
    const absolute = normalizeUrl(raw, baseUrl);
    if (!absolute || seen.has(absolute)) continue;
    seen.add(absolute);
    links.push(absolute);
  }
  return links;
}

export function sitemapLocs(xml: string): string[] {
  const locs: string[] = [];
  const locPattern = /<loc\b[^>]*>([\s\S]*?)<\/loc\s*>/gi;

  for (const match of xml.matchAll(locPattern)) {
    const raw = decodeEntities(
      match[1]!.replace(/<!\[CDATA\[|\]\]>/g, "").trim(),
    ).trim();
    if (!raw) continue;
    const absolute = normalizeUrl(raw);
    const value = absolute ?? raw;
    if (!locs.includes(value)) locs.push(value);
  }
  return locs;
}
