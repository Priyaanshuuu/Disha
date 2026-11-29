import { buildSnapshotFromElements } from "./build-snapshot";
import { isSensitiveField } from "./redaction";
import type { Bbox, ElementView, SnapshotSource } from "./types";
import type { Snapshot } from "@disha/shared";

type SearchRoot = Document | ShadowRoot;

interface TraversalState {
  nextId: number;
  order: number;
  usedIds: Set<string>;
}

const CANDIDATE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "summary",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "[role]",
  "[tabindex]",
  "label",
].join(",");

const SKIP_TAGS = new Set(["script", "style", "noscript", "template"]);
const INTERACTIVE_ROLES = new Set([
  "button",
  "checkbox",
  "combobox",
  "gridcell",
  "link",
  "menuitem",
  "option",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
]);
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function newState(): TraversalState {
  return { nextId: 1, order: 0, usedIds: new Set<string>() };
}

function ownerDocument(root: SearchRoot): Document {
  return root.nodeType === 9
    ? (root as Document)
    : (root as ShadowRoot).ownerDocument;
}

function ownerWindow(root: SearchRoot): Window | null {
  return ownerDocument(root).defaultView;
}

function attr(element: Element, name: string): string | undefined {
  const value = element.getAttribute(name);
  return value ? value.trim() : undefined;
}

function escapeCss(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "\\$&");
}

function cssPath(element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;

  while (current && parts.length < 6) {
    if (current.id) {
      parts.unshift(`#${escapeCss(current.id)}`);
      break;
    }
    const node: Element = current;
    const tag = node.tagName.toLowerCase();
    const parent: Element | null = node.parentElement;
    const siblings = parent
      ? Array.from(parent.children).filter(
          (child) => child.tagName === node.tagName,
        )
      : [];
    parts.unshift(
      siblings.length > 1
        ? `${tag}:nth-of-type(${siblings.indexOf(node) + 1})`
        : tag,
    );
    current = parent;
  }

  return parts.join(" > ");
}

function ensureId(element: Element, state: TraversalState): string {
  const existing = attr(element, "data-disha-id");
  if (existing && SAFE_ID.test(existing) && !state.usedIds.has(existing)) {
    state.usedIds.add(existing);
    return existing;
  }

  let id = `el-${state.nextId}`;
  while (state.usedIds.has(id)) {
    state.nextId += 1;
    id = `el-${state.nextId}`;
  }
  state.nextId += 1;
  element.setAttribute("data-disha-id", id);
  state.usedIds.add(id);
  return id;
}

function selectorFor(element: Element, id: string | undefined): string {
  return id ? `[data-disha-id="${id}"]` : cssPath(element);
}

function shouldSkipSubtree(element: Element, root: SearchRoot): boolean {
  const tag = element.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) {
    return true;
  }
  if (element.getAttribute("aria-hidden") === "true" || element.hasAttribute("hidden")) {
    return true;
  }

  const style = ownerWindow(root)?.getComputedStyle(element);
  if (!style) {
    return false;
  }
  return (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.visibility === "collapse" ||
    style.opacity === "0"
  );
}

function inferRole(element: Element): string {
  const explicit = attr(element, "role")?.split(/\s+/)[0];
  if (explicit) {
    return explicit.toLowerCase();
  }

  const tag = element.tagName.toLowerCase();
  if (tag === "a" && element.hasAttribute("href")) {
    return "link";
  }
  if (tag === "button" || tag === "summary") {
    return "button";
  }
  if (tag === "select") {
    return "combobox";
  }
  if (tag === "textarea") {
    return "textbox";
  }
  if (tag === "input") {
    const type = attr(element, "type")?.toLowerCase() ?? "text";
    if (type === "checkbox") {
      return "checkbox";
    }
    if (type === "radio") {
      return "radio";
    }
    if (type === "button" || type === "submit" || type === "reset") {
      return "button";
    }
    return type === "search" ? "searchbox" : "textbox";
  }
  if (/^h[1-6]$/.test(tag)) {
    return "heading";
  }
  if (tag === "iframe") {
    return "frame";
  }
  return tag === "label" ? "text" : "generic";
}

function isInteractive(element: Element, role: string): boolean {
  return (
    INTERACTIVE_ROLES.has(role) ||
    element.matches("a[href],button,input,select,textarea,summary") ||
    element.hasAttribute("tabindex")
  );
}

function collectLabelText(element: Element, root: SearchRoot): string | undefined {
  const document = ownerDocument(root);
  const parts: string[] = [];

  const labelledBy = attr(element, "aria-labelledby");
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      const label = document.getElementById(id);
      if (label?.textContent?.trim()) {
        parts.push(label.textContent.trim());
      }
    }
  }

  const labelledControls = (
    element as Element & { labels?: NodeListOf<HTMLLabelElement> }
  ).labels;
  if (labelledControls) {
    for (const label of Array.from(labelledControls)) {
      const text = label.textContent?.trim();
      if (text) {
        parts.push(text);
      }
    }
  }

  if (element.id) {
    const explicitLabel = document.querySelector(
      `label[for="${escapeCss(element.id)}"]`,
    );
    const text = explicitLabel?.textContent?.trim();
    if (text) {
      parts.push(text);
    }
  }

  const wrappingLabel = element.closest("label")?.textContent?.trim();
  if (wrappingLabel) {
    parts.push(wrappingLabel);
  }

  const unique = Array.from(new Set(parts));
  return unique.length > 0 ? unique.join(" ") : undefined;
}

function accessibleName(
  element: Element,
  root: SearchRoot,
  label: string | undefined,
  sensitive: boolean,
): string {
  const parts = [
    attr(element, "aria-label"),
    label,
    attr(element, "title"),
  ];

  if (!sensitive) {
    parts.push(attr(element, "placeholder"));
  }

  const tag = element.tagName.toLowerCase();
  if (
    tag === "a" ||
    tag === "button" ||
    tag === "summary" ||
    tag === "label" ||
    /^h[1-6]$/.test(tag)
  ) {
    parts.push(element.textContent?.trim());
  }

  return parts.filter((part): part is string => Boolean(part)).join(" ");
}

function rectOf(element: Element): Bbox {
  const rect = element.getBoundingClientRect();
  return [rect.x, rect.y, rect.width, rect.height];
}

function createView(
  element: Element,
  root: SearchRoot,
  framePath: string | undefined,
  state: TraversalState,
): ElementView | null {
  const id = ensureId(element, state);
  const rect = rectOf(element);
  const label = collectLabelText(element, root);
  const role = inferRole(element);
  const sensitive = isSensitiveField({
    type: attr(element, "type"),
    autocomplete: attr(element, "autocomplete"),
    name: attr(element, "name"),
    id: element.id || undefined,
    label,
    ariaLabel: attr(element, "aria-label"),
    title: attr(element, "title"),
    placeholder: attr(element, "placeholder"),
  });

  const view: ElementView = {
    key: id,
    tag: element.tagName.toLowerCase(),
    role,
    name: accessibleName(element, root, label, sensitive),
    selector: selectorFor(element, id),
    ...(framePath ? { frame: framePath } : {}),
    visible: rect[2] > 0 && rect[3] > 0,
    bbox: rect,
    interactive: isInteractive(element, role),
    sensitive,
    order: state.order,
  };
  state.order += 1;
  return view;
}

function frameViews(
  iframe: HTMLIFrameElement,
  framePath: string,
  state: TraversalState,
  views: ElementView[],
): void {
  let childDocument: Document | null;
  try {
    childDocument = iframe.contentDocument;
  } catch {
    childDocument = null;
  }

  const rect = rectOf(iframe);
  const key = ensureId(iframe, state);
  views.push({
    key,
    tag: "iframe",
    role: "frame",
    name: childDocument
      ? "Same-origin frame (inspected)"
      : "Cross-origin or unavailable frame (cannot inspect)",
    selector: selectorFor(iframe, key),
    frame: framePath,
    visible: rect[2] > 0 && rect[3] > 0,
    bbox: rect,
    interactive: false,
    sensitive: false,
    order: state.order++,
  });

  if (childDocument) {
    walk(childDocument, childDocument, framePath, state, views);
  }
}

function walk(
  parent: Node,
  root: SearchRoot,
  framePath: string | undefined,
  state: TraversalState,
  views: ElementView[],
): void {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType !== 1) {
      continue;
    }
    const element = node as Element;
    if (shouldSkipSubtree(element, root)) {
      continue;
    }

    if (element.matches(CANDIDATE_SELECTOR)) {
      const view = createView(element, root, framePath, state);
      if (view) {
        views.push(view);
      }
    }

    const shadowRoot = (element as Element & { shadowRoot?: ShadowRoot | null })
      .shadowRoot;
    if (shadowRoot) {
      walk(shadowRoot, shadowRoot, framePath, state, views);
    }

    if (element.tagName.toLowerCase() === "iframe") {
      const nextPath = `${framePath ? `${framePath}/` : ""}iframe[${state.order + 1}]`;
      frameViews(element as HTMLIFrameElement, nextPath, state, views);
      continue;
    }

    walk(element, root, framePath, state, views);
  }
}

export function collectElementViews(document: Document): ElementView[] {
  const state = newState();
  const views: ElementView[] = [];
  walk(document, document, undefined, state, views);
  return views;
}

function collectTextFromNode(
  node: Node,
  root: SearchRoot,
  parts: string[],
): void {
  if (node.nodeType === 3) {
    const text = node.nodeValue?.trim();
    if (text) {
      parts.push(text);
    }
    return;
  }
  if (node.nodeType !== 1) {
    return;
  }

  const element = node as Element;
  if (shouldSkipSubtree(element, root)) {
    return;
  }

  const shadowRoot = (element as Element & { shadowRoot?: ShadowRoot | null })
    .shadowRoot;
  if (shadowRoot) {
    collectTextFromNode(shadowRoot, shadowRoot, parts);
  }

  for (const child of Array.from(element.childNodes)) {
    collectTextFromNode(child, root, parts);
  }
}

function collectText(document: Document): string {
  const parts: string[] = [];
  collectTextFromNode(document.documentElement, document, parts);
  return parts.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function createPageSnapshot(
  document: Document,
  options: { hint?: string; now?: number } = {},
): Snapshot {
  const viewportWindow = document.defaultView;
  const source: SnapshotSource = {
    url: document.location.href,
    title: document.title,
    text: collectText(document),
    hint: options.hint,
    viewport: {
      width: viewportWindow?.innerWidth ?? 1280,
      height: viewportWindow?.innerHeight ?? 720,
    },
    ts: options.now ?? Date.now(),
  };

  return buildSnapshotFromElements(collectElementViews(document), source);
}
