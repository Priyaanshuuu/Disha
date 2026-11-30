import type { Snapshot } from "@disha/shared";
import {
  loadApprovedFlowCards,
  selectApprovedFlowCard,
} from "./flow-card-store";

/**
 * Call-time grounding is a hint only. It is injected into the hosted Bolna
 * agent as a `user_data` variable so the agent already knows which labels are
 * plausible on the current portal before it speaks. It never replaces the
 * live DOM snapshot: `page_plan` still has to confirm a real targetId.
 */

export interface CallTimeGroundingStep {
  intent: string;
  labels: string[];
  sensitive: boolean;
}

export interface CallTimeGrounding {
  available: boolean;
  cardId?: string;
  portal?: string;
  goal?: string;
  crawledAt?: string;
  sourceHosts?: string[];
  labels?: string[];
  hints?: string[];
  steps?: CallTimeGroundingStep[];
}

export interface CallTimeGroundingResult {
  grounding: CallTimeGrounding;
  cardId: string | null;
  portal: string | null;
  stepCount: number;
}

const MAX_LABELS = 12;
const MAX_HINTS = 10;
const MAX_STEPS = 6;
const MAX_HOSTS = 6;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function unique(
  values: Array<string | undefined> | undefined,
  max: number,
): string[] {
  return [
    ...new Set(
      (values ?? [])
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ].slice(0, max);
}

/**
 * Select an approved crawl card from the page context supplied at call start.
 * There is no live snapshot here, so drift cannot be assessed; the returned
 * card is only used for label hints and is always re-checked by page_plan.
 */
export async function buildCallTimeGrounding(input: {
  pageUrl?: string;
  pageTitle?: string;
  language?: string;
}): Promise<CallTimeGroundingResult> {
  const empty: CallTimeGroundingResult = {
    grounding: { available: false },
    cardId: null,
    portal: null,
    stepCount: 0,
  };
  if (!input.pageUrl) {
    return empty;
  }

  const cards = await loadApprovedFlowCards();
  const snapshot: Snapshot = {
    url: input.pageUrl,
    title: input.pageTitle ?? "",
    // Synthetic: this selection is a portal hint, not a live DOM assertion.
    ts: 0,
    signature: "call-time-portal-hint",
    candidates: [],
    text: "",
    truncated: false,
  };
  const selection = selectApprovedFlowCard(cards, {
    snapshot,
    hint: input.pageTitle,
    language: input.language,
  });
  const card = selection.card;
  if (!card) {
    return empty;
  }

  const grounding: CallTimeGrounding = {
    available: true,
    cardId: card.id,
    portal: card.portal,
    goal: card.goal,
    crawledAt: card.crawledAt,
    sourceHosts: unique(card.sourceUrls.map(hostOf), MAX_HOSTS),
    labels: unique(
      card.steps.flatMap((step) => step.match.nameIncludes),
      MAX_LABELS,
    ),
    hints: card.languageHints.slice(0, MAX_HINTS),
    steps: card.steps.slice(0, MAX_STEPS).map((step) => ({
      intent: step.intent,
      labels: unique(step.match.nameIncludes, 5),
      sensitive: step.sensitive,
    })),
  };

  return {
    grounding,
    cardId: card.id,
    portal: card.portal,
    stepCount: card.steps.length,
  };
}
