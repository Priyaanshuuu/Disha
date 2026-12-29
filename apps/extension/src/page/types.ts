export type Bbox = [number, number, number, number];
export type ScrollBlock = "start" | "center" | "end" | "nearest";

/**
 * A DOM-free view consumed by the snapshot builder. The real DOM adapter in
 * `dom.ts` creates these, while unit tests can supply the same shape directly.
 */
export interface ElementView {
  key: string;
  tag: string;
  role: string;
  name: string;
  selector: string;
  frame?: string;
  visible: boolean;
  bbox: Bbox;
  interactive: boolean;
  sensitive: boolean;
  order: number;
  region?: "main" | "nav" | "footer" | "aside" | "dialog" | "other";
}

export interface Viewport {
  width: number;
  height: number;
}

export interface SnapshotSource {
  url: string;
  title: string;
  text: string;
  hint?: string;
  section?: "all" | "main" | "nav" | "dialog" | "aside" | "footer" | "form";
  viewport?: Viewport;
  ts?: number;
}
