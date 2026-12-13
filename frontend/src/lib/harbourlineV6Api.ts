import {
  type CommercialEvidenceItem,
  type DecisionReport,
  type KolRecommendationItem,
  type SimulatedPlanResponse,
} from "./api";
import { ApiError, requestJson } from "./request";

export interface KolRecommendationV6 extends KolRecommendationItem {
  fit_score?: number;
  fits_budget?: boolean;
  tier_match?: boolean;
  estimated_net_profit_hkd?: number;
  estimated_roas?: number;
  aqs_score?: number;
  aqs_grade?: "A" | "B" | "C" | "D";
  aqs_factors?: string[];
  view_volatility?: "steady" | "moderate" | "viral_spike" | "insufficient_data";
  contact_emails?: string[];
}

export type PipelineStage = "shortlisted" | "contacted" | "negotiating" | "booked" | "live";

export interface CreatorPipelineItem {
  id: string;
  company_id: string;
  creator_name: string;
  platform: string;
  stage: PipelineStage;
  quoted_hkd: number | null;
  agreed_hkd: number | null;
  contact_email: string | null;
  utm_code: string;
  promo_code: string;
  tracking_url: string;
  notes: string | null;
  deliverables: string[];
  created_at: string;
  updated_at: string;
}

export interface LookalikeCreator {
  creator_name: string;
  platform: string;
  creator_tier: string;
  observed_views: number | null;
  quote_hkd: number;
  sample_title: string;
  sample_url: string;
  social_links: Record<string, string>;
  contact_emails: string[];
  aqs_score?: number | null;
  aqs_grade?: "A" | "B" | "C" | "D" | null;
  similarity_score: number;
  similarity_reason: string;
}

export interface LookalikeResponse {
  seed_creator: string;
  count: number;
  lookalikes: LookalikeCreator[];
}

export interface UnitEconomicsDiagnostics {
  status: "profitable" | "negative_margin" | "over_budget" | "no_selection";
  net_profit_hkd: number;
  break_even_orders: number | null;
  expected_orders: number;
  required_ltv_multiplier: number | null;
  break_even_aov_hkd: number | null;
  current_aov_hkd: number;
  current_margin_pct: number;
  current_ltv_multiplier: number;
  within_budget_count: number;
  over_budget_count: number;
  micro_nano_under_budget_count: number;
}

export interface SimulatedPlanResponseV6 extends SimulatedPlanResponse {
  assumptions?: {
    aov_hkd: number;
    margin_pct: number;
    ctr_pct: number;
    cvr_pct: number;
    ltv_multiplier?: number;
  };
  diagnostics?: UnitEconomicsDiagnostics;
}

export interface DecisionReportV6 extends Omit<DecisionReport, "kol_recommendations" | "assumptions"> {
  kol_recommendations: KolRecommendationV6[];
  assumptions?: {
    aov_hkd: number;
    margin_pct: number;
    ctr_pct: number;
    cvr_pct: number;
    ltv_multiplier?: number;
  };
  diagnostics?: UnitEconomicsDiagnostics;
}

export interface TrackBCsvImportError {
  row: number;
  creator_name: string;
  reasons: string[];
}

export interface TrackBCsvImportResponse {
  imported_count: number;
  rejected_count: number;
  errors: TrackBCsvImportError[];
  imported: CommercialEvidenceItem[];
  run_id: string | null;
  report: DecisionReportV6 | null;
}

export class CsvImportApiError extends ApiError {
  errors: TrackBCsvImportError[];
  constructor(status: number, message: string, errors: TrackBCsvImportError[] = []) {
    super(status, message);
    this.errors = errors;
  }
}

function v6Request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestJson<T>(path, init, (status, data) => {
    const detail = data?.detail;
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      const obj = detail as Record<string, unknown>;
      return new CsvImportApiError(
        status,
        String(obj.message || `Request failed (${status})`),
        Array.isArray(obj.errors) ? (obj.errors as TrackBCsvImportError[]) : []
      );
    }
    return null;
  });
}

export const harbourlineV6Api = {
  simulatePlan: (payload: {
    sector: string;
    budget_hkd: number;
    platforms: string[];
    selected_kols: {
      creator_name: string;
      platform: string;
      quote_hkd: number;
      observed_views: number | null;
      pricing_basis?: string;
      hk_audience_share?: number;
      interaction_rate?: number;
      recommended_format?: string;
      sample_url?: string;
      rationale?: string;
      social_links?: Record<string, string>;
    }[];
    ctr_override?: number;
    cvr_override?: number;
    aov_override?: number;
    margin_override?: number;
    ltv_multiplier?: number;
  }) =>
    v6Request<SimulatedPlanResponseV6>("/api/harbourline/simulate-plan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  importTrackBCsv: (payload: {
    csv_text: string;
    run_id?: string | null;
    valid_days?: number;
  }) =>
    v6Request<TrackBCsvImportResponse>("/api/harbourline/evidence/import-csv", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  findLookalikes: (payload: {
    creator_name: string;
    run_id?: string | null;
    platform?: string;
    creator_tier?: string;
    observed_views?: number | null;
    sample_title?: string;
    topics?: string[];
    social_links?: Record<string, string>;
    limit?: number;
  }) =>
    v6Request<LookalikeResponse>("/api/harbourline/lookalike", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listPipeline: () => v6Request<CreatorPipelineItem[]>("/api/harbourline/pipeline"),

  addToPipeline: (payload: {
    creator_name: string;
    platform?: string;
    stage?: PipelineStage;
    quoted_hkd?: number | null;
    agreed_hkd?: number | null;
    contact_email?: string | null;
    notes?: string | null;
    deliverables?: string[];
    brand_domain?: string;
  }) =>
    v6Request<CreatorPipelineItem>("/api/harbourline/pipeline", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updatePipelineItem: (
    itemId: string,
    payload: {
      stage?: PipelineStage;
      quoted_hkd?: number | null;
      agreed_hkd?: number | null;
      contact_email?: string | null;
      notes?: string | null;
      deliverables?: string[];
    }
  ) =>
    v6Request<CreatorPipelineItem>(`/api/harbourline/pipeline/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deletePipelineItem: (itemId: string) =>
    v6Request<void>(`/api/harbourline/pipeline/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    }),
};

export type OutreachLanguage = "yue" | "en";
export type OutreachChannel = "dm" | "email";

export interface OutreachContext {
  creatorName: string;
  platform: string;
  recentVideoTitle: string;
  recommendedFormat: string;
  creatorQuoteHkd: number;
  brandName?: string | null;
  productKeyword: string;
  productPriceHkd?: number | null;
  campaignGoal: string;
  campaignBudgetHkd: number;
}

export type GoalLabelStyle = "label" | "phrase";

const GOAL_LABELS: Record<
  string,
  { labelEn: string; labelZh: string; phraseEn: string; phraseYue: string }
> = {
  conversions: {
    labelEn: "Sales / Conversions",
    labelZh: "銷售轉化",
    phraseEn: "drive direct sales & conversions",
    phraseYue: "帶動產品銷售轉化",
  },
  conversion: {
    labelEn: "Sales / Conversions",
    labelZh: "銷售轉化",
    phraseEn: "drive direct sales & conversions",
    phraseYue: "帶動產品銷售轉化",
  },
  awareness: {
    labelEn: "Brand Awareness",
    labelZh: "品牌曝光",
    phraseEn: "build HK brand awareness & reach",
    phraseYue: "提升香港品牌曝光與口碑",
  },
  brand_awareness: {
    labelEn: "Brand Awareness",
    labelZh: "品牌曝光",
    phraseEn: "build HK brand awareness & reach",
    phraseYue: "提升香港品牌曝光與口碑",
  },
  leads: {
    labelEn: "Inquiries / Leads",
    labelZh: "查詢 / 潛在客戶",
    phraseEn: "generate qualified HK inquiries & leads",
    phraseYue: "吸納香港潛在客戶及查詢",
  },
  lead_generation: {
    labelEn: "Inquiries / Leads",
    labelZh: "查詢 / 潛在客戶",
    phraseEn: "generate qualified HK inquiries & leads",
    phraseYue: "吸納香港潛在客戶及查詢",
  },
  traffic: {
    labelEn: "Store / Site Visits",
    labelZh: "門市 / 網站訪客",
    phraseEn: "drive local HK store & website visits",
    phraseYue: "吸引香港客人親臨門市及瀏覽網站",
  },
  store_visits: {
    labelEn: "Store / Site Visits",
    labelZh: "門市 / 網站訪客",
    phraseEn: "drive local HK store footfall",
    phraseYue: "吸引客人親臨門市體驗",
  },
  site_visits: {
    labelEn: "Store / Site Visits",
    labelZh: "門市 / 網站訪客",
    phraseEn: "drive local HK site & store visits",
    phraseYue: "吸引客人瀏覽網站及親臨門市",
  },
  product_launch: {
    labelEn: "Product Launch",
    labelZh: "新品發佈",
    phraseEn: "launch our new product in Hong Kong",
    phraseYue: "新品登場搶先試用宣傳",
  },
};

/** Map raw objective slugs into plain advertiser labels or outreach copy phrases. */
export function formatGoalLabel(
  goal: string | null | undefined,
  pickOrLang: ((en: string, zh: string) => string) | OutreachLanguage,
  style: GoalLabelStyle = "label"
): string {
  const key = (goal ?? "").trim().toLowerCase();
  const entry = GOAL_LABELS[key];
  const choose =
    typeof pickOrLang === "function"
      ? pickOrLang
      : (en: string, zh: string) => (pickOrLang === "yue" ? zh : en);

  if (entry) {
    return style === "phrase"
      ? choose(entry.phraseEn, entry.phraseYue)
      : choose(entry.labelEn, entry.labelZh);
  }
  const raw = (goal ?? "").trim();
  if (raw) return raw;
  return style === "phrase"
    ? choose("collaborate on a brand campaign", "品牌合作推廣")
    : choose("Sales / Conversions", "銷售轉化");
}

export function buildOutreachDraft(
  ctx: OutreachContext,
  lang: OutreachLanguage,
  channel: OutreachChannel
): { subject: string; body: string } {
  const brand = ctx.brandName?.trim() || (lang === "yue" ? "我們品牌團隊" : "our brand team");
  const priceText =
    ctx.productPriceHkd && ctx.productPriceHkd > 0
      ? `HK$${Math.round(ctx.productPriceHkd).toLocaleString("en-HK")}`
      : lang === "yue"
        ? "優惠定價"
        : "competitive HK pricing";
  const videoTitle = ctx.recentVideoTitle?.trim() || (lang === "yue" ? "你近期的分享" : "your recent video");
  const goalText = formatGoalLabel(ctx.campaignGoal, lang, "phrase");
  const creatorFee = `HK$${Math.round(ctx.creatorQuoteHkd).toLocaleString("en-HK")}`;
  const campaignBudget = `HK$${Math.round(ctx.campaignBudgetHkd).toLocaleString("en-HK")}`;

  if (lang === "yue") {
    const subject = `【香港品牌合作邀請】${brand} × ${ctx.creatorName}（${ctx.productKeyword} 推廣企劃）`;
    if (channel === "dm") {
      return {
        subject,
        body: [
          `Hi ${ctx.creatorName} 👋 我係 ${brand} 嘅市場推廣團隊！`,
          `好欣賞你最近條片《${videoTitle}》，覺得你嘅風格好貼地又好啱香港觀眾。`,
          `我哋今期正籌備「${ctx.productKeyword}」（定價約 ${priceText}）嘅推廣企劃，希望可以${goalText}。`,
          `想邀請你於 ${ctx.platform} 合作「${ctx.recommendedFormat}」，今次整體企劃預算為 ${campaignBudget}，預留俾你嘅單一合作預算約 ${creatorFee}（可按細節再微調）。`,
          `唔知你近排檔期啱唔啱？方便嘅話可以覆我取產品資料同正式報價單，期待合作！🙏`,
        ].join("\n"),
      };
    }
    return {
      subject,
      body: [
        `${ctx.creatorName} 你好，`,
        ``,
        `我們是 ${brand} 的市場推廣團隊。最近觀看了你在 ${ctx.platform} 發布的作品《${videoTitle}》，非常欣賞你的內容節奏與香港受眾互動表現。`,
        ``,
        `我們現正為旗下「${ctx.productKeyword}」（零售價 ${priceText}）籌備新一輪香港推廣企劃，主要目標為「${goalText}」。是次活動總預算為 ${campaignBudget}，我們為你的頻道預留了約 ${creatorFee} 的合作預算（合作形式建議：${ctx.recommendedFormat}）。`,
        ``,
        `如你近期有檔期並有興趣進一步了解合作細節，歡迎回覆此電郵並附上最新正式報價單（Rate Card）及可安排時間，我們將立即寄上產品試用及詳細 Brief。`,
        ``,
        `祝好，`,
        `${brand} 團隊`,
      ].join("\n"),
    };
  }

  const subject = `[HK Brand Collaboration] ${brand} × ${ctx.creatorName} — ${ctx.productKeyword}`;
  if (channel === "dm") {
    return {
      subject,
      body: [
        `Hi ${ctx.creatorName}! We're ${brand}.`,
        `Really enjoyed your recent ${ctx.platform} piece "${videoTitle}" — your tone resonates strongly with HK audiences.`,
        `We're launching a campaign for ${ctx.productKeyword} (${priceText}) to ${goalText}. Our total campaign budget is ${campaignBudget}, and we'd love to book a "${ctx.recommendedFormat}" integration with an estimated creator fee around ${creatorFee} (happy to confirm your exact rate card).`,
        `Would you be open to chatting this week? Let us know your availability and firm quote!`,
      ].join("\n"),
    };
  }
  return {
    subject,
    body: [
      `Hi ${ctx.creatorName},`,
      ``,
      `I'm reaching out from ${brand}. We recently watched your ${ctx.platform} video "${videoTitle}" and loved how authentically you connect with Hong Kong viewers.`,
      ``,
      `We are planning an upcoming HK campaign for ${ctx.productKeyword} (retail price: ${priceText}) focused on helping us ${goalText}. Our overall campaign budget is ${campaignBudget}, and we have earmarked approximately ${creatorFee} for a "${ctx.recommendedFormat}" collaboration on ${ctx.platform}.`,
      ``,
      `If this aligns with your schedule, could you please reply with your firm rate card, deliverable availability, and recent HK audience insights? We'd be happy to share the full brief and product samples right away.`,
      ``,
      `Best regards,`,
      `${brand}`,
    ].join("\n"),
  };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== "undefined") {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export const SAMPLE_TRACK_B_CSV = [
  "creator_name,platform,deliverable,quote_hkd,median_views,hk_audience_share,verified_linkage,quote_type,interaction_rate,source_reference",
  "HK Foodie Ah Ming,YouTube,Dedicated Video,8500,32000,0.86,true,firm,0.052,Agency Q4 Rate Card",
  "Kowloon Bites,YouTube,Dedicated Video,6500,24000,0.84,true,firm,0.048,Agency Q4 Rate Card",
  "TST Taste Lab,Instagram,Reels + Story Set,4800,19500,0.88,true,firm,0.061,Direct Creator Quote",
].join("\n");
