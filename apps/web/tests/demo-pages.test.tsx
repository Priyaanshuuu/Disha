import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "../app/page";
import TalkTrackPage from "../app/demo/talk-track/page";
import MockPortalDetailsPage from "../app/mock-portal/details/page";
import MockPortalPage from "../app/mock-portal/page";
import { DEMO_BEATS, JUDGE_QA } from "../lib/demo-content";

describe("Step 18 demo surfaces", () => {
  it("renders the local demo console with both approved flows", () => {
    const html = renderToStaticMarkup(<Home />);

    expect(html).toContain('data-testid="demo-console"');
    expect(html).toContain('data-testid="key-notice"');
    expect(html).toContain("key not set");
    expect(html).toContain('data-testid="flow-uidai-check-update-status"');
    expect(html).toContain('data-testid="flow-mock-check-status"');
    expect(html).toContain('data-testid="offline-fallback-link"');
    expect(html).toContain('href="/mock-portal"');
    expect(html).toContain('data-testid="talk-track-link"');
    expect(html).toContain('data-testid="pending-evidence-list"');
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("renders the talk track and judge Q&A evidence matrix", () => {
    const html = renderToStaticMarkup(<TalkTrackPage />);

    expect(html).toContain('data-testid="talk-track"');
    for (const beat of DEMO_BEATS) {
      expect(html).toContain(beat.time);
      expect(html).toContain(beat.beat);
    }
    for (const entry of JUDGE_QA) {
      expect(html).toContain(entry.question);
    }
    expect(html).toContain("Live evidence pending");
    expect(html).toContain('data-testid="pending-evidence-list"');
  });

  it("renders the offline mock portal without a form or submission", () => {
    const html = renderToStaticMarkup(<MockPortalPage />);

    expect(html).toContain('data-testid="mock-portal"');
    expect(html).toContain('name="aadhaarNumber"');
    expect(html).toContain('data-testid="sensitive-field-note"');
    expect(html).toContain('data-testid="check-status-button"');
    expect(html).toContain('data-testid="details-link"');
    expect(html).toContain('href="/mock-portal/details"');
    expect(html).not.toContain("<form");
  });

  it("renders the local details follow-on page", () => {
    const html = renderToStaticMarkup(<MockPortalDetailsPage />);

    expect(html).toContain('data-testid="mock-portal-details"');
    expect(html).toContain("not an approved third flow");
    expect(html).toContain('href="/mock-portal"');
    expect(html).not.toContain("<form");
  });
});
