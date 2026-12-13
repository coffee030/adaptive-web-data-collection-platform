import { ApiError } from "./api";
import type { DecisionReportV6, KolRecommendationV6 } from "./harbourlineV6Api";

export type ValueTier = "undervalued" | "fair" | "overpriced" | "unknown";
export type AdFatigueTier = "clean" | "moderate" | "saturated";
export type MomentumLabel = "rising_star" | "steady" | "declining" | "insufficient_history";

export interface NegotiationScript {
  en: string;
  zh: string;
}

export interface CreatorMarketIntel {
  creator_cpm_hkd: number | null;
  fair_value_min_hkd: number | null;
  fair_value_max_hkd: number | null;
  market_delta_pct: number | null;
  value_tier: ValueTier;
  negotiation_script: NegotiationScript;
  ad_saturation_pct: number;
  ad_fatigue_tier: AdFatigueTier;
  detected_brands: string[];
  momentum_pct: number | null;
  momentum_label: MomentumLabel;
  views_per_day: number | null;
  provenance_sha256: string | null;
}

export interface CompetitorRadarEntry {
  brand: string;
  creator_count: number;
  sample_creators: string[];
}

export interface WinningHookEntry {
  hook: string;
  video_count: number;
  avg_views: number;
  lift_multiplier: number;
}

export interface MarketIntelligenceSummary {
  cohort_median_cpm_hkd: number | null;
  scraped_video_count: number;
  scraped_creator_count: number;
  raw_evidence_hashes: string[];
  competitor_radar: CompetitorRadarEntry[];
  winning_hooks: WinningHookEntry[];
  value_summary: {
    undervalued_count: number;
    fair_count: number;
    overpriced_count: number;
    unknown_count: number;
    rising_star_count: number;
    declining_count: number;
    saturated_count: number;
  };
}

export interface KolRecommendationV8 extends KolRecommendationV6 {
  intel?: CreatorMarketIntel | null;
}

export interface DecisionReportV8 extends DecisionReportV6 {
  kol_recommendations: KolRecommendationV8[];
  market_intelligence?: MarketIntelligenceSummary;
}

export interface MarketWatchlistItem {
  id: string;
  company_id: string;
  keyword: string;
  sector: string;
  interval_minutes: number;
  webhook_url: string | null;
  is_enabled: boolean;
  last_alert_summary: string | null;
  created_at: string;
  updated_at: string;
}

export interface DiversificationSummary {
  totalSpendHkd: number;
  creatorCount: number;
  topCreatorName: string | null;
  topSharePct: number;
  isConcentrated: boolean;
  suggestedMaxPerCreatorHkd: number;
}

/** Pure deterministic frontend read-only check for single-creator budget concentration (>40%). */
export function computeDiversificationSummary(
  allocations: { creator_name: string; quote_hkd: number }[]
): DiversificationSummary {
  const valid = allocations.filter((a) => Number.isFinite(a.quote_hkd) && a.quote_hkd > 0);
  const totalSpendHkd = valid.reduce((sum, item) => sum + item.quote_hkd, 0);
  if (valid.length === 0 || totalSpendHkd <= 0) {
    return {
      totalSpendHkd: 0,
      creatorCount: 0,
      topCreatorName: null,
      topSharePct: 0,
      isConcentrated: false,
      suggestedMaxPerCreatorHkd: 0,
    };
  }

  let top = valid[0];
  for (const item of valid) {
    if (item.quote_hkd > top.quote_hkd) {
      top = item;
    }
  }
  const topSharePct = Math.round((top.quote_hkd / totalSpendHkd) * 1000) / 10;
  return {
    totalSpendHkd,
    creatorCount: valid.length,
    topCreatorName: top.creator_name,
    topSharePct,
    isConcentrated: topSharePct > 40,
    suggestedMaxPerCreatorHkd: Math.round(totalSpendHkd * 0.4),
  };
}

async function v8Request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 204) {
    return undefined as T;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail;
    throw new ApiError(
      res.status,
      typeof detail === "string" ? detail : `Request failed (${res.status})`
    );
  }
  return data as T;
}

export const harbourlineV8Api = {
  listWatchlists: () => v8Request<MarketWatchlistItem[]>("/api/harbourline/watchlists"),

  createWatchlist: (payload: {
    keyword: string;
    sector: string;
    interval_minutes?: number;
    webhook_url?: string | null;
  }) =>
    v8Request<MarketWatchlistItem>("/api/harbourline/watchlists", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteWatchlist: (watchlistId: string) =>
    v8Request<void>(`/api/harbourline/watchlists/${encodeURIComponent(watchlistId)}`, {
      method: "DELETE",
    }),

  getDataPackUrl: (runId: string, format: "csv" | "json") =>
    `/api/harbourline/analyze/${encodeURIComponent(runId)}/data-pack?format=${format}`,
};
