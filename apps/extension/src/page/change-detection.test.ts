import { describe, expect, it } from "vitest";
import { buildSnapshotFromElements } from "./build-snapshot";
import { compareSnapshots } from "./change-detection";
import type { ElementView } from "./types";

const base = {
  url: "https://portal.example/status",
  title: "Status",
  text: "",
  ts: 1,
};

const element: ElementView = {
  key: "el-1",
  tag: "button",
  role: "button",
  name: "Check status",
  selector: '[data-disha-id="el-1"]',
  visible: true,
  bbox: [0, 0, 100, 40],
  interactive: true,
  sensitive: false,
  order: 1,
};

const snapshot = buildSnapshotFromElements([element], base);

describe("compareSnapshots", () => {
  it("reports the first snapshot as initial", () => {
    expect(compareSnapshots(null, snapshot)).toBe("initial");
  });

  it("ignores timestamps and bbox-only drift", () => {
    const next = buildSnapshotFromElements(
      [{ ...element, bbox: [10, 20, 100, 40] }],
      { ...base, ts: 2 },
    );

    expect(compareSnapshots(snapshot, next)).toBe("none");
  });

  it("reports a structural change by signature", () => {
    const next = buildSnapshotFromElements(
      [{ ...element, name: "View acknowledgement" }],
      { ...base, ts: 2 },
    );

    expect(compareSnapshots(snapshot, next)).toBe("signature");
  });

  it("reports navigation separately from DOM changes", () => {
    const next = buildSnapshotFromElements([element], {
      ...base,
      url: "https://portal.example/history",
      ts: 2,
    });

    expect(compareSnapshots(snapshot, next)).toBe("navigation");
  });
});
