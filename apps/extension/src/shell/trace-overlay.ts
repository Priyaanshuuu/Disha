import {
  summarizeTurnTraces,
  type TurnTraceEvent,
} from "@disha/shared";

function ms(value: number | null): string {
  return value === null ? "n/a" : `${Math.round(value)} ms`;
}

export function formatTraceSummary(events: TurnTraceEvent[]): string {
  const summary = summarizeTurnTraces(events);
  return [
    `turns ${summary.runCount}`,
    `ack p50 ${ms(summary.ackP50Ms)}`,
    `answer p50 ${ms(summary.answerP50Ms)}`,
    `answer p95 ${ms(summary.answerP95Ms)}`,
    `bridge p95 ${ms(summary.bridgeP95Ms)}`,
    `barge-in ${summary.bargeInSuccessRate === null ? "n/a" : `${Math.round(summary.bargeInSuccessRate * 100)}%`}`,
    `first-try ${summary.firstTryRate === null ? "n/a" : `${Math.round(summary.firstTryRate * 100)}%`}`,
    `sensitive hits ${summary.sensitiveValueHits}`,
  ].join(" · ");
}
