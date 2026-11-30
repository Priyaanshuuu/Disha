import { ElementCandidateSchema, type ElementCandidate } from "@disha/shared";
import {
  decodeEntities,
  extractLinks,
  normalizeUrl,
  stripNonContent,
} from "./discovery";
import type { CrawledForm, CrawledPage } from "./schemas";

/** Labels/types that mark a control as belonging to a sensitive step. */
const SENSITIVE_PATTERN =
  /\b(aadhaar|aadhar|otp|password|passwd|cvv|card|pancard|pan|pin|pincode)\b/i;

const REDACTED = "[redacted]";

function stripTags(value: string): string {
  return value.replace(/<[^>]*>/g, " ");
}

function cleanText(value: string, maxLength = 120): string {
  return decodeEntities(stripTags(value))
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, REDACTED)
    .replace(/\b\d{9,19}\b/g, REDACTED)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function getAttr(tag: string, name: string): string | undefined {
  const pattern = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  );
  const match = tag.match(pattern);
  if (!match) return undefined;
  return decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
}

function escapeAttr(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

/** Deterministic 64-bit FNV-1a over role/label pairs only. */
function signatureFor(candidates: ElementCandidate[]): string {
  const input = candidates
    .filter((candidate) => candidate.visible && candidate.interactive)
    .map((candidate) => `${candidate.role}\u0000${candidate.name}`)
    .join("\u0001");

  const bytes = new TextEncoder().encode(input);
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

interface HtmlItem {
  index: number;
  tag: string;
  attrs: string;
  inner: string;
}

function collectItems(html: string): HtmlItem[] {
  const items: HtmlItem[] = [];
  const containerTags = [
    "a",
    "button",
    "select",
    "textarea",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "form",
  ];

  // Match each tag independently so nested elements (a button inside a form,
  // for example) are all visible to the extractor.
  for (const tag of containerTags) {
    const pattern = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi");
    for (const match of html.matchAll(pattern)) {
      items.push({
        index: match.index ?? 0,
        tag,
        attrs: match[1]!,
        inner: match[2]!,
      });
    }
  }

  const inputs = /<input\b([^>]*)>/gi;
  for (const match of html.matchAll(inputs)) {
    items.push({
      index: match.index ?? 0,
      tag: "input",
      attrs: match[1]!,
      inner: "",
    });
  }
  return items.sort((left, right) => left.index - right.index);
}

function parseForm(index: number, attrs: string, inner: string): CrawledForm {
  const name =
    cleanText(getAttr(attrs, "name") ?? getAttr(attrs, "aria-label") ?? "", 60) ||
    `form-${index + 1}`;

  const fields = [...inner.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)];
  let sensitiveFieldCount = 0;
  for (const field of fields) {
    const tag = field[1]!.toLowerCase();
    const fieldAttrs = field[2]!;
    const type =
      getAttr(fieldAttrs, "type") ??
      (tag === "select" ? "select" : tag === "textarea" ? "textarea" : "text");
    const identifying = [
      getAttr(fieldAttrs, "name"),
      getAttr(fieldAttrs, "id"),
      getAttr(fieldAttrs, "aria-label"),
      getAttr(fieldAttrs, "placeholder"),
      type,
    ]
      .filter(Boolean)
      .join(" ");
    if (type.toLowerCase() === "password" || SENSITIVE_PATTERN.test(identifying)) {
      sensitiveFieldCount += 1;
    }
  }

  const button = inner.match(/<button\b[^>]*>([\s\S]*?)<\/button\s*>/i);
  let submitLabel = button ? cleanText(button[1]!, 60) : "";
  if (!submitLabel) {
    const submitInput = fields.find((field) => {
      const type = getAttr(field[2]!, "type")?.toLowerCase();
      return type === "submit" || type === "button";
    });
    if (submitInput) {
      submitLabel =
        cleanText(getAttr(submitInput[2]!, "value") ?? "", 60) || "Submit";
    }
  }

  return {
    name,
    fieldCount: fields.length,
    sensitiveFieldCount,
    submitLabel,
  };
}

export interface ExtractCrawledPageInput {
  html: string;
  url: string;
  crawledAt: string;
  robotsRule: string;
  previousSignature?: string;
}

/**
 * Deterministic, redacted page structure extraction. No DOM is rendered and no
 * form values, credentials, or filled-form screenshots are retained.
 */
export function extractCrawledPage(input: ExtractCrawledPageInput): CrawledPage {
  const content = stripNonContent(input.html);
  const items = collectItems(content);
  const candidates: ElementCandidate[] = [];
  const headings: string[] = [];
  const forms: CrawledForm[] = [];

  for (const item of items) {
    const attrs = item.attrs;
    const type = getAttr(attrs, "type")?.toLowerCase() ?? "";
    const hidden =
      type === "hidden" ||
      /\bhidden\b/i.test(attrs) ||
      /\baria-hidden\s*=\s*["']?true/i.test(attrs);

    if (/^h[1-6]$/.test(item.tag)) {
      if (!hidden) {
        const heading = cleanText(item.inner, 120);
        if (heading) headings.push(heading);
      }
      continue;
    }
    if (item.tag === "form") {
      forms.push(parseForm(item.index, attrs, item.inner));
      continue;
    }
    if (hidden) continue;

    let role: string;
    let name: string;
    let selector: string;
    let sensitive: boolean;

    if (item.tag === "a") {
      const href = getAttr(attrs, "href");
      if (!href || /^(javascript|mailto|tel|data|blob):/i.test(href)) continue;
      role = "link";
      sensitive = SENSITIVE_PATTERN.test(`${attrs} ${item.inner}`);
      name = sensitive ? REDACTED : cleanText(item.inner, 80) || cleanText(href, 80);
      selector = `a[href="${escapeAttr(href)}"]`;
    } else if (item.tag === "button") {
      role = "button";
      sensitive = SENSITIVE_PATTERN.test(item.inner);
      name = sensitive ? REDACTED : cleanText(item.inner, 80) || "button";
      const buttonName = getAttr(attrs, "name");
      const buttonType = getAttr(attrs, "type");
      selector = buttonName
        ? `button[name="${escapeAttr(buttonName)}"]`
        : buttonType
          ? `button[type="${escapeAttr(buttonType)}"]`
          : "button";
    } else {
      const fieldName = getAttr(attrs, "name");
      const fieldId = getAttr(attrs, "id");
      const identifying = [
        fieldName,
        fieldId,
        getAttr(attrs, "aria-label"),
        getAttr(attrs, "placeholder"),
        type,
      ]
        .filter(Boolean)
        .join(" ");
      sensitive =
        type === "password" ||
        SENSITIVE_PATTERN.test(identifying) ||
        SENSITIVE_PATTERN.test(item.inner);

      if (item.tag === "input" && (type === "submit" || type === "button")) {
        role = "button";
        name = sensitive ? REDACTED : cleanText(getAttr(attrs, "value") ?? "", 80) || "submit";
      } else if (item.tag === "select") {
        role = "combobox";
        name = sensitive
          ? REDACTED
          : cleanText(
              getAttr(attrs, "aria-label") ?? fieldName ?? fieldId ?? "select",
              80,
            );
      } else {
        role =
          type === "checkbox" || type === "radio"
            ? type
            : "textbox";
        name = sensitive
          ? REDACTED
          : cleanText(
              getAttr(attrs, "aria-label") ??
                getAttr(attrs, "placeholder") ??
                fieldName ??
                fieldId ??
                type ??
                item.tag,
              80,
            );
      }

      const attribute = fieldName ? "name" : fieldId ? "id" : "type";
      const attributeValue =
        fieldName ?? fieldId ?? (type || (item.tag === "input" ? "text" : item.tag));
      selector = `${item.tag}[${attribute}="${escapeAttr(attributeValue)}"]`;
    }

    const candidate = ElementCandidateSchema.parse({
      id: `el-${candidates.length + 1}`,
      role,
      name,
      selector,
      visible: true,
      bbox: [0, 0, 0, 0],
      interactive: true,
      sensitive,
    });
    candidates.push(candidate);
  }

  const signature = signatureFor(candidates);
  const diff =
    input.previousSignature === undefined
      ? "new"
      : input.previousSignature === signature
        ? "unchanged"
        : "changed";

  const links = extractLinks(input.html, normalizeUrl(input.url) ?? input.url);

  return {
    url: input.url,
    crawledAt: input.crawledAt,
    httpStatus: 200,
    robotsRule: input.robotsRule,
    signature,
    candidates,
    headings,
    forms,
    links,
    diff,
  };
}
