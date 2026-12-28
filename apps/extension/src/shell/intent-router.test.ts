import { describe, expect, it } from "vitest";
import { classifyIntent } from "./intent-router";

describe("intent router", () => {
  it("classifies page task", () => {
    expect(classifyIntent("Where is the download button?").mode).toBe("page_task");
    expect(classifyIntent("Fill the Aadhaar field").mode).toBe("page_task");
  });

  it("classifies general query", () => {
    expect(classifyIntent("How can I create an API?").mode).toBe("general_query");
    expect(classifyIntent("What is a REST API?").mode).toBe("general_query");
  });

  it("uses visible candidate mention as page task", () => {
    expect(classifyIntent("Yes", ["Yes", "No"]).mode).toBe("page_task");
  });
});
