import { describe, expect, it } from "vitest";
import type { CustomFunction } from "@disha/shared";
import { buildPageToolset, type PageToolName } from "./page-tools";

const parseToolset = (language: "hi" | "en") =>
  buildPageToolset({ apiOrigin: "https://api.disha.test", language });

describe("buildPageToolset", () => {
  it("keeps the LLM tool list and execution params in sync", () => {
    const toolset = parseToolset("hi");
    const listedNames = toolset.tools.map((tool) => tool.name);

    expect(listedNames).toEqual(Object.keys(toolset.tools_params));
    expect(toolset.tools.every((tool) => tool.key === "custom_task")).toBe(
      true,
    );
    for (const [name, tool] of Object.entries(toolset.tools_params)) {
      expect(tool).toEqual(
        toolset.tools.find((candidate) => candidate.name === name)?.value,
      );
    }
  });

  it("requires explicit confirmation before activation", () => {
    const toolset = parseToolset("en");
    const activate = toolset.tools.find(
      (tool) => tool.name === "page_activate",
    )!;

    expect(activate.parameters.required).toContain("confirmation");
    expect(activate.parameters.properties.confirmation.type).toBe("boolean");
    expect(activate.description).toContain("Never use for OTP");
  });

  it("uses spoken acknowledgements in the configured language", () => {
    const hindi = parseToolset("hi");
    const english = parseToolset("en");

    expect(
      hindi.tools.find((tool) => tool.name === "page_read")?.pre_call_message,
    ).toContain("पेज");
    expect(
      english.tools.find((tool) => tool.name === "page_read")?.pre_call_message,
    ).toBe("One moment, let me read the current page.");
  });

  it("maps all tool parameters with Bolna %() specifiers", () => {
    const toolset = parseToolset("hi");

    for (const tool of toolset.tools as CustomFunction[]) {
      for (const value of Object.values(tool.value.param)) {
        expect(value).toMatch(/^%\(.+\)s$/);
      }
    }
  });

  it("exposes only the approved tool names", () => {
    const toolset = parseToolset("en");
    const approved: PageToolName[] = [
      "page_read",
      "page_highlight",
      "page_activate",
    ];

    expect(Object.keys(toolset.tools_params).sort()).toEqual(
      [...approved].sort(),
    );
  });
});
