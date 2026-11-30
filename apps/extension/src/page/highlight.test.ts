import { describe, expect, it } from "vitest";
import {
  findDishaElement,
  isSafeDishaId,
  type PageRect,
} from "./find-element";
import {
  formatTooltip,
  normalizeHighlightLanguage,
  tooltipPosition,
} from "./highlight";
import { stickyAdjustment } from "./scroll";

const rect = (overrides: Partial<PageRect> = {}): PageRect => ({
  x: 120,
  y: 300,
  width: 180,
  height: 40,
  top: 300,
  left: 120,
  right: 300,
  bottom: 340,
  ...overrides,
});

describe("find-element guards", () => {
  it("accepts only safe internal ids", () => {
    expect(isSafeDishaId("el-17")).toBe(true);
    expect(isSafeDishaId('el-17"]')).toBe(false);
    expect(isSafeDishaId("<script>")).toBe(false);
  });

  it("resolves the read-only CSS selectors used by new snapshots", () => {
    const target = {} as Element;
    const fakeDocument = {
      querySelector: (selector: string) =>
        selector === "main > button:nth-of-type(2)" ? target : null,
      querySelectorAll: () => [],
    } as unknown as Document;

    expect(
      findDishaElement(fakeDocument, "main > button:nth-of-type(2)"),
    ).toBe(target);
  });

  it("returns null instead of throwing on a malformed selector", () => {
    const fakeDocument = {
      querySelector: () => {
        throw new Error("invalid selector");
      },
      querySelectorAll: () => [],
    } as unknown as Document;

    expect(findDishaElement(fakeDocument, "*:has(")).toBeNull();
  });

  it("still resolves legacy data-disha-id targets", () => {
    const target = {
      getAttribute: (name: string) =>
        name === "data-disha-id" ? "el-7" : null,
    } as unknown as Element;
    const fakeDocument = {
      querySelectorAll: () => [target],
    } as unknown as Document;

    expect(findDishaElement(fakeDocument, "el-7")).toBe(target);
  });
});

describe("stickyAdjustment", () => {
  it("scrolls a target below a sticky header", () => {
    expect(stickyAdjustment(12, "center", 56)).toBe(-52);
  });

  it("leaves an already-visible target alone", () => {
    expect(stickyAdjustment(120, "center", 56)).toBe(0);
  });
});

describe("highlight text and placement", () => {
  it("uses a language-aware quoted tooltip", () => {
    expect(formatTooltip("Check status", "en")).toBe("Disha: “Check status”");
    expect(formatTooltip("स्थिति देखें", "hi-IN")).toBe(
      "दिशा: “स्थिति देखें”",
    );
  });

  it("normalizes Hindi and English only", () => {
    expect(normalizeHighlightLanguage("hi")).toBe("hi");
    expect(normalizeHighlightLanguage("en-GB")).toBe("en");
    expect(normalizeHighlightLanguage("bn")).toBe("en");
  });

  it("places the tooltip below when there is room", () => {
    expect(tooltipPosition(rect(), { width: 1000, height: 800 })).toEqual({
      left: 120,
      top: 350,
    });
  });

  it("places the tooltip above and clamps horizontally near edges", () => {
    const nearBottom = rect({ x: 980, y: 780, bottom: 820, top: 780 });
    expect(tooltipPosition(nearBottom, { width: 1000, height: 800 })).toEqual({
      left: 732,
      top: 722,
    });
  });
});
