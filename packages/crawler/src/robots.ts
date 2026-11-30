import {
  DEFAULT_USER_AGENT,
  RobotsPolicySchema,
  type RobotsGroup,
  type RobotsPolicy,
} from "./schemas";

function agentSpecificity(agent: string, userAgent: string): number {
  const a = agent.trim().toLowerCase();
  const ua = userAgent.trim().toLowerCase();

  if (a === "*") return 0;
  if (a === ua) return 3;

  const splitter = /[\s/+;(),]+/;
  const uaTokens = ua.split(splitter).filter(Boolean);
  const aTokens = a.split(splitter).filter(Boolean);
  if (
    aTokens.length > 0 &&
    aTokens.every((token) => uaTokens.includes(token))
  ) {
    return 2;
  }
  if (a.length > 2 && ua.includes(a)) return 1;
  return -1;
}

function bestAgentFor(group: RobotsGroup, userAgent: string): string {
  let best = "*";
  let bestScore = -1;
  for (const agent of group.userAgents) {
    const score = agentSpecificity(agent, userAgent);
    if (score > bestScore) {
      best = agent;
      bestScore = score;
    }
  }
  return best;
}

/**
 * RFC 9309-style robots.txt parsing. Only declarations are read; HTTP status
 * handling (including 5xx and timeouts) belongs to crawlPortal.
 */
export function parseRobotsTxt(
  text: string,
  userAgent: string = DEFAULT_USER_AGENT,
): RobotsPolicy {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let pendingAgents: string[] = [];
  let rulesSeen = false;

  const ensureGroup = (): RobotsGroup => {
    if (!current) {
      const agents = pendingAgents.length
        ? [...new Set(pendingAgents)]
        : ["*"];
      pendingAgents = [];
      current = {
        userAgents: agents,
        allow: [],
        disallow: [],
      };
      groups.push(current);
    }
    return current;
  };

  for (const rawLine of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      // A blank line closes the current group.
      current = null;
      rulesSeen = false;
      continue;
    }

    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === "user-agent") {
      if (rulesSeen) {
        // A new agent list after rules starts a new group.
        current = null;
        rulesSeen = false;
      }
      if (value) pendingAgents.push(value);
      continue;
    }

    if (key === "allow" || key === "disallow") {
      ensureGroup()[key].push(value);
      rulesSeen = true;
      continue;
    }

    if (key === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) {
        ensureGroup().crawlDelaySeconds = seconds;
      }
      rulesSeen = true;
      continue;
    }

    if (key === "sitemap" && value) {
      sitemaps.push(value);
    }
  }

  if (groups.length === 0) {
    groups.push({ userAgents: ["*"], allow: [], disallow: [] });
  }

  let matchedAgent = bestAgentFor(groups[0]!, userAgent);
  let bestScore = agentSpecificity(matchedAgent, userAgent);

  for (const group of groups) {
    for (const agent of group.userAgents) {
      const score = agentSpecificity(agent, userAgent);
      if (score > bestScore) {
        bestScore = score;
        matchedAgent = agent;
      }
    }
  }

  return RobotsPolicySchema.parse({
    groups,
    sitemaps: [...new Set(sitemaps)],
    matchedUserAgent: matchedAgent,
  });
}

function pathAndQuery(value: string): string {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      return `${url.pathname}${url.search}` || "/";
    } catch {
      // Fall through to the simple path handling below.
    }
  }
  const withoutFragment = (trimmed.startsWith("/") ? trimmed : `/${trimmed}`)
    .split("#")[0]
    ?.trim();
  return withoutFragment || "/";
}

/** Number of matched path octets, or null when the rule does not match. */
function ruleMatchLength(path: string, rawRule: string): number | null {
  // An empty Disallow is RFC-speak for "nothing is disallowed".
  if (rawRule === "") return Number.POSITIVE_INFINITY;

  const rule = rawRule.startsWith("/") ? rawRule : `/${rawRule}`;
  if (rule.endsWith("$")) {
    const literal = rule.slice(0, -1);
    return path === literal ? literal.replace(/\*/g, "").length : null;
  }
  if (rule.includes("*")) {
    const escaped = rule
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*");
    if (!new RegExp(`^${escaped}`).test(path)) return null;
    return rule.replace(/\*/g, "").length;
  }
  return path.startsWith(rule) ? rule.length : null;
}

function policyGroup(policy: RobotsPolicy): RobotsGroup | undefined {
  return (
    policy.groups.find((group) =>
      group.userAgents.includes(policy.matchedUserAgent),
    ) ??
    policy.groups.find((group) => group.userAgents.includes("*")) ??
    policy.groups[0]
  );
}

/** Longest-path robots matching; an equal-length Allow wins over Disallow. */
export function isPathAllowed(
  policy: RobotsPolicy,
  pathAndQueryValue: string,
): boolean {
  const group = policyGroup(policy);
  if (!group) return true;

  const path = pathAndQuery(pathAndQueryValue);
  const winner: {
    value: { length: number; type: "allow" | "disallow" } | null;
  } = { value: null };

  const consider = (rules: string[], type: "allow" | "disallow"): void => {
    for (const rule of rules) {
      // RFC 9309: an empty Disallow never disallows anything.
      if (rule === "" && type === "disallow") continue;
      const length = ruleMatchLength(path, rule);
      if (length === null) continue;
      const best = winner.value;
      if (
        !best ||
        length > best.length ||
        (length === best.length && type === "allow" && best.type === "disallow")
      ) {
        winner.value = { length, type };
      }
    }
  };

  consider(group.disallow, "disallow");
  consider(group.allow, "allow");

  return winner.value === null || winner.value.type === "allow";
}

/** Crawl-delay for the matched group, in milliseconds. */
export function crawlDelayMs(policy: RobotsPolicy): number | undefined {
  const seconds = policyGroup(policy)?.crawlDelaySeconds;
  return seconds === undefined ? undefined : Math.max(0, seconds * 1000);
}
