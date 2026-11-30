import { describe, expect, it } from "vitest";
import type { CustomFunction } from "@disha/shared";
import {
  buildPageToolset,
  type PageToolLanguage,
  type PageToolName,
} from "./page-tools";

const parseToolset = (language: PageToolLanguage) =>
  buildPageToolset({ apiOrigin: "https://api.disha.test", language });

const approved: PageToolName[] = [
  "page_plan",
  "page_snapshot",
  "page_highlight",
  "page_scroll",
  "page_describe",
];

describe("buildPageToolset", () => {
  it("keeps the LLM tool list and execution params in sync", () => {
    const toolset = parseToolset("hi");
    const listedNames = toolset.tools.map((tool) => tool.name);

    expect(listedNames).toEqual(approved);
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

  it("wires every approved function to its Next.js route", () => {
    const toolset = parseToolset("en");
    const urls = Object.fromEntries(
      toolset.tools.map((tool) => [tool.name, tool.value.url]),
    );

    expect(urls).toEqual({
      page_plan: "https://api.disha.test/api/page/plan",
      page_snapshot: "https://api.disha.test/api/page/snapshot",
      page_highlight: "https://api.disha.test/api/page/highlight",
      page_scroll: "https://api.disha.test/api/page/scroll",
      page_describe: "https://api.disha.test/api/page/describe",
    });
    expect(toolset.tools.every((tool) => tool.value.method === "POST")).toBe(
      true,
    );
  });

  it("configures a spoken acknowledgement on page_plan", () => {
    const hindi = parseToolset("hi");
    const english = parseToolset("en");
    const hindiPlan = hindi.tools.find((tool) => tool.name === "page_plan");
    const englishPlan = english.tools.find((tool) => tool.name === "page_plan");

    expect(hindiPlan?.pre_call_message).toBe(
      "एक सेकंड, मैं पेज देख रहा हूँ…",
    );
    expect(englishPlan?.pre_call_message).toBe(
      "One moment, let me look at the page.",
    );
    const bengaliPlan = parseToolset("bn").tools.find(
      (tool) => tool.name === "page_plan",
    );
    expect(bengaliPlan?.pre_call_message).toBe("এক সেকেন্ড, আমি পেজটি দেখছি…");
    expect(bengaliPlan?.description).toContain("sayBn");
    expect(hindiPlan?.parameters.properties.hint).toBeDefined();
    expect(hindiPlan?.parameters.required).toContain("hint");
  });

  it("maps all tool parameters with Bolna %() specifiers", () => {
    const toolset = parseToolset("hi");

    for (const tool of toolset.tools as CustomFunction[]) {
      for (const [name, value] of Object.entries(tool.value.param)) {
        expect(value).toMatch(/^%\(.+\)[si]$/);
        expect(tool.parameters.properties[name]).toBeDefined();
      }
    }
    const highlight = toolset.tools.find(
      (tool) => tool.name === "page_highlight",
    );
    expect(highlight?.value.param.duration_ms).toBe("%(duration_ms)i");
  });

  it("passes the session id to every function and keeps turn id optional", () => {
    const toolset = parseToolset("en");

    for (const tool of toolset.tools) {
      expect(tool.parameters.properties.disha_session_id).toBeDefined();
      expect(tool.parameters.required).toContain("disha_session_id");
      expect(tool.value.param.disha_session_id).toBe("%(disha_session_id)s");
      expect(tool.parameters.properties.turn_id).toBeDefined();
      expect(tool.parameters.required).not.toContain("turn_id");
    }
  });

  it("never exposes a write or activation function", () => {
    const names = parseToolset("en").tools.map((tool) => tool.name);

    expect(names).not.toContain("page_activate");
    expect(
      parseToolset("hi").tools.every((tool) => tool.value.method === "POST"),
    ).toBe(true);
  });
});
