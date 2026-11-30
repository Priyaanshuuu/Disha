import { describe, expect, it } from "vitest";
import { cssPath } from "./dom";

interface FakeElement {
  id?: string;
  tagName: string;
  parentElement?: FakeElement;
  children?: FakeElement[];
}

function asElement(element: FakeElement): Element {
  return element as unknown as Element;
}

describe("cssPath", () => {
  it("builds a read-only selector from tag names", () => {
    const button: FakeElement = { tagName: "BUTTON" };
    const main: FakeElement = {
      tagName: "MAIN",
      children: [button],
    };
    button.parentElement = main;

    expect(cssPath(asElement(button))).toBe("main > button");
  });

  it("disambiguates same-tag siblings with nth-of-type", () => {
    const first: FakeElement = { tagName: "BUTTON" };
    const second: FakeElement = { tagName: "BUTTON" };
    const main: FakeElement = {
      tagName: "MAIN",
      children: [first, second],
    };
    first.parentElement = main;
    second.parentElement = main;

    expect(cssPath(asElement(second))).toBe("main > button:nth-of-type(2)");
  });

  it("stops at an existing id without writing to the page", () => {
    const button: FakeElement = {
      tagName: "BUTTON",
      id: "check-status",
      parentElement: { tagName: "MAIN", children: [] },
    };

    expect(cssPath(asElement(button))).toBe("#check-status");
    expect(button).not.toHaveProperty("setAttribute");
  });
});
