import { DriftFindingSchema, type DriftFinding } from "./schemas";

export interface DriftCardInput {
  sourceUrls: string[];
  steps: Array<{ expectedNextSignature?: string }>;
}

export interface DriftSnapshotInput {
  url: string;
  signature: string;
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return undefined;
  }
}

/**
 * Compares a live snapshot to the hints recorded on a flow card. Absence of
 * expected signatures is not drift; an empty card cannot be declared stale.
 */
export function assessCardDrift(
  card: DriftCardInput,
  snapshot: DriftSnapshotInput,
): DriftFinding[] {
  const findings: DriftFinding[] = [];
  const liveHost = hostOf(snapshot.url) ?? "";
  const sourceHosts = [
    ...new Set(card.sourceUrls.map(hostOf).filter((host): host is string => Boolean(host))),
  ];

  if (card.sourceUrls.length > 0 && !sourceHosts.includes(liveHost)) {
    findings.push(
      DriftFindingSchema.parse({
        code: "HOST_MISMATCH",
        message: `Live host ${liveHost || "unknown"} is not among the flow card source hosts.`,
        url: snapshot.url,
      }),
    );
  }

  const expected = card.steps
    .map((step) => step.expectedNextSignature)
    .filter((signature): signature is string => Boolean(signature));
  if (expected.length > 0 && !expected.includes(snapshot.signature)) {
    findings.push(
      DriftFindingSchema.parse({
        code: "SIGNATURE_MISMATCH",
        message: `Live signature ${snapshot.signature} differs from all ${expected.length} expected signature(s).`,
        url: snapshot.url,
      }),
    );
  }

  return findings;
}
