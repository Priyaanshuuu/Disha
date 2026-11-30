import { z } from "zod";
import { ElementCandidateSchema, FlowCardSchema } from "@disha/shared";

/**
 * Descriptive, honest identity for the offline crawler. It deliberately says
 * what the crawler does not do (no credentials, no form submission).
 */
export const DEFAULT_USER_AGENT =
  "DishaCrawler/0.1 (+offline site map; no form submission; no credentials)";

export const RobotsGroupSchema = z
  .object({
    userAgents: z.array(z.string().min(1)).min(1),
    allow: z.array(z.string()),
    disallow: z.array(z.string()),
    crawlDelaySeconds: z.number().nonnegative().optional(),
  })
  .strict();

export const RobotsPolicySchema = z
  .object({
    groups: z.array(RobotsGroupSchema),
    sitemaps: z.array(z.string().min(1)),
    matchedUserAgent: z.string().min(1),
  })
  .strict();

export const PortalConfigSchema = z
  .object({
    /** Human label used in crawl logs and reports. */
    portal: z.string().min(1).optional(),
    /** Convenience single entry point; startUrls is the multi-portal form. */
    startUrl: z.string().min(1).optional(),
    startUrls: z.array(z.string().min(1)).optional(),
    /** Exact hosts (or `*.example.gov.in` / `.example.gov.in` suffixes). */
    allowedHosts: z.array(z.string().min(1)).optional(),
    allowedHost: z.string().min(1).optional(),
    userAgent: z.string().min(1).optional(),
    maxDepth: z.number().int().nonnegative().optional(),
    maxPages: z.number().int().positive().optional(),
    minDelayMs: z.number().nonnegative().optional(),
  })
  .strict()
  .superRefine((config, ctx) => {
    const hasStart =
      Boolean(config.startUrl) || Boolean(config.startUrls?.length);
    if (!hasStart) {
      ctx.addIssue({
        code: "custom",
        message: "Provide startUrl or at least one startUrls entry.",
      });
    }
  });

export const CrawledFormSchema = z
  .object({
    name: z.string(),
    fieldCount: z.number().int().nonnegative(),
    sensitiveFieldCount: z.number().int().nonnegative(),
    submitLabel: z.string(),
  })
  .strict();

export const CrawledPageSchema = z
  .object({
    url: z.string().min(1),
    crawledAt: z.string().min(1),
    httpStatus: z.number().int(),
    robotsRule: z.string(),
    signature: z.string().min(1),
    candidates: z.array(ElementCandidateSchema),
    headings: z.array(z.string()),
    forms: z.array(CrawledFormSchema),
    links: z.array(z.string().min(1)),
    screenshotHash: z.string().optional(),
    diff: z.enum(["new", "changed", "unchanged"]),
  })
  .strict();

export const SkipReasonSchema = z
  .object({
    url: z.string().min(1),
    reason: z.string().min(1),
  })
  .strict();

export const CrawlLogEntrySchema = z
  .object({
    at: z.string().min(1),
    level: z.enum(["info", "warn", "error"]),
    message: z.string().min(1),
    url: z.string().optional(),
    status: z.number().int().optional(),
  })
  .strict();

export const CrawlReportSchema = z
  .object({
    portal: z.string().min(1),
    status: z.enum(["ok", "refused"]),
    refusalReason: z.string().optional(),
    startedAt: z.string().min(1),
    finishedAt: z.string().min(1),
    robots: RobotsPolicySchema,
    robotsFetched: z.boolean(),
    pages: z.array(CrawledPageSchema),
    skipped: z.array(SkipReasonSchema),
    log: z.array(CrawlLogEntrySchema),
  })
  .strict();

/** A crawler-produced card awaiting human approval (no approver metadata). */
export const FlowDraftSchema = FlowCardSchema.omit({
  approvedBy: true,
  approvedAt: true,
});

export const DriftFindingSchema = z
  .object({
    code: z.enum(["HOST_MISMATCH", "SIGNATURE_MISMATCH"]),
    message: z.string().min(1),
    url: z.string().min(1),
  })
  .strict();

export type RobotsGroup = z.infer<typeof RobotsGroupSchema>;
export type RobotsPolicy = z.infer<typeof RobotsPolicySchema>;
export type PortalConfig = z.infer<typeof PortalConfigSchema>;
export type CrawledForm = z.infer<typeof CrawledFormSchema>;
export type CrawledPage = z.infer<typeof CrawledPageSchema>;
export type SkipReason = z.infer<typeof SkipReasonSchema>;
export type CrawlLogEntry = z.infer<typeof CrawlLogEntrySchema>;
export type CrawlReport = z.infer<typeof CrawlReportSchema>;
export type FlowDraft = z.infer<typeof FlowDraftSchema>;
export type DriftFinding = z.infer<typeof DriftFindingSchema>;
