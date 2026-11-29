import type { Snapshot } from "../schemas/snapshot";

const selector = (id: string): string => `[data-disha-id="${id}"]`;

export const redactedSnapshotFixture: Snapshot = {
  url: "https://example.gov.in/application/status",
  title: "Application status — demonstration page",
  ts: 1_764_400_000_000,
  signature: "fixture-signature-v1",
  candidates: [
    {
      id: "el-1",
      role: "textbox",
      name: "Aadhaar number",
      selector: selector("el-1"),
      visible: true,
      bbox: [120, 220, 280, 36],
      interactive: true,
      sensitive: true,
    },
    {
      id: "el-2",
      role: "textbox",
      name: "OTP",
      selector: selector("el-2"),
      visible: true,
      bbox: [120, 270, 180, 36],
      interactive: true,
      sensitive: true,
    },
    {
      id: "el-3",
      role: "button",
      name: "Check status",
      selector: selector("el-3"),
      visible: true,
      bbox: [120, 330, 150, 40],
      interactive: true,
      sensitive: false,
    },
  ],
  text: "Application status. Aadhaar number: [REDACTED]. OTP: [REDACTED].",
  truncated: false,
};
