import type { Snapshot } from "@disha/shared";
import {
  installPageChangeObserver,
  type SnapshotChange,
} from "../src/page/change-detection";
import { createPageSnapshot } from "../src/page/dom";

interface ChangeEvent {
  change: SnapshotChange;
  signature: string;
}

interface FixtureApi {
  snapshot(): Snapshot;
  changes: ChangeEvent[];
  mutate(): void;
}

const api: FixtureApi = {
  snapshot: () => createPageSnapshot(document, { hint: "status" }),
  changes: [],
  mutate: () => {
    const heading = document.getElementById("status-heading");
    if (heading) {
      heading.textContent = "Status updated";
    }
  },
};

(window as Window & { __dishaFixture?: FixtureApi }).__dishaFixture = api;

const shadowHost = document.getElementById("shadow-host");
if (shadowHost) {
  const shadow = shadowHost.attachShadow({ mode: "open" });
  const shadowButton = document.createElement("button");
  shadowButton.textContent = "Continue in shadow";
  shadow.append(shadowButton);
}

installPageChangeObserver(document, (snapshot, change) => {
  api.changes.push({ change, signature: snapshot.signature });
});

const output = document.getElementById("snapshot-output");
if (output) {
  output.textContent = JSON.stringify(api.snapshot(), null, 2);
}
