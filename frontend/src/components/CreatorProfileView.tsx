import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  GitCompare,
  Globe,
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

interface CreatorProfileViewProps {
  kol: KolRecommendationV6;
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
  const [outreachLang, setOutreachLang] = useState<OutreachLanguage>(
    locale === "zh-HK" ? "yue" : "en"
  );
  const [outreachChannel, setOutreachChannel] = useState<OutreachChannel>("dm");
  const [copiedOutreach, setCopiedOutreach] = useState(false);
  const [showAllVideos, setShowAllVideos] = useState(false);
  const [showBioSnippets, setShowBioSnippets] = useState(false);

  useEffect(() => {
    setQuoteInput(String(kol.quote_hkd));
    setAiError(null);
    setCopiedOutreach(false);
    setShowAllVideos(false);
    setShowBioSnippets(false);
  }, [kol.creator_name, kol.quote_hkd]);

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
          productKeyword: campaignContext?.keyword || kol.sample_title || "HK Campaign",
          productPriceHkd: campaignContext?.productPriceHkd ?? assumptions.aov,
          campaignGoal: campaignContext?.goal || "conversions",
          campaignBudgetHkd: campaignContext?.budgetHkd ?? 20000,
        },
        outreachLang,
        outreachChannel
      ),
    [kol, campaignContext, assumptions.aov, outreachLang, outreachChannel]
  );

  const handleCopyOutreach = async () => {
    const fullText =
      outreachChannel === "email"
        ? `Subject: ${outreachDraft.subject}\n\n${outreachDraft.body}`
        : outreachDraft.body;
    const ok = await copyTextToClipboard(fullText);
    if (ok) {
      setCopiedOutreach(true);
      window.setTimeout(() => setCopiedOutreach(false), 2000);
      toast.success(
        pick(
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
  const visibleVideos = showAllVideos ? videos : videos.slice(0, 5);

  const handleSaveQuote = async () => {
    const val = Number(quoteInput);
    if (!Number.isFinite(val) || val < 500) return;
    setSavingQuote(true);
    try {
      await onUpgradeQuote(kol.creator_name, Math.round(val));
      toast.success(
        pick("Verified quote updated", "已更新核實報價"),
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
        toast.success(pick("Creator AI analysis ready", "已完成創作者 AI 深度分析"));
      } else {
        setAiError(res.error_message || `Status: ${res.status}`);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : pick("AI analysis failed", "AI 分析失敗"));
    } finally {
      setRunningAi(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="editorial-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-3.5">
          <Button variant="secondary" size="sm" onClick={onBack} className="rounded-full">
            <ArrowLeft className="h-3.5 w-3.5" />
            {pick("Back to Discovery", "返回創作者探索")}
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-2xl tracking-tight text-[#141413]">
                {kol.creator_name}
              </h2>
              <Badge tone="blue">{kol.platform}</Badge>
              {kol.creator_tier && (
                <Badge tone="neutral">{kol.creator_tier.toUpperCase()} Tier</Badge>
              )}
              <Badge tone={kol.pricing_basis === "verified_track_b" ? "emerald" : "neutral"}>
                {kol.pricing_basis === "verified_track_b"
                  ? pick("Verified Quote", "核實報價")
                  : pick("Market Estimate", "市場估算")}
              </Badge>
              {kol.brand_safety === "review_recommended" ? (
                <Badge tone="amber">
                  <ShieldAlert className="h-3 w-3" /> {pick("Review Flag", "建議覆核")}
                </Badge>
              ) : (
                <Badge tone="emerald">
                  <ShieldCheck className="h-3 w-3" /> {pick("Brand Safe", "低風險")}
                </Badge>
              )}
              {kol.freshness_status && (
                <Badge tone={freshnessTone}>
                  {kol.freshness_status === "fresh"
                    ? pick(`Fresh${ageLabel ? ` · ${ageLabel}` : ""}`, `最新${ageLabel ? ` · ${ageLabel}` : ""}`)
                    : kol.freshness_status === "aging"
                      ? pick(`Aging${ageLabel ? ` · ${ageLabel}` : ""}`, `稍舊${ageLabel ? ` · ${ageLabel}` : ""}`)
                      : pick(`Stale${ageLabel ? ` · ${ageLabel}` : ""}`, `過時${ageLabel ? ` · ${ageLabel}` : ""}`)}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-[#6E6E73]">
              {kol.recommended_format} · {videos.length} {pick("videos captured", "條已擷取影片")}
              {kol.captured_at && (
                <> · {pick("Captured", "擷取於")} {new Date(kol.captured_at).toLocaleDateString()}</>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onFindSimilar && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onFindSimilar}
              className="rounded-full"
            >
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
              {isInPipeline ? pick("In CRM Pipeline", "已入 CRM 跟進") : pick("+ CRM Pipeline", "+ 加入 CRM")}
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
                : pick("Compare", "PK 對比")}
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
                {pick("In Plan", "已選入企劃")}
              </>
            ) : (
              pick("Add to Plan", "加入預算企劃")
            )}
          </Button>
        </div>
      </div>

      {/* Deterministic AQS Authenticity & Public Contact Strip */}
      {(kol.aqs_score != null || (kol.contact_emails && kol.contact_emails.length > 0)) && (
        <div className="grid gap-4 lg:grid-cols-12">
          {kol.aqs_score != null && (
            <Card className="editorial-card p-5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-full border-2 font-mono ${
                      kol.aqs_score >= 80
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                        : kol.aqs_score >= 65
                          ? "border-blue-500 bg-blue-50 text-blue-700"
                          : kol.aqs_score >= 50
                            ? "border-amber-500 bg-amber-50 text-amber-700"
                            : "border-rose-500 bg-rose-50 text-rose-700"
                    }`}
                  >
                    <span className="text-sm font-bold leading-none">{kol.aqs_score}</span>
                    <span className="text-[9px] font-semibold">
                      {kol.aqs_grade ?? "—"}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#141413]">
                      {pick(
                        "Audience Quality & Consistency Score (AQS)",
                        "受眾真實度與表現穩定評分 (AQS)"
                      )}
                    </h3>
                    <p className="text-[11px] text-[#6E6E73]">
                      {pick(
                        "Pure deterministic audit of view volatility, upload cadence, cross-platform presence & brand safety.",
                        "純確定性演算法分析影片觀看穩定度、更新頻率、跨平台驗證及品牌安全，絕不虛構數據。"
                      )}
                    </p>
                  </div>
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
                        ? pick("Viral Spike Volatility", "單片爆紅波動")
                        : kol.view_volatility === "moderate"
                          ? pick("Moderate Variance", "中度波動")
                          : pick("Limited Sample", "樣本較少")}
                  </Badge>
                )}
              </div>
              {kol.aqs_factors && kol.aqs_factors.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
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
            </Card>
          )}

          <Card className={`editorial-card p-5 ${kol.aqs_score != null ? "lg:col-span-4" : "lg:col-span-12"}`}>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
              <Mail className="h-3.5 w-3.5 text-blue-600" />
              {pick("Public Business Email", "公開商務聯絡電郵")}
            </h3>
            {kol.contact_emails && kol.contact_emails.length > 0 ? (
              <div className="mt-2.5 space-y-2">
                {kol.contact_emails.map((email) => (
                  <div
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-2 text-xs"
                  >
                    <a
                      href={`mailto:${email}`}
                      className="truncate font-mono text-blue-700 hover:underline"
                    >
                      {email}
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(email).then((ok) => {
                          if (ok) {
                            toast.success(pick(`Copied ${email}`, `已複製 ${email}`));
                          }
                        });
                      }}
                      className="shrink-0 rounded-full border border-[#E7E5E0] bg-white px-2 py-0.5 text-[10px] font-medium text-[#141413] hover:bg-black/[0.04] cursor-pointer"
                    >
                      <Copy className="inline h-2.5 w-2.5 mr-0.5" />
                      {pick("Copy", "複製")}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-[#6E6E73]">
                {pick(
                  "No public business email listed in channel bio (—). Use DM outreach below.",
                  "公開頻道簡介未列出商務電郵（—），可使用下方一鍵 DM 範本。"
                )}
              </p>
            )}
          </Card>
        </div>
      )}

      {/* Cross-Platform Public Links & Metadata */}
      <Card className="editorial-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
            <Globe className="h-4 w-4 text-blue-600" />
            {pick("Public Cross-Platform Links", "公開跨平台連結與主頁索引")}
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
              {pick("Source Video", "原片連結")}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {hasLoginWall && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-2 text-[11px] text-amber-900">
            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              {pick(
                "Login Wall Detected (Meta/X) — Stopped cleanly without bypassing; private bio/follower fields display honestly as —.",
                "偵測到登入牆（Meta/X）— 系統已安全停止且不作任何繞過，私密簡介數據以 — 如實顯示。"
              )}
            </span>
          </div>
        )}

        {socialProfileList.length > 0 && (
          <div className="mt-3 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowBioSnippets((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-1 text-[11px] font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
            >
              {showBioSnippets ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              {showBioSnippets
                ? pick(`Hide Bio Snippets (${socialProfileList.length})`, `收起平台簡介 (${socialProfileList.length})`)
                : pick(`Show Bio Snippets (${socialProfileList.length})`, `展開平台簡介 (${socialProfileList.length})`)}
            </button>
            {showBioSnippets && (
              <div className="grid gap-2.5 sm:grid-cols-3">
                {socialProfileList.map(([plat, meta]) => (
                  <div
                    key={plat}
                    className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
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
                          ? pick("Public Bio Parsed", "已讀取公開簡介")
                          : meta.status === "login_walled"
                            ? pick("Login Wall (Meta/X)", "需登入查看詳情")
                            : pick("Channel Linked", "頻道已綁定")}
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

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <Card className="editorial-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                  <TrendingUp className="h-4 w-4 text-blue-600" />
                  {pick("Recent Video Performance", "近期公開影片表現")}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="rounded-full bg-[#FAF9F5] px-3 py-1">
                  <span className="text-[#6E6E73]">{pick("Median ", "中位數 ")}</span>
                  <strong className="font-mono text-[#141413]">
                    {medianViews != null ? medianViews.toLocaleString() : "—"}
                  </strong>
                </div>
                <div className="rounded-full bg-[#FAF9F5] px-3 py-1">
                  <span className="text-[#6E6E73]">{pick("Avg ", "平均 ")}</span>
                  <strong className="font-mono text-[#141413]">
                    {avgViews != null ? avgViews.toLocaleString() : "—"}
                  </strong>
                </div>
                <div className="rounded-full bg-blue-50 px-3 py-1">
                  <span className="text-blue-600">{pick("Peak ", "最高 ")}</span>
                  <strong className="font-mono text-blue-700">
                    {peakViews != null ? peakViews.toLocaleString() : "—"}
                  </strong>
                </div>
              </div>
            </div>

            {viewNums.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-[#E7E5E0] bg-[#FAF9F5] px-4 text-center text-xs text-[#6E6E73]">
                {pick(
                  "No public view counts returned for these captures (shown honestly as —).",
                  "此批公開擷取暫無觀看次數數據（以 — 如實顯示，不會偽造數字）。"
                )}
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 16, right: 56, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#6E6E73" }} />
                    <YAxis
                      width={44}
                      tick={{ fontSize: 11, fill: "#6E6E73" }}
                      tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [Number(val).toLocaleString(), pick("Views", "觀看次數")]}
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
                    <Bar dataKey="views" fill="#141413" radius={[8, 8, 0, 0]} maxBarSize={46} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="editorial-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                <Video className="h-4 w-4 text-[#6E6E73]" />
                {pick("Captured Videos", "公開擷取影片清單")} ({videos.length})
              </h3>
              {videos.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllVideos((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E7E5E0] bg-[#FAF9F5] px-2.5 py-0.5 text-[11px] font-medium text-[#52525B] hover:text-[#141413] cursor-pointer"
                >
                  {showAllVideos
                    ? pick("Show Top 5", "只顯示前 5 條")
                    : pick(`Show All ${videos.length}`, `展開全部 ${videos.length} 條`)}
                </button>
              )}
            </div>
            <div className="divide-y divide-[#E7E5E0]">
              {visibleVideos.map((v, idx) => (
                <div key={`${v.url}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 rounded-md bg-[#FAF9F5] px-1.5 py-0.5 font-mono text-[10px] text-[#6E6E73]">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <a
                        href={v.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-full items-center gap-1 truncate font-medium text-[#141413] hover:text-blue-600"
                      >
                        <span className="truncate">{v.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                      <div className="text-[11px] text-[#6E6E73]">
                        {v.published_at || "—"}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono font-semibold text-[#141413]">
                    {v.views != null ? `${v.views.toLocaleString()}` : "—"}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <Card className="editorial-card p-5">
            <h3 className="text-sm font-semibold text-[#141413]">
              {pick("Creator ROI & Payback Forecast", "單一 KOL 回報與回本試算")}
            </h3>
            <p className="mt-0.5 text-[11px] text-[#6E6E73]">
              {pick("AOV", "客單價")} HK${assumptions.aov} · LTV {ltvMult.toFixed(1)}× ·{" "}
              {pick("Margin", "毛利")} {Math.round(assumptions.margin * 100)}% · CTR{" "}
              {(assumptions.ctr * 100).toFixed(1)}% · CVR {(assumptions.cvr * 100).toFixed(1)}%
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3">
                <div className="text-[11px] text-[#6E6E73]">{pick("Quote / CPM", "預算報價 / CPM")}</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-[#141413]">
                  HK${kol.quote_hkd.toLocaleString()}
                </div>
                <div className="text-[11px] text-[#6E6E73]">
                  CPM HK${cpm.toFixed(0)} · CPC HK${cpc.toFixed(1)}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3">
                <div className="text-[11px] text-[#6E6E73]">{pick("Est. Clicks / Orders", "預計點擊 / 訂單")}</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-[#141413]">
                  {Math.round(estClicks).toLocaleString()} / {estOrders.toFixed(1)}
                </div>
                <div className="text-[11px] text-[#6E6E73]">
                  HK {Math.round(kol.hk_audience_share * 100)}%
                </div>
              </div>
              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3">
                <div className="text-[11px] text-[#6E6E73]">{pick("Est. Revenue / ROAS", "預計營業額 / ROAS")}</div>
                <div className="mt-0.5 text-base font-bold tabular-nums text-blue-700">
                  HK${Math.round(estRevenue).toLocaleString()}
                </div>
                <div className="text-[11px] font-medium text-blue-600">{roas.toFixed(2)}× ROAS</div>
              </div>
              <div className="rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3">
                <div className="text-[11px] text-[#6E6E73]">{pick("Net Profit / Payback", "淨利潤 / 回本期")}</div>
                <div
                  className={`mt-0.5 text-base font-bold tabular-nums ${
                    netProfit >= 0 ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {netProfit >= 0
                    ? `+HK$${Math.round(netProfit).toLocaleString()}`
                    : `-HK$${Math.round(Math.abs(netProfit)).toLocaleString()}`}
                </div>
                <div className="text-[11px] text-[#6E6E73]">
                  {paybackDays ? `${paybackDays}d` : pick("> 30d", "> 30 日")}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 border-t border-[#E7E5E0] pt-3">
              <input
                type="number"
                min={500}
                step={1}
                value={quoteInput}
                onChange={(e) => setQuoteInput(e.target.value)}
                className="h-9 flex-1 rounded-xl border border-[#E7E5E0] bg-white px-3 font-mono text-xs"
                placeholder={pick("Verified quote (HK$)", "輸入核實報價 (HK$)")}
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={savingQuote}
                onClick={handleSaveQuote}
                className="rounded-full"
              >
                {savingQuote ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {savingQuote ? pick("Saving…", "更新中…") : pick("Verify Quote", "鎖定核實報價")}
              </Button>
            </div>
          </Card>

          {/* 1-Click Outreach DM / Email Kit */}
          <Card className="editorial-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#141413]">
                <MessageCircle className="h-4 w-4 text-emerald-600" />
                {pick("1-Click Outreach Kit", "一鍵邀約範本 (DM / 電郵)")}
              </h3>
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
                    <MessageCircle className="h-3 w-3" />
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
                    <Mail className="h-3 w-3" />
                    Email
                  </button>
                </div>
              </div>
            </div>

            {outreachChannel === "email" && (
              <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F5] px-3 py-1.5 text-[11px] text-[#52525B]">
                <span className="font-semibold text-[#141413]">{pick("Subject:", "主旨：")}</span>{" "}
                {outreachDraft.subject}
              </div>
            )}

            <textarea
              readOnly
              rows={outreachChannel === "email" ? 7 : 5}
              value={outreachDraft.body}
              className="w-full rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3 text-xs leading-relaxed text-[#141413] focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#6E6E73]">
                {pick(
                  "Pre-filled with video title, price, goal & quote",
                  "已自動帶入近期影片、產品定價、目標及報價"
                )}
              </span>
              <Button
                size="sm"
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
                  : pick(
                      `Copy ${outreachChannel === "email" ? "Email" : "DM"}`,
                      `複製${outreachChannel === "email" ? "電郵" : "私訊"}`
                    )}
              </Button>
            </div>
          </Card>

          <Card className="editorial-card p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#141413]">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                {pick("AI Commercial Fit Evaluation", "AI 商業契合與安全評估")}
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
                    pick("Re-analyze", "重新分析")
                  ) : (
                    pick("Analyze Now", "即時 AI 分析")
                  )}
                </Button>
              )}
            </div>

            {aiError && (
              <div className="mt-2.5 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <div>
                  <span className="font-semibold">
                    {classifyAccessWall(aiError) === "llm_offline"
                      ? pick("LLM Offline Fallback · ", "LLM 離線備援 · ")
                      : ""}
                  </span>
                  <span>{aiError}</span>
                  <div className="mt-0.5 text-[11px] text-amber-800">
                    {pick(
                      "Deterministic AQS & unit economics remain live; unverified AI scores stay —.",
                      "確定性 AQS 與單位經濟試算照常運作，未完成之 AI 評分保持 —。"
                    )}
                  </div>
                </div>
              </div>
            )}

            {runningAi ? (
              <div className="mt-3 space-y-2.5 rounded-2xl border border-[#E7E5E0] bg-[#FAF9F5] p-3.5">
                <div className="text-[11px] font-medium text-[#141413]">
                  {pick("Scoring HK relevance & brand safety…", "正在評估香港受眾契合與品牌安全…")}
                </div>
                <ShimmerBlock className="h-3 w-3/4 rounded-full" />
                <ShimmerBlock className="h-3 w-full rounded-full" />
                <ShimmerBlock className="h-12 w-full rounded-xl" />
              </div>
            ) : kol.ai_insight ? (
              <div className="mt-3 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {kol.ai_insight.hk_relevance_score != null && (
                    <Badge tone="blue">
                      {pick("HK Fit", "香港受眾相關度")} {kol.ai_insight.hk_relevance_score}/100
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
                      {pick("No brand safety flags detected.", "無爭議或品牌安全風險標記。")}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-[#6E6E73]">
                {pick(
                  "Click 'Analyze Now' to score HK audience fit and brand safety for this creator.",
                  "點擊右上角「即時 AI 分析」，評估創作者與你品牌簡報的契合度與安全風險。"
                )}
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

interface KolCompareModalProps {
  open: boolean;
  kols: KolRecommendationItem[];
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
    const netProfit = gross - k.quote_hkd;
    const cpm = k.quote_hkd > 0 ? (k.quote_hkd / views) * 1000 : 99999;
    const cpc = clicks > 0 ? k.quote_hkd / clicks : 99999;
    const paybackDays = gross > 0 ? Math.ceil(k.quote_hkd / (gross / 30)) : 999;
    return {
      kol: k,
      views,
      cpm,
      cpc,
      netProfit,
      paybackDays,
      roas: k.quote_hkd > 0 ? rev / k.quote_hkd : 0,
    };
  });

  const observedValues = kols
    .map((k) => k.observed_views)
    .filter((v): v is number => v != null && v > 0);
  const maxObservedViews = observedValues.length > 0 ? Math.max(...observedValues) : null;
  const minCpm = Math.min(...computed.map((c) => c.cpm));
  const validPaybacks = computed.map((c) => c.paybackDays).filter((d) => d < 999);
  const minPayback = validPaybacks.length > 0 ? Math.min(...validPaybacks) : 999;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-3xl border border-[#E7E5E0] bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 font-editorial text-2xl text-[#141413]">
              <GitCompare className="h-4 w-4 text-blue-600" />
              {pick("Side-by-Side Comparison", "KOL 並排對比")} ({kols.length}/3)
            </h3>
            <p className="text-xs text-[#6E6E73]">
              AOV HK${assumptions.aov} · {pick("Margin", "毛利率")} {Math.round(assumptions.margin * 100)}%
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
                <th className="py-2.5 pr-4 font-medium">{pick("Metric", "對比指標")}</th>
                {computed.map(({ kol }) => (
                  <th key={kol.creator_name} className="min-w-[180px] px-3 py-2.5 font-semibold text-[#141413]">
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
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">{pick("Platform / Links", "平台 / 連結")}</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5">
                    <Badge tone="blue">{kol.platform}</Badge>
                    <div className="mt-1 text-[11px] text-[#6E6E73]">
                      {Object.keys(kol.social_links ?? {}).length} {pick("links", "個公開連結")}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">{pick("Observed Views", "觀察觀看數")}</td>
                {computed.map(({ kol }) => {
                  const obs = kol.observed_views;
                  const isTop = obs != null && maxObservedViews != null && obs === maxObservedViews;
                  return (
                    <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                      <span className={isTop ? "font-bold text-emerald-600" : "text-[#141413]"}>
                        {obs != null ? obs.toLocaleString() : "—"}
                      </span>
                      {isTop && (
                        <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">
                          {pick("Top", "最高")}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">{pick("Quote (HK$)", "預算報價")}</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono font-semibold">
                    HK${kol.quote_hkd.toLocaleString()}
                    <div className="text-[10px] font-normal text-[#6E6E73]">
                      {kol.pricing_basis === "verified_track_b"
                        ? pick("Verified", "核實")
                        : pick("Estimate", "估算")}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">CPM / CPC</td>
                {computed.map(({ kol, cpm, cpc }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                    <span className={cpm === minCpm ? "font-bold text-emerald-600" : ""}>
                      HK${cpm.toFixed(0)}
                    </span>{" "}
                    / HK${cpc.toFixed(1)}
                    {cpm === minCpm && (
                      <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">
                        {pick("Best CPM", "最抵 CPM")}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">{pick("Payback / ROAS", "回本期 / ROAS")}</td>
                {computed.map(({ kol, paybackDays, roas }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                    <span className={paybackDays < 999 && paybackDays === minPayback ? "font-bold text-emerald-600" : ""}>
                      {paybackDays < 999 ? `${paybackDays}d` : "—"}
                    </span>{" "}
                    <span className="text-[#6E6E73]">({roas.toFixed(2)}×)</span>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">{pick("Est. Net Profit", "預計淨利潤")}</td>
                {computed.map(({ kol, netProfit }) => (
                  <td
                    key={kol.creator_name}
                    className={`px-3 py-2.5 font-mono font-semibold ${
                      netProfit >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {netProfit >= 0
                      ? `+HK$${Math.round(netProfit).toLocaleString()}`
                      : `-HK$${Math.round(Math.abs(netProfit)).toLocaleString()}`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#6E6E73]">{pick("Safety", "品牌安全")}</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5">
                    {kol.brand_safety === "review_recommended" ? (
                      <Badge tone="amber">{pick("Review", "覆核")}</Badge>
                    ) : (
                      <Badge tone="emerald">{pick("Safe", "安全")}</Badge>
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
