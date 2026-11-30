import { MAX_SNAPSHOT_BYTES, SnapshotSchema } from "@disha/shared";
import { describe, expect, it } from "vitest";
import {
  buildSnapshotFromElements,
  computeSnapshotSignature,
} from "./build-snapshot";
import { SENSITIVE_FIELD_NAME } from "./redaction";
import type { ElementView, SnapshotSource } from "./types";

const source: SnapshotSource = {
  url: "https://portal.example/status",
  title: "Application status",
  text: "Applicant status\nAadhaar: 1234 5678 9012\nOTP 826431",
  hint: "status",
  viewport: { width: 1000, height: 800 },
  ts: 1_700_000_000_000,
};

function view(overrides: Partial<ElementView> = {}): ElementView {
  return {
    key: "el-1",
    tag: "button",
    role: "button",
    name: "Check status",
    selector: '[data-disha-id="el-1"]',
    visible: true,
    bbox: [20, 30, 120, 40],
    interactive: true,
    sensitive: false,
    order: 1,
    ...overrides,
  };
}

describe("buildSnapshotFromElements", () => {
  it("builds a schema-valid snapshot and keeps secrets out of every field", () => {
    const snapshot = buildSnapshotFromElements(
      [
        view(),
        view({
          key: "el-2",
          role: "textbox",
          name: "Aadhaar number 1234 5678 9012",
          selector: '[data-disha-id="el-2"]',
          sensitive: true,
          interactive: true,
          order: 2,
        }),
        view({
          key: "el-3",
          role: "link",
          name: "Download PAN ABCDE1234F",
          selector: '[data-disha-id="el-3"]',
          order: 3,
        }),
      ],
      source,
    );

    expect(SnapshotSchema.parse(snapshot)).toEqual(snapshot);
    const sensitiveCandidate = snapshot.candidates.find(
      (candidate) => candidate.id === "el-2",
    );
    expect(sensitiveCandidate?.name).toBe(SENSITIVE_FIELD_NAME);
    expect(sensitiveCandidate?.sensitive).toBe(true);
    expect(snapshot.candidates.every((candidate) =>
      candidate.selector.startsWith('[data-disha-id="el-'),
    )).toBe(true);

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain("1234 5678 9012");
    expect(serialized).not.toContain("ABCDE1234F");
    expect(serialized).not.toContain("826431");
  });

  it("preserves full CSS selectors as candidate ids", () => {
    const selector = "main > div > form > button:nth-of-type(3)";
    const snapshot = buildSnapshotFromElements(
      [view({ key: selector, selector })],
      source,
    );

    expect(snapshot.candidates[0]?.id).toBe(selector);
    expect(snapshot.candidates[0]?.selector).toBe(selector);
  });

  it("ranks hint and viewport matches ahead of hidden-in-plain-sight controls", () => {
    const elements = [
      view({
        key: "el-1",
        name: "Footer language",
        bbox: [10, 2000, 100, 30],
        order: 1,
      }),
      view({
        key: "el-2",
        name: "Check application status",
        bbox: [300, 300, 140, 40],
        order: 2,
      }),
    ];

    const snapshot = buildSnapshotFromElements(elements, source);
    expect(snapshot.candidates[0]?.name).toBe("Check application status");
  });

  it("caps candidates and stays under the 15 KiB bridge budget", () => {
    const elements = Array.from({ length: 60 }, (_, index) =>
      view({
        key: `el-${index + 1}`,
        name: `स्थिति ${"अ".repeat(120)}`,
        selector: `[data-disha-id="el-${index + 1}"]`,
        order: index + 1,
      }),
    );
    const snapshot = buildSnapshotFromElements(elements, {
      ...source,
      text: "जानकारी ".repeat(400),
    });

    expect(snapshot.candidates.length).toBeLessThanOrEqual(50);
    expect(snapshot.truncated).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(snapshot)).length).toBeLessThanOrEqual(
      MAX_SNAPSHOT_BYTES,
    );
  });

  it("uses a stable signature that ignores timestamp and bbox drift", () => {
    const elements = [view(), view({ key: "el-2", role: "heading", order: 2 })];
    const changedBbox = elements.map((element, index) => ({
      ...element,
      bbox: [index * 10, 500, 100, 40] as [number, number, number, number],
    }));

    expect(computeSnapshotSignature(elements, source.url)).toBe(
      computeSnapshotSignature(changedBbox, source.url),
    );

    const renamed = elements.map((element, index) =>
      index === 0 ? { ...element, name: "Different control" } : element,
    );
    expect(computeSnapshotSignature(elements, source.url)).not.toBe(
      computeSnapshotSignature(renamed, source.url),
    );
  });
});
