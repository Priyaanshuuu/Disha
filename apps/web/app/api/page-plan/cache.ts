import { PlanResultSchema, type PlanResult } from "@disha/shared";

export type CachedPlan = Omit<PlanResult, "turnId">;

interface CacheEntry {
  plan: CachedPlan;
  createdAt: number;
}

export interface PlanCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
}

export interface PlanCache {
  get(key: string, now?: number): CachedPlan | null;
  set(key: string, plan: PlanResult, now?: number): void;
  clear(): void;
  size(): number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 256;

export function createPlanCache(options: PlanCacheOptions = {}): PlanCache {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const entries = new Map<string, CacheEntry>();

  return {
    get(key, now = Date.now()) {
      const entry = entries.get(key);
      if (!entry) {
        return null;
      }
      if (now - entry.createdAt >= ttlMs) {
        entries.delete(key);
        return null;
      }
      // Refresh insertion order for a small LRU cache.
      entries.delete(key);
      entries.set(key, entry);
      return entry.plan;
    },
    set(key, plan, now = Date.now()) {
      const cached: CachedPlan = {
        targetId: plan.targetId,
        confidence: plan.confidence,
        evidence: plan.evidence,
        sayHi: plan.sayHi,
        sayEn: plan.sayEn,
      };
      if (plan.notFound !== undefined) {
        cached.notFound = plan.notFound;
      }

      entries.delete(key);
      entries.set(key, { plan: cached, createdAt: now });

      if (entries.size > maxEntries) {
        const oldest = entries.keys().next();
        if (!oldest.done) {
          entries.delete(oldest.value);
        }
      }
    },
    clear() {
      entries.clear();
    },
    size() {
      return entries.size;
    },
  };
}

export const pagePlanCache = createPlanCache();

export function clearPagePlanCache(): void {
  pagePlanCache.clear();
}

export function restoreCachedPlan(
  cached: CachedPlan,
  turnId: string,
): PlanResult {
  return PlanResultSchema.parse({ ...cached, turnId });
}
