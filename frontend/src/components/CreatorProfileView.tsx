import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  GitCompare,
  Globe,
  Handshake,
  Info,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Video,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, type KolRecommendationItem } from "../lib/api";
import {
  buildOutreachDraft,
  copyTextToClipboard,
  type KolRecommendationV6,
  type OutreachChannel,
  type OutreachLanguage,
} from "../lib/harbourlineV6Api";
import type { KolRecommendationV8 } from "../lib/harbourlineV8Api";
import { useI18n } from "../lib/i18n";
import { useToast } from "./ToastProvider";
import { Badge, Button, Card } from "./ui";

export function AnimatedNumber({
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const start = display;
    const diff = value - start;
    if (Math.abs(diff) < 0.01) {
      setDisplay(value);
      return;
    }
    const duration = 380;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(start + diff * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString("en-US");
  return (
    <span className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

const SOCIAL_META: Record<string, { label: string; color: string }> = {
  youtube: { label: "YouTube", color: "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100" },
  instagram: { label: "Instagram", color: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700 hover:bg-fuchsia-100" },
  threads: { label: "Threads", color: "border-black/15 bg-black/[0.04] text-[#141413] hover:bg-black/[0.08]" },
  x: { label: "X", color: "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100" },
};

export function ShimmerBlock({
  className = "",
  tone = "alabaster",
}: {
  className?: string;
  tone?: "alabaster" | "ceramic";
}) {
  const baseBg = tone === "ceramic" ? "bg-[#E8E8ED]" : "bg-[#EDEAE2]";
  return (
    <div className={`relative overflow-hidden ${baseBg} ${className}`}>
      <motion.div
        aria-hidden
        initial={{ x: "-100%" }}
        animate={{ x: "100%" }}
        transition={{ duration: 1.35, repeat: Infinity, ease: "linear" }}
        className="absolute inset-0 bg-gradient-to-r from-transparent via-white/75 to-transparent"
      />
    </div>
  );
}

export function getSocialEntries(kol: {
  social_links?: Record<string, string>;
  channel_url?: string | null;
  platform?: string;
  sample_url: string;
}): [string, string][] {
  const merged: Record<string, string> = { ...(kol.social_links ?? {}) };
  if (!merged.youtube) {
    if (kol.channel_url && kol.channel_url.startsWith("http")) {
      merged.youtube = kol.channel_url;
    } else if (kol.platform === "YouTube" && kol.sample_url.startsWith("http")) {
      merged.youtube = kol.sample_url;
    }
  }
  return Object.entries(merged).filter(
    ([, url]) => typeof url === "string" && url.startsWith("http")
  );
}

export function getFreshnessInfo(
  status: string | null | undefined,
  ageHours: number | null | undefined
) {
  const resolved = status ?? "fresh";
  const tone: "emerald" | "amber" | "rose" =
    resolved === "fresh" ? "emerald" : resolved === "aging" ? "amber" : "rose";
  const ageShort =
    ageHours == null
      ? ""
      : ageHours < 24
        ? `${Math.max(0, Math.round(ageHours))}h`
        : `${Math.round(ageHours / 24)}d`;
  return { status: resolved, tone, ageShort };
}

export function getAqsBadgeClass(score: number): string {
  if (score >= 80) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (score >= 65) return "border-blue-200 bg-blue-50 text-blue-700";
  if (score >= 50) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-rose-200 bg-rose-50 text-rose-700";
}

export function classifyAccessWall(
  message: string | null | undefined
): "login_walled" | "captcha_blocked" | "llm_offline" | null {
  if (!message) return null;
  const low = message.toLowerCase();
  if (low.includes("captcha_blocked") || low.includes("captcha") || low.includes("turnstile") || low.includes("recaptcha")) {
    return "captcha_blocked";
  }
  if (low.includes("login_walled") || low.includes("login wall") || low.includes("401") || low.includes("403")) {
    return "login_walled";
  }
  if (low.includes("offline") || low.includes("api key") || low.includes("llm unavailable") || low.includes("fallback")) {
    return "llm_offline";
  }
  return null;
}

function formatVideoDateLabel(
  publishedAt: string | null | undefined,
  pick: (en: string, zh: string) => string
): string {
  if (!publishedAt) return "—";
  const trimmed = publishedAt.trim();
  const zhRelMatch = /^(\d+)\s*(年|個月|月|週|星期|日|天|小時|分鐘)前$/.exec(trimmed);
  if (zhRelMatch) {
    const n = zhRelMatch[1];
    const unit = zhRelMatch[2];
    const enUnit =
      unit === "年"
        ? "y"
        : unit === "個月" || unit === "月"
          ? "mo"
          : unit === "週" || unit === "星期"
            ? "w"
            : unit === "日" || unit === "天"
              ? "d"
              : unit === "小時"
                ? "h"
                : "m";
    return pick(`${n}${enUnit} ago`, trimmed);
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return trimmed;
  const diffDays = Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
  const dateStr = new Date(parsed).toLocaleDateString();
  if (diffDays === 0) return `${dateStr} · ${pick("Today", "今日")}`;
  if (diffDays < 30) return `${dateStr} · ${pick(`${diffDays}d ago`, `${diffDays}日前`)}`;
  const months = Math.floor(diffDays / 30);
  if (months < 12) return `${dateStr} · ${pick(`${months}mo ago`, `${months}個月前`)}`;
  const years = Math.floor(months / 12);
  return `${dateStr} · ${pick(`${years}y ago`, `${years}年前`)}`;
}

interface CreatorProfileViewProps {
  kol: KolRecommendationV8 | KolRecommendationV6;
  runId: string | null;
  assumptions: { aov: number; margin: number; ctr: number; cvr: number; ltvMultiplier?: number };
  campaignContext?: {
    brandName?: string | null;
    keyword: string;
    goal: string;
    budgetHkd: number;
    productPriceHkd?: number | null;
  };
  isSelected: boolean;
  isInCompare: boolean;
  isInPipeline?: boolean;
  compareFull: boolean;
  onBack: () => void;
  onToggleSelect: () => void;
  onToggleCompare: () => void;
  onAddToPipeline?: () => void;
  onFindSimilar?: () => void;
  onUpgradeQuote: (creatorName: string, quoteHkd: number) => Promise<void>;
  onInsightUpdated: (creatorName: string, insight: KolRecommendationItem["ai_insight"]) => void;
}

export function CreatorProfileView({
  kol,
  runId,
  assumptions,
  campaignContext,
  isSelected,
  isInCompare,
  isInPipeline = false,
  compareFull,
  onBack,
  onToggleSelect,
  onToggleCompare,
  onAddToPipeline,
  onFindSimilar,
  onUpgradeQuote,
  onInsightUpdated,
}: CreatorProfileViewProps) {
  const { locale, pick } = useI18n();
  const toast = useToast();

  const [quoteInput, setQuoteInput] = useState(String(kol.quote_hkd));
  const [savingQuote, setSavingQuote] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [outreachTab, setOutreachTab] = useState<"invite" | "negotiate">("invite");
  const [outreachLang, setOutreachLang] = useState<OutreachLanguage>(
    locale === "zh-HK" ? "yue" : "en"
  );
  const [outreachChannel, setOutreachChannel] = useState<OutreachChannel>("dm");
  const [copiedOutreach, setCopiedOutreach] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);
  const [showAllVideos, setShowAllVideos] = useState(false);
  const [showBioSnippets, setShowBioSnippets] = useState(false);
  const [showScoreFactors, setShowScoreFactors] = useState(false);
  const [showProvenance, setShowProvenance] = useState(false);

  useEffect(() => {
    setQuoteInput(String(kol.quote_hkd));
    setAiError(null);
    setCopiedOutreach(false);
    setCopiedSha(false);
    setShowAllVideos(false);
    setShowBioSnippets(false);
    setShowScoreFactors(false);
    setShowProvenance(false);
  }, [kol.creator_name, kol.quote_hkd]);

  const intel = "intel" in kol ? kol.intel ?? null : null;
  const negotiationText = intel?.negotiation_script
    ? outreachLang === "yue"
      ? intel.negotiation_script.zh
      : intel.negotiation_script.en
    : "";

  const outreachDraft = useMemo(
    () =>
      buildOutreachDraft(
        {
          creatorName: kol.creator_name,
          platform: kol.platform,
          recentVideoTitle: kol.sample_title,
          recommendedFormat: kol.recommended_format,
          creatorQuoteHkd: kol.quote_hkd,
          brandName: campaignContext?.brandName,
          productKeyword: campaignContext?.keyword ?? "",
          productPriceHkd: campaignContext?.productPriceHkd ?? assumptions.aov,
          campaignGoal: campaignContext?.goal ?? "conversions",
          campaignBudgetHkd: campaignContext?.budgetHkd ?? 20000,
        },
        outreachLang,
        outreachChannel
      ),
    [kol, campaignContext, assumptions.aov, outreachLang, outreachChannel]
  );

  const handleCopyOutreach = async () => {
    const fullText =
      outreachTab === "negotiate"
        ? negotiationText
        : outreachChannel === "email"
          ? `Subject: ${outreachDraft.subject}\n\n${outreachDraft.body}`
          : outreachDraft.body;
    if (!fullText) return;
    const ok = await copyTextToClipboard(fullText);
    if (ok) {
      setCopiedOutreach(true);
      window.setTimeout(() => setCopiedOutreach(false), 2000);
      toast.success(
        outreachTab === "negotiate"
          ? pick(
              `Copied ${outreachLang === "yue" ? "Cantonese" : "English"} negotiation script`,
              `已複製${outreachLang === "yue" ? "廣東話" : "英文"}議價話術`
            )
          : pick(
              `Copied ${outreachLang === "yue" ? "Cantonese" : "English"} ${outreachChannel === "email" ? "Email" : "DM"} for ${kol.creator_name}`,
              `已複製 ${kol.creator_name} 嘅${outreachLang === "yue" ? "廣東話" : "英文"}${outreachChannel === "email" ? "電郵" : "私訊"}`
            )
      );
    } else {
      toast.error(pick("Clipboard unavailable", "無法存取剪貼簿"));
    }
  };

  const videos =
    kol.all_videos && kol.all_videos.length > 0
      ? kol.all_videos
      : [
          {
            title: kol.sample_title,
            url: kol.sample_url,
            views: kol.observed_views,
            published_at: kol.published_at,
          },
        ];

  const chartData = videos.map((v, idx) => ({
    name: `#${idx + 1}`,
    fullTitle: v.title,
    publishedAt: v.published_at || "—",
    views: v.views ?? 0,
    hasViews: v.views != null,
    url: v.url,
  }));
  const viewNums = videos
    .map((v) => v.views)
    .filter((n): n is number => typeof n === "number" && n > 0);
  const sortedViewNums = [...viewNums].sort((a, b) => a - b);
  const medianViews =
    sortedViewNums.length > 0 ? sortedViewNums[Math.floor(sortedViewNums.length / 2)] : null;
  const avgViews =
    viewNums.length > 0 ? Math.round(viewNums.reduce((a, b) => a + b, 0) / viewNums.length) : null;
  const peakViews = viewNums.length > 0 ? Math.max(...viewNums) : null;

  const ltvMult = assumptions.ltvMultiplier ?? 1.0;
  const estViews = Math.max(8000, kol.observed_views ?? medianViews ?? avgViews ?? 18000);
  const estClicks = estViews * assumptions.ctr;
  const estOrders = estClicks * assumptions.cvr;
  const estRevenue = estOrders * assumptions.aov * ltvMult;
  const grossProfit = estRevenue * assumptions.margin;
  const netProfit = grossProfit - kol.quote_hkd;
  const cpm = kol.quote_hkd > 0 ? (kol.quote_hkd / estViews) * 1000 : 0;
  const cpc = estClicks > 0 ? kol.quote_hkd / estClicks : 0;
  const roas = kol.quote_hkd > 0 ? estRevenue / kol.quote_hkd : 0;
  const paybackDays =
    grossProfit > 0 && kol.quote_hkd > 0 ? Math.ceil(kol.quote_hkd / (grossProfit / 30)) : null;

  const socialEntries = getSocialEntries(kol);
  const socialProfileList = Object.entries(kol.social_profiles ?? {});
  const hasLoginWall =
    kol.social_enrichment_status === "login_walled" ||
    socialProfileList.some(([, m]) => m.status === "login_walled");
  const { tone: freshnessTone, ageShort: ageLabel } = getFreshnessInfo(
    kol.freshness_status,
    kol.age_hours
  );
  const visibleVideos = showAllVideos ? videos : videos.slice(0, 6);

  const handleSaveQuote = async () => {
    const val = Number(quoteInput);
    if (!Number.isFinite(val) || val < 500) return;
    setSavingQuote(true);
    try {
      await onUpgradeQuote(kol.creator_name, Math.round(val));
      toast.success(
        pick("Confirmed rate locked", "已鎖定確認報價"),
        `${kol.creator_name} · HK$${Math.round(val).toLocaleString()}`
      );
    } finally {
      setSavingQuote(false);
    }
  };

  const handleTriggerCreatorAi = async () => {
    if (!runId || !kol.record_id) return;
    setRunningAi(true);
    setAiError(null);
    try {
      const res = await api.analyzeSingleCreator(runId, kol.record_id);
      if (res.status === "completed") {
        onInsightUpdated(kol.creator_name, {
          status: res.status,
          summary: res.summary,
          brand_fit_notes: res.brand_fit_notes,
          hk_relevance_score: res.hk_relevance_score,
          creator_style: res.creator_style,
          topics: res.topics,
          risk_flags: res.risk_flags,
        });
        toast.success(pick("Creator assessment ready", "已完成創作者品牌評估"));
      } else {
        setAiError(res.error_message || `Status: ${res.status}`);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : pick("Analysis failed", "分析失敗"));
    } finally {
      setRunningAi(false);
    }
  };

  const valueBadge =
    intel?.value_tier === "undervalued"
      ? {
          tone: "emerald" as const,
          label: pick(
            `Good Value (${intel.market_delta_pct != null ? `${intel.market_delta_pct}%` : "below market"})`,
            `抵買低估（${intel.market_delta_pct != null ? `${intel.market_delta_pct}%` : "低於市價"}）`
          ),
        }
      : intel?.value_tier === "overpriced"
        ? {
            tone: "amber" as const,
            label: pick(
              `Above Avg (${intel.market_delta_pct != null ? `+${intel.market_delta_pct}%` : "high"})`,
              `高於市價（${intel.market_delta_pct != null ? `+${intel.market_delta_pct}%` : "偏高"}）`
            ),
          }
        : intel?.value_tier === "fair"
          ? { tone: "blue" as const, label: pick("Fair Market Rate", "貼合市價") }
          : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Calm Refero Dossier Header (max 3 status badges) */}
      <div className="editorial-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="secondary" size="sm" onClick={onBack} className="rounded-full">
            <ArrowLeft className="h-3.5 w-3.5" />
            {pick("Back to Creators", "返回創作者名單")}
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-3xl tracking-tight text-[#141413]">
                {kol.creator_name}
              </h2>
              <Badge tone="blue">
                {kol.platform}
                {kol.creator_tier ? ` · ${kol.creator_tier.toUpperCase()}` : ""}
              </Badge>
              <Badge tone={kol.pricing_basis === "verified_track_b" ? "emerald" : "neutral"}>
                {kol.pricing_basis === "verified_track_b"
                  ? pick("Confirmed Rate", "已確認報價")
                  : pick("Estimated Rate", "市場估算價")}
              </Badge>
              {kol.brand_safety === "review_recommended" ? (
                <Badge tone="amber">
                  <ShieldAlert className="h-3 w-3" /> {pick("Needs Review", "建議留意")}
                </Badge>
              ) : (
                <Badge tone="emerald">
                  <ShieldCheck className="h-3 w-3" /> {pick("Brand Safe", "形象安全")}
                </Badge>
              )}
            </div>
            <p className="mt-1.5 text-xs text-[#6E6E73]">
              {kol.recommended_format} · {videos.length}{" "}
              {pick("recent posts reviewed", "條近期內容")}
              {ageLabel && (
                <>
                  {" "}
                  ·{" "}
                  {kol.freshness_status === "fresh"
                    ? pick(`Updated ${ageLabel} ago`, `${ageLabel}前更新`)
                    : pick(`Data age ${ageLabel}`, `數據距今 ${ageLabel}`)}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onFindSimilar && (
            <Button variant="secondary" size="sm" onClick={onFindSimilar} className="rounded-full">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              {pick("Similar", "相似創作者")}
            </Button>
          )}
          {onAddToPipeline && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onAddToPipeline}
              className={`rounded-full ${
                isInPipeline ? "border-emerald-300 bg-emerald-50 text-emerald-700" : ""
              }`}
            >
              {isInPipeline ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : null}
              {isInPipeline
                ? pick("In Outreach", "已入跟進名單")
                : pick("+ Save to Outreach", "+ 加入跟進名單")}
            </Button>
          )}
          <Button
            variant={isInCompare ? "primary" : "secondary"}
            size="sm"
            disabled={!isInCompare && compareFull}
            onClick={onToggleCompare}
            className="rounded-full"
          >
            <GitCompare className="h-3.5 w-3.5" />
            {isInCompare
              ? pick("In Compare", "已加入對比")
              : compareFull
                ? pick("Compare Full (3)", "對比已滿 (3)")
                : pick("Compare", "並排對比")}
          </Button>
          <Button
            variant={isSelected ? "secondary" : "primary"}
            size="sm"
            onClick={onToggleSelect}
            className="rounded-full"
          >
            {isSelected ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                {pick("Picked for Plan", "已選入預算")}
              </>
            ) : (
              pick("Pick for Plan", "選入合作預算")
            )}
          </Button>
        </div>
      </div>

      {/* Main 2-Column Spacious Layout: Past Content First (Left) vs Fair Price & Outreach (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (7/12): Past Videos & Posts Showcase + Channels */}
        <div className="space-y-6 lg:col-span-7">
          {/* HERO: Past Videos & Posts */}
          <Card className="editorial-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-[#141413]">
                  <Video className="h-4 w-4 text-blue-600" />
                  {pick("Past Videos & Posts", "過往發佈內容一覽")} ({videos.length})
                </h3>
                <p className="mt-0.5 text-xs text-[#6E6E73]">
                  {pick(
                    "Inspect recent titles, publishing cadence, and real view counts before reaching out.",
                    "先睇創作者實際拍過咩內容同瀏覽走勢，再決定係咪啱你品牌。"
                  )}
                </p>
              </div>
              {videos.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllVideos((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-1 text-xs font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
                >
                  {showAllVideos
                    ? pick("Show Top 6", "只顯示前 6 條")
                    : pick(`Show All ${videos.length}`, `查看全部 ${videos.length} 條`)}
                </button>
              )}
            </div>

            {/* Key Reach Metrics */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="editorial-inset px-3.5 py-2.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Typical Views", "一般觀看數")}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#141413]">
                  {medianViews != null ? medianViews.toLocaleString() : "—"}
                </div>
              </div>
              <div className="editorial-inset px-3.5 py-2.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Average", "平均觀看")}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#141413]">
                  {avgViews != null ? avgViews.toLocaleString() : "—"}
                </div>
              </div>
              <div className="editorial-inset px-3.5 py-2.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Top Video", "最高觀看")}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-blue-700">
                  {peakViews != null ? peakViews.toLocaleString() : "—"}
                </div>
              </div>
              <div className="editorial-inset px-3.5 py-2.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Daily Traction", "日均增長")}</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#141413]">
                  {intel?.views_per_day != null
                    ? `${Math.round(intel.views_per_day).toLocaleString()}/d`
                    : "—"}
                </div>
              </div>
            </div>

            {/* Clean Past Content Rows */}
            <div className="divide-y divide-[#E7E5E0] rounded-2xl border border-[#E7E5E0] bg-white px-4">
              {visibleVideos.map((v, idx) => (
                <div
                  key={`${v.url}-${idx}`}
                  className="flex items-center justify-between gap-4 py-3 text-xs"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 shrink-0 rounded-md bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] text-[#6E6E73]">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <a
                        href={v.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-full items-center gap-1.5 font-medium text-[#141413] hover:text-blue-600"
                      >
                        <span className="truncate">{v.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                      <div className="text-[11px] text-[#6E6E73]">
                        {formatVideoDateLabel(v.published_at, pick)}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono font-semibold text-[#141413]">
                    {v.views != null ? (
                      <>
                        {v.views.toLocaleString()}{" "}
                        <span className="font-sans text-[10px] font-normal text-[#6E6E73]">
                          {pick("views", "次")}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* View Trend Chart */}
            {viewNums.length === 0 ? (
              <div className="flex h-36 items-center justify-center rounded-2xl border border-dashed border-[#E7E5E0] bg-[#FAF9F5] px-4 text-center text-xs text-[#6E6E73]">
                {pick(
                  "No public view counts available for these posts (shown honestly as —).",
                  "呢批公開貼文未顯示觀看次數（系統以 — 如實顯示，絕不推估偽造）。"
                )}
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#52524E]">
                  <TrendingUp className="h-3.5 w-3.5 text-blue-600" />
                  {pick("View Consistency Across Recent Posts", "近期作品觀看穩定度分佈")}
                </div>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 12, right: 52, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6E6E73" }} />
                      <YAxis
                        width={44}
                        tick={{ fontSize: 11, fill: "#6E6E73" }}
                        tickFormatter={(v: number) =>
                          v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(val: unknown) => [
                          Number(val).toLocaleString(),
                          pick("Views", "觀看次數"),
                        ]}
                        labelFormatter={(_, payload) => {
                          const row = payload?.[0]?.payload;
                          if (!row) return "";
                          return `${String(row.fullTitle ?? "")} (${String(row.publishedAt ?? "—")})`;
                        }}
                      />
                      {avgViews !== null && avgViews > 0 && (
                        <ReferenceLine
                          y={avgViews}
                          stroke="#F59E0B"
                          strokeDasharray="4 4"
                          label={{
                            value: pick("Avg", "平均"),
                            position: "right",
                            fill: "#D97706",
                            fontSize: 11,
                            fontWeight: 600,
                            dx: 4,
                          }}
                        />
                      )}
                      <Bar dataKey="views" fill="#141413" radius={[8, 8, 0, 0]} maxBarSize={42} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </Card>

          {/* Cross-Platform Channels & Business Contact */}
          <Card className="editorial-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                <Globe className="h-4 w-4 text-blue-600" />
                {pick("Channels & Business Contact", "社交頻道與商務聯絡")}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {socialEntries.map(([key, url]) => {
                  const meta = SOCIAL_META[key] ?? {
                    label: key.toUpperCase(),
                    color: "border-black/10 bg-black/[0.04] text-[#141413] hover:bg-black/[0.08]",
                  };
                  return (
                    <a
                      key={key}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${meta.color}`}
                    >
                      {meta.label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  );
                })}
                <a
                  href={kol.sample_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                >
                  {pick("Latest Post", "最新代表作")}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            {kol.contact_emails && kol.contact_emails.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {kol.contact_emails.map((email) => (
                  <div
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <a href={`mailto:${email}`} className="truncate font-mono text-blue-700 hover:underline">
                        {email}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(email).then((ok) => {
                          if (ok) toast.success(pick(`Copied ${email}`, `已複製 ${email}`));
                        });
                      }}
                      className="shrink-0 rounded-full border border-[#E7E5E0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#141413] hover:bg-black/[0.04] cursor-pointer"
                    >
                      {pick("Copy", "複製")}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6E6E73]">
                {pick(
                  "No public business email listed (—). Use the ready-to-send DM template on the right.",
                  "公開簡介未有列出商務電郵（—），可直接用右方一鍵 DM 範本邀約。"
                )}
              </p>
            )}

            {hasLoginWall && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-900">
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>
                  {pick(
                    "Private profile — some social bio fields require login, so unverified stats remain —.",
                    "部分社交平台（Meta/X）設有登入限制，未開放數據以 — 如實留空，系統不作猜測。"
                  )}
                </span>
              </div>
            )}

            {socialProfileList.length > 0 && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowBioSnippets((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-1 text-xs font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
                >
                  {showBioSnippets ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  {showBioSnippets
                    ? pick(`Hide Channel Bios (${socialProfileList.length})`, `收起頻道簡介 (${socialProfileList.length})`)
                    : pick(`Show Channel Bios (${socialProfileList.length})`, `查看各平台簡介 (${socialProfileList.length})`)}
                </button>
                {showBioSnippets && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {socialProfileList.map(([plat, meta]) => (
                      <div key={plat} className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold uppercase text-[#141413]">{plat}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              meta.status === "public_metadata"
                                ? "bg-emerald-50 text-emerald-700"
                                : meta.status === "login_walled"
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {meta.status === "public_metadata"
                              ? pick("Public Bio", "公開簡介")
                              : meta.status === "login_walled"
                                ? pick("Private", "需登入查看")
                                : pick("Linked", "已連結")}
                          </span>
                        </div>
                        {meta.snippet && (
                          <p className="mt-1.5 line-clamp-2 text-[11px] text-[#6E6E73]">{meta.snippet}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* RIGHT COLUMN (5/12): Fair-Price Check + Outreach/Negotiation Tabs + Brand Fit */}
        <div className="space-y-6 lg:col-span-5">
          {/* Card 1: Is This Price Fair? & Campaign Return */}
          <Card className="editorial-card p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#141413]">
                  {pick("Price Fairness & Forecast", "報價合理度與推廣回報")}
                </h3>
                <p className="mt-0.5 text-xs text-[#6E6E73]">
                  {pick("Based on avg order", "按客單價")} HK${assumptions.aov} ·{" "}
                  {pick("margin", "毛利")} {Math.round(assumptions.margin * 100)}%
                  {ltvMult > 1 ? ` · ${ltvMult.toFixed(1)}× ${pick("repeat", "複購")}` : ""}
                </p>
              </div>
              {valueBadge && <Badge tone={valueBadge.tone}>{valueBadge.label}</Badge>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="editorial-inset p-3.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Est. Collaboration Fee", "預計合作報價")}</div>
                <div className="mt-1 font-mono text-base font-bold text-[#141413]">
                  HK${kol.quote_hkd.toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                  {intel?.fair_value_min_hkd != null && intel?.fair_value_max_hkd != null
                    ? pick(
                        `Fair range: HK$${intel.fair_value_min_hkd.toLocaleString()}–$${intel.fair_value_max_hkd.toLocaleString()}`,
                        `市價合理區間：HK$${intel.fair_value_min_hkd.toLocaleString()}–$${intel.fair_value_max_hkd.toLocaleString()}`
                      )
                    : pick(
                        `Cost / 1K views: HK$${Math.round(intel?.creator_cpm_hkd ?? cpm)}`,
                        `每千次觀看成本：HK$${Math.round(intel?.creator_cpm_hkd ?? cpm)}`
                      )}
                </div>
              </div>

              <div className="editorial-inset p-3.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Cost Efficiency", "流量性價比")}</div>
                <div className="mt-1 font-mono text-base font-bold text-[#141413]">
                  HK${Math.round(intel?.creator_cpm_hkd ?? cpm)}
                  <span className="font-sans text-[11px] font-normal text-[#6E6E73]"> / 1K</span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                  {pick(`~HK$${cpc.toFixed(1)} per click · HK ${Math.round(kol.hk_audience_share * 100)}%`, `每次點擊約 HK$${cpc.toFixed(1)} · 本地受眾 ${Math.round(kol.hk_audience_share * 100)}%`)}
                </div>
              </div>

              <div className="editorial-inset p-3.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("Est. Clicks & Orders", "預計點擊與訂單")}</div>
                <div className="mt-1 font-mono text-base font-bold text-blue-700">
                  {Math.round(estClicks).toLocaleString()} · {estOrders.toFixed(1)}{" "}
                  <span className="font-sans text-[11px] font-normal">{pick("orders", "單")}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                  {pick(`Est. revenue HK$${Math.round(estRevenue).toLocaleString()}`, `預計營業額 HK$${Math.round(estRevenue).toLocaleString()}`)}
                </div>
              </div>

              <div className="editorial-inset p-3.5">
                <div className="text-[11px] text-[#6E6E73]">{pick("First-Order Return", "首輪回報")}</div>
                <div
                  className={`mt-1 font-mono text-base font-bold ${
                    netProfit >= 0 ? "text-emerald-600" : "text-[#141413]"
                  }`}
                >
                  {roas.toFixed(2)}×{" "}
                  <span className="font-sans text-[11px] font-normal text-[#6E6E73]">
                    {pick("return", "回報率")}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-[#6E6E73]">
                  {paybackDays
                    ? pick(`Est. payback ~${paybackDays}d`, `預計約 ${paybackDays} 日回本`)
                    : pick("Build repeat orders for payback", "需靠複購或品牌曝光攤平")}
                </div>
              </div>
            </div>

            {intel && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] px-3.5 py-2.5 text-xs">
                <span className="text-[#52524E]">
                  {pick("Sponsored ratio in recent posts:", "近期貼文廣告比例：")}{" "}
                  <strong className="font-mono text-[#141413]">
                    {intel.ad_saturation_pct}%
                  </strong>
                </span>
                {intel.detected_brands.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {intel.detected_brands.slice(0, 3).map((b) => (
                      <span
                        key={b}
                        className="rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] text-[#52524E]"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] text-emerald-700">
                    {pick("Clean organic feed", "低廣告干擾")}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 border-t border-[#E7E5E0] pt-3">
              <input
                type="number"
                min={500}
                step={1}
                value={quoteInput}
                onChange={(e) => setQuoteInput(e.target.value)}
                className="h-9 flex-1 rounded-xl border border-[#E7E5E0] bg-white px-3 font-mono text-xs"
                placeholder={pick("Confirmed quote (HK$)", "輸入已確認合作報價 (HK$)")}
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={savingQuote}
                onClick={handleSaveQuote}
                className="rounded-full"
              >
                {savingQuote ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {savingQuote ? pick("Locking…", "鎖定中…") : pick("Lock Firm Quote", "鎖定確認報價")}
              </Button>
            </div>
          </Card>

          {/* Card 2: Tabbed 1-Click Outreach & Fair-Rate Negotiation Kit */}
          <Card className="editorial-card p-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-[#E7E5E0] bg-[#FAF9F5] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setOutreachTab("invite")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                    outreachTab === "invite"
                      ? "bg-[#141413] text-white shadow-xs"
                      : "text-[#6E6E73] hover:text-[#141413]"
                  }`}
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {pick("Outreach Invite", "合作邀約範本")}
                </button>
                <button
                  type="button"
                  onClick={() => setOutreachTab("negotiate")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition cursor-pointer ${
                    outreachTab === "negotiate"
                      ? "bg-[#141413] text-white shadow-xs"
                      : "text-[#6E6E73] hover:text-[#141413]"
                  }`}
                >
                  <Handshake className="h-3.5 w-3.5" />
                  {pick("Negotiation Script", "議價話術")}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-full border border-[#E7E5E0] bg-[#FAF9F5] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setOutreachLang("yue")}
                    className={`rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer ${
                      outreachLang === "yue"
                        ? "bg-[#141413] text-white"
                        : "text-[#6E6E73] hover:text-[#141413]"
                    }`}
                  >
                    粵語
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutreachLang("en")}
                    className={`rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer ${
                      outreachLang === "en"
                        ? "bg-[#141413] text-white"
                        : "text-[#6E6E73] hover:text-[#141413]"
                    }`}
                  >
                    EN
                  </button>
                </div>
                {outreachTab === "invite" && (
                  <div className="inline-flex rounded-full border border-[#E7E5E0] bg-[#FAF9F5] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOutreachChannel("dm")}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer ${
                        outreachChannel === "dm"
                          ? "bg-[#141413] text-white"
                          : "text-[#6E6E73] hover:text-[#141413]"
                      }`}
                    >
                      DM
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutreachChannel("email")}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer ${
                        outreachChannel === "email"
                          ? "bg-[#141413] text-white"
                          : "text-[#6E6E73] hover:text-[#141413]"
                      }`}
                    >
                      Email
                    </button>
                  </div>
                )}
              </div>
            </div>

            {outreachTab === "invite" && outreachChannel === "email" && (
              <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-1.5 text-[11px] text-[#52525B]">
                <span className="font-semibold text-[#141413]">{pick("Subject:", "主旨：")}</span>{" "}
                {outreachDraft.subject}
              </div>
            )}

            <textarea
              readOnly
              rows={outreachTab === "invite" && outreachChannel === "email" ? 7 : 5}
              value={
                outreachTab === "negotiate"
                  ? negotiationText ||
                    pick(
                      "Not enough public peer pricing data yet to generate a benchmark script (—).",
                      "此類別暫未有足夠同類創作者作市價參考（—），建議先直接用邀約範本問價。"
                    )
                  : outreachDraft.body
              }
              className="w-full rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 text-xs leading-relaxed text-[#141413] focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#6E6E73]">
                {outreachTab === "negotiate"
                  ? pick(
                      "Uses observed views & cohort market rate",
                      "根據創作者近期觀看表現與同類市價自動生成"
                    )
                  : pick(
                      "Pre-filled with recent video, product & budget",
                      "已自動帶入近期作品標題、產品定價同目標"
                    )}
              </span>
              <Button
                size="sm"
                disabled={outreachTab === "negotiate" && !negotiationText}
                onClick={() => void handleCopyOutreach()}
                className="rounded-full bg-[#141413] text-white hover:bg-[#272725]"
              >
                {copiedOutreach ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedOutreach
                  ? pick("Copied!", "已複製")
                  : outreachTab === "negotiate"
                    ? pick("Copy Script", "複製議價話術")
                    : pick(
                        `Copy ${outreachChannel === "email" ? "Email" : "DM"}`,
                        `複製${outreachChannel === "email" ? "電郵" : "私訊"}`
                      )}
              </Button>
            </div>
          </Card>

          {/* Card 3: Brand Fit & Safety */}
          <Card className="editorial-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#141413]">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                {pick("Brand Fit & Content Style", "品牌契合與內容風格評估")}
              </h3>
              {runId && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={runningAi}
                  onClick={handleTriggerCreatorAi}
                  className="rounded-full"
                >
                  {runningAi ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {pick("Analyzing…", "分析中…")}
                    </>
                  ) : kol.ai_insight ? (
                    pick("Refresh Assessment", "重新評估")
                  ) : (
                    pick("Assess Fit", "即時評估契合度")
                  )}
                </Button>
              )}
            </div>

            {aiError && (
              <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <div>
                  <span className="font-semibold">
                    {classifyAccessWall(aiError) === "llm_offline"
                      ? pick("Offline Scoring Mode · ", "離線評估模式 · ")
                      : ""}
                  </span>
                  <span>{aiError}</span>
                  <div className="mt-0.5 text-[11px] text-amber-800">
                    {pick(
                      "View metrics and fair-rate checks remain live; unverified AI fields remain —.",
                      "觀看統計與市價對比照常顯示，未完成之 AI 評分會如實顯示 —。"
                    )}
                  </div>
                </div>
              </div>
            )}

            {runningAi ? (
              <div className="mt-3 space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5">
                <div className="text-[11px] font-medium text-[#141413]">
                  {pick("Reviewing content themes & brand safety…", "正在分析內容主題與品牌安全…")}
                </div>
                <ShimmerBlock className="h-3 w-3/4 rounded-full" />
                <ShimmerBlock className="h-3 w-full rounded-full" />
                <ShimmerBlock className="h-12 w-full rounded-xl" />
              </div>
            ) : kol.ai_insight ? (
              <div className="mt-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {kol.ai_insight.hk_relevance_score != null && (
                    <Badge tone="blue">
                      {pick("HK Audience Match", "香港受眾契合")} {kol.ai_insight.hk_relevance_score}/100
                    </Badge>
                  )}
                  {kol.ai_insight.creator_style && (
                    <Badge tone="neutral">{kol.ai_insight.creator_style}</Badge>
                  )}
                </div>
                {kol.ai_insight.summary && (
                  <p className="leading-relaxed text-[#141413]">{kol.ai_insight.summary}</p>
                )}
                {kol.ai_insight.brand_fit_notes && (
                  <div className="rounded-2xl bg-[#FAF9F5] p-3 text-[#141413]">
                    {kol.ai_insight.brand_fit_notes}
                  </div>
                )}
                {kol.ai_insight.topics?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {kol.ai_insight.topics.map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-[#E7E5E0] bg-white px-2.5 py-0.5 text-[11px] text-[#141413]"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
                <div className="rounded-2xl border border-[#E7E5E0] bg-white p-3">
                  {kol.ai_insight.risk_flags?.length > 0 ? (
                    <ul className="list-disc pl-4 text-amber-700">
                      {kol.ai_insight.risk_flags.map((rf) => (
                        <li key={rf}>{rf}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-emerald-700">
                      {pick("No brand safety flags detected.", "無發現爭議或品牌安全風險標記。")}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-[#6E6E73]">
                {pick(
                  "Click 'Assess Fit' to summarize this creator's content tone and brand safety for your brief.",
                  "點擊右上角「即時評估契合度」，快速總結創作者風格同合作注意事項。"
                )}
              </p>
            )}
          </Card>
        </div>
      </div>

      {/* Bottom Collapsed Accordion: Data Verification, Channel Consistency & Technical Proof */}
      <Card className="editorial-card p-5">
        <button
          type="button"
          onClick={() => setShowProvenance((v) => !v)}
          className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <Award className="h-4 w-4 text-[#52524E]" />
            <span className="font-semibold text-[#141413]">
              {pick("Data Verification & Channel Consistency", "數據核實憑證與頻道穩定度詳情")}
            </span>
            {kol.aqs_score != null && (
              <Badge tone={kol.aqs_score >= 80 ? "emerald" : kol.aqs_score >= 65 ? "blue" : "amber"}>
                {pick(`Channel Score ${kol.aqs_score}`, `頻道穩定評分 ${kol.aqs_score}`)}
              </Badge>
            )}
            {kol.freshness_status && (
              <Badge tone={freshnessTone}>
                {kol.freshness_status === "fresh"
                  ? pick(`Verified Fresh${ageLabel ? ` · ${ageLabel}` : ""}`, `最新核實${ageLabel ? ` · ${ageLabel}` : ""}`)
                  : kol.freshness_status === "aging"
                    ? pick(`Aging${ageLabel ? ` · ${ageLabel}` : ""}`, `稍舊${ageLabel ? ` · ${ageLabel}` : ""}`)
                    : pick(`Stale${ageLabel ? ` · ${ageLabel}` : ""}`, `需更新${ageLabel ? ` · ${ageLabel}` : ""}`)}
              </Badge>
            )}
          </div>
          {showProvenance ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#6E6E73]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#6E6E73]" />
          )}
        </button>

        {showProvenance && (
          <div className="mt-4 grid gap-4 border-t border-[#E7E5E0] pt-4 lg:grid-cols-12">
            {/* Audience Consistency Score Details */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
                  <Info className="h-3.5 w-3.5 text-blue-600" />
                  {pick("Channel Consistency Breakdown", "頻道穩定度與更新頻率指標")}
                </div>
                {kol.view_volatility && (
                  <Badge
                    tone={
                      kol.view_volatility === "steady"
                        ? "emerald"
                        : kol.view_volatility === "viral_spike"
                          ? "amber"
                          : "neutral"
                    }
                  >
                    {kol.view_volatility === "steady"
                      ? pick("Steady Views", "觀看表現穩定")
                      : kol.view_volatility === "viral_spike"
                        ? pick("Viral Spike Variance", "單片爆紅波動")
                        : kol.view_volatility === "moderate"
                          ? pick("Moderate Variance", "中度波動")
                          : pick("Limited Sample", "樣本較少")}
                  </Badge>
                )}
              </div>
              {kol.aqs_factors && kol.aqs_factors.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowScoreFactors((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2.5 py-1 text-[11px] font-medium text-[#52524E] hover:text-[#141413] cursor-pointer"
                  >
                    {showScoreFactors
                      ? pick("Hide audit factors", "收起評分因子")
                      : pick(`View ${kol.aqs_factors.length} audit factors`, `查看 ${kol.aqs_factors.length} 項評分因子`)}
                  </button>
                  {showScoreFactors && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {kol.aqs_factors.map((f) => (
                        <span
                          key={f}
                          className="rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2.5 py-1 text-[11px] text-[#52525B]"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Cryptographic SHA-256 Capture Proof */}
            <div className="space-y-2 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5 text-xs lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#141413]">
                  {pick("Capture Snapshot Proof", "公開擷取存證雜湊")}
                </span>
                {kol.captured_at && (
                  <span className="text-[11px] text-[#6E6E73]">
                    {new Date(kol.captured_at).toLocaleString()}
                  </span>
                )}
              </div>
              {intel?.provenance_sha256 ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E7E5E0] bg-white px-3 py-1.5">
                  <code className="truncate font-mono text-[11px] text-[#52524E]">
                    SHA-256: {intel.provenance_sha256}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(intel.provenance_sha256!).then((ok) => {
                        if (ok) {
                          setCopiedSha(true);
                          window.setTimeout(() => setCopiedSha(false), 1800);
                          toast.success(pick("Copied verification hash", "已複製存證雜湊"));
                        }
                      });
                    }}
                    className="shrink-0 rounded-full border border-[#E7E5E0] px-2 py-0.5 text-[10px] font-medium text-[#141413] hover:bg-[#FAF9F5] cursor-pointer"
                  >
                    {copiedSha ? pick("Copied", "已複製") : pick("Copy", "複製")}
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-[#6E6E73]">
                  {pick(
                    "Deterministic verification metadata recorded for this profile.",
                    "已記錄此次公開搜尋之來源與時間戳存證。"
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </Card>
    </motion.div>
  );
}

interface KolCompareModalProps {
  open: boolean;
  kols: (KolRecommendationV8 | KolRecommendationItem)[];
  assumptions: { aov: number; margin: number; ctr: number; cvr: number; ltvMultiplier?: number };
  onRemove: (creatorName: string) => void;
  onClose: () => void;
}

export function KolCompareModal({
  open,
  kols,
  assumptions,
  onRemove,
  onClose,
}: KolCompareModalProps) {
  const { pick } = useI18n();
  if (!open || kols.length === 0) return null;

  const ltvMult = assumptions.ltvMultiplier ?? 1.0;
  const computed = kols.map((k) => {
    const views = Math.max(8000, k.observed_views ?? 18000);
    const clicks = views * assumptions.ctr;
    const orders = clicks * assumptions.cvr;
    const rev = orders * assumptions.aov * ltvMult;
    const gross = rev * assumptions.margin;
    const intel = "intel" in k ? k.intel ?? null : null;
    const cpm =
      intel?.creator_cpm_hkd != null
        ? intel.creator_cpm_hkd
        : k.quote_hkd > 0
          ? (k.quote_hkd / views) * 1000
          : 99999;
    const paybackDays = gross > 0 ? Math.ceil(k.quote_hkd / (gross / 30)) : 999;
    return {
      kol: k,
      intel,
      views,
      cpm,
      paybackDays,
      roas: k.quote_hkd > 0 ? rev / k.quote_hkd : 0,
    };
  });

  const minQuote = Math.min(...kols.map((k) => k.quote_hkd));
  const observedValues = kols
    .map((k) => k.observed_views)
    .filter((v): v is number => v != null && v > 0);
  const maxObservedViews = observedValues.length > 0 ? Math.max(...observedValues) : null;
  const minCpm = Math.min(...computed.map((c) => c.cpm));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-3xl border border-[#E7E5E0] bg-white p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 font-editorial text-2xl text-[#141413]">
              <GitCompare className="h-4 w-4 text-blue-600" />
              {pick("Side-by-Side Creator Comparison", "創作者並排比較")} ({kols.length}/3)
            </h3>
            <p className="text-xs text-[#6E6E73]">
              {pick(
                `Compare cost, recent video topics, and value at HK$${assumptions.aov} avg order`,
                `按客單價 HK$${assumptions.aov} 比較報價、過往影片主題同性價比`
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#6E6E73] hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E7E5E0] text-[#6E6E73]">
                <th className="py-2.5 pr-4 font-medium">{pick("Decision Factor", "比較項目")}</th>
                {computed.map(({ kol }) => (
                  <th
                    key={kol.creator_name}
                    className="min-w-[200px] px-3 py-2.5 font-semibold text-[#141413]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">{kol.creator_name}</span>
                      <button
                        type="button"
                        onClick={() => onRemove(kol.creator_name)}
                        className="rounded-full p-0.5 text-[#6E6E73] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title={pick("Remove", "移除")}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5E0]">
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73]">
                  {pick("Platform & Tier", "平台 / 規模")}
                </td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-3">
                    <Badge tone="blue">{kol.platform}</Badge>
                    {kol.creator_tier && (
                      <span className="ml-1.5 text-[11px] uppercase text-[#6E6E73]">
                        {kol.creator_tier}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73]">
                  {pick("Est. Fee", "預計報價")}
                </td>
                {computed.map(({ kol }) => {
                  const isLowestFee = kol.quote_hkd === minQuote;
                  return (
                    <td key={kol.creator_name} className="px-3 py-3 font-mono font-semibold">
                      <span className={isLowestFee ? "text-emerald-600" : "text-[#141413]"}>
                        HK${kol.quote_hkd.toLocaleString()}
                      </span>
                      {isLowestFee && (
                        <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-sans text-[10px] font-medium text-emerald-700">
                          {pick("Lowest Fee", "預算最省")}
                        </span>
                      )}
                      <div className="font-sans text-[10px] font-normal text-[#6E6E73]">
                        {kol.pricing_basis === "verified_track_b"
                          ? pick("Confirmed Rate", "已確認報價")
                          : pick("Estimated Rate", "市場估算")}
                      </div>
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73]">
                  {pick("Typical Views", "近期觀看數")}
                </td>
                {computed.map(({ kol }) => {
                  const obs = kol.observed_views;
                  const isTop = obs != null && maxObservedViews != null && obs === maxObservedViews;
                  return (
                    <td key={kol.creator_name} className="px-3 py-3 font-mono">
                      <span className={isTop ? "font-bold text-emerald-600" : "text-[#141413]"}>
                        {obs != null ? obs.toLocaleString() : "—"}
                      </span>
                      {isTop && (
                        <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-sans text-[10px] text-emerald-700">
                          {pick("Highest Reach", "觸及最高")}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73]">
                  {pick("Cost / 1K Views", "每千次觀看成本")}
                </td>
                {computed.map(({ kol, cpm, intel }) => (
                  <td key={kol.creator_name} className="px-3 py-3 font-mono">
                    <span className={cpm === minCpm ? "font-bold text-emerald-600" : ""}>
                      {cpm < 99999 ? `HK$${Math.round(cpm)}` : "—"}
                    </span>
                    {cpm === minCpm && (
                      <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-sans text-[10px] text-emerald-700">
                        {pick("Best Value", "最具性價比")}
                      </span>
                    )}
                    {intel?.value_tier === "undervalued" && (
                      <div className="font-sans text-[10px] text-emerald-700">
                        {pick("Below market avg", "低於同類市價")}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73] align-top">
                  {pick("Recent Content", "近期作品風格")}
                </td>
                {computed.map(({ kol }) => {
                  const items =
                    kol.all_videos && kol.all_videos.length > 0
                      ? kol.all_videos.slice(0, 2)
                      : [{ title: kol.sample_title, url: kol.sample_url, views: kol.observed_views }];
                  return (
                    <td key={kol.creator_name} className="px-3 py-3 align-top">
                      <ul className="space-y-1.5">
                        {items.map((v, i) => (
                          <li key={`${v.url}-${i}`} className="text-[11px] leading-snug text-[#141413]">
                            <a
                              href={v.url}
                              target="_blank"
                              rel="noreferrer"
                              className="line-clamp-1 font-medium hover:text-blue-600"
                            >
                              • {v.title}
                            </a>
                            <span className="font-mono text-[10px] text-[#6E6E73]">
                              {v.views != null ? `${v.views.toLocaleString()} views` : "—"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73]">
                  {pick("Est. Return", "預計推廣回報")}
                </td>
                {computed.map(({ kol, roas, paybackDays }) => (
                  <td key={kol.creator_name} className="px-3 py-3 font-mono">
                    <span className="font-semibold text-[#141413]">{roas.toFixed(2)}×</span>{" "}
                    <span className="text-[#6E6E73]">
                      ({paybackDays < 999 ? `${paybackDays}d` : pick("brand + repeat", "曝光＋複購")})
                    </span>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-[#6E6E73]">
                  {pick("Brand Safety", "品牌安全")}
                </td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-3">
                    {kol.brand_safety === "review_recommended" ? (
                      <Badge tone="amber">{pick("Needs Review", "建議留意")}</Badge>
                    ) : (
                      <Badge tone="emerald">{pick("Brand Safe", "安全")}</Badge>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
