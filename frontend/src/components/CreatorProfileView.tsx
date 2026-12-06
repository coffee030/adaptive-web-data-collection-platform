import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  ExternalLink,
  GitCompare,
  Globe,
  Loader2,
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
  youtube: { label: "YouTube 頻道", color: "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100" },
  instagram: { label: "Instagram", color: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700 hover:bg-fuchsia-100" },
  threads: { label: "Threads", color: "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200" },
  x: { label: "X (Twitter)", color: "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100" },
};

interface CreatorProfileViewProps {
  kol: KolRecommendationItem;
  runId: string | null;
  assumptions: { aov: number; margin: number; ctr: number; cvr: number };
  isSelected: boolean;
  isInCompare: boolean;
  compareFull: boolean;
  onBack: () => void;
  onToggleSelect: () => void;
  onToggleCompare: () => void;
  onUpgradeQuote: (creatorName: string, quoteHkd: number) => Promise<void>;
  onInsightUpdated: (creatorName: string, insight: KolRecommendationItem["ai_insight"]) => void;
}

export function CreatorProfileView({
  kol,
  runId,
  assumptions,
  isSelected,
  isInCompare,
  compareFull,
  onBack,
  onToggleSelect,
  onToggleCompare,
  onUpgradeQuote,
  onInsightUpdated,
}: CreatorProfileViewProps) {
  const [quoteInput, setQuoteInput] = useState(String(kol.quote_hkd));
  const [savingQuote, setSavingQuote] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setQuoteInput(String(kol.quote_hkd));
    setAiError(null);
  }, [kol.creator_name, kol.quote_hkd]);

  const videos = kol.all_videos && kol.all_videos.length > 0
    ? kol.all_videos
    : [{ title: kol.sample_title, url: kol.sample_url, views: kol.observed_views, published_at: kol.published_at }];

  const chartData = videos.map((v, idx) => ({
    name: `影片 #${idx + 1}`,
    fullTitle: v.title,
    views: v.views ?? 0,
    url: v.url,
  }));
  const viewNums = videos.map((v) => v.views ?? 0).filter((n) => n > 0);
  const avgViews = viewNums.length > 0 ? Math.round(viewNums.reduce((a, b) => a + b, 0) / viewNums.length) : 0;
  const peakViews = viewNums.length > 0 ? Math.max(...viewNums) : 0;

  // Pure deterministic individual ROI & payback calculation
  const estViews = Math.max(8000, kol.observed_views ?? avgViews ?? 18000);
  const estClicks = estViews * assumptions.ctr;
  const estOrders = estClicks * assumptions.cvr;
  const estRevenue = estOrders * assumptions.aov;
  const grossProfit = estRevenue * assumptions.margin;
  const netProfit = grossProfit - kol.quote_hkd;
  const cpm = kol.quote_hkd > 0 ? (kol.quote_hkd / estViews) * 1000 : 0;
  const cpc = estClicks > 0 ? kol.quote_hkd / estClicks : 0;
  const roas = kol.quote_hkd > 0 ? estRevenue / kol.quote_hkd : 0;
  const paybackDays =
    grossProfit > 0 && kol.quote_hkd > 0 ? Math.ceil(kol.quote_hkd / (grossProfit / 30)) : null;

  const socialEntries = Object.entries(kol.social_links ?? {}).filter(
    ([, url]) => typeof url === "string" && url.startsWith("http")
  );

  const handleSaveQuote = async () => {
    const val = Number(quoteInput);
    if (!Number.isFinite(val) || val < 500) return;
    setSavingQuote(true);
    try {
      await onUpgradeQuote(kol.creator_name, Math.round(val));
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
      } else {
        setAiError(res.error_message || `AI 狀態：${res.status}`);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI 分析失敗");
    } finally {
      setRunningAi(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/85 p-4 shadow-xs backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" />
            返回 KOL 探索列表
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                {kol.creator_name}
              </h2>
              <Badge tone="blue">{kol.platform}</Badge>
              <Badge tone={kol.pricing_basis === "verified_track_b" ? "emerald" : "neutral"}>
                {kol.pricing_basis === "verified_track_b" ? "已核實 Track B 報價" : "市場基準估算"}
              </Badge>
              {kol.brand_safety === "review_recommended" ? (
                <Badge tone="amber">
                  <ShieldAlert className="h-3 w-3" /> 建議覆核風險
                </Badge>
              ) : (
                <Badge tone="emerald">
                  <ShieldCheck className="h-3 w-3" /> 品牌安全 (低風險)
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              建議合作形式：{kol.recommended_format} · 已擷取 {videos.length} 條公開影片 · 審計證據 ID：
              <span className="font-mono">{kol.raw_evidence_id.slice(0, 10)}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={isInCompare ? "primary" : "secondary"}
            size="sm"
            disabled={!isInCompare && compareFull}
            onClick={onToggleCompare}
          >
            <GitCompare className="h-3.5 w-3.5" />
            {isInCompare ? "已加入 PK 對比" : compareFull ? "PK 已滿 (最多 3 位)" : "加入 PK 對比"}
          </Button>
          <Button variant={isSelected ? "secondary" : "primary"} size="sm" onClick={onToggleSelect}>
            {isSelected ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" /> 已加入預算方案
              </>
            ) : (
              "加入預算投放方案"
            )}
          </Button>
        </div>
      </div>

      {/* Extracted Real Cross-Platform Social Links Bar */}
      <Card className="border-slate-200/80 bg-white/85 p-4 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Globe className="h-4 w-4 text-blue-600" />
            跨平台真實公開連結 (Scrapling 即時擷取 · 零虛構連結)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {socialEntries.length > 0 ? (
              socialEntries.map(([key, url]) => {
                const meta = SOCIAL_META[key] ?? {
                  label: key.toUpperCase(),
                  color: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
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
              })
            ) : (
              <span className="text-xs text-slate-400">
                公開搜尋結果未附帶額外社交主頁連結（絕不虛構連結），可點擊下方影片連結查看原片。
              </span>
            )}
            <a
              href={kol.sample_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
            >
              代表影片原址
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </Card>

      {/* Main 2-Column Intelligence Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left 7 cols: Video Performance Chart + Scraped Videos */}
        <div className="space-y-5 lg:col-span-7">
          <Card className="border-slate-200/80 bg-white/90 p-5 backdrop-blur-md">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <TrendingUp className="h-4 w-4 text-blue-600" />
                  創作者影片表現走勢圖 (平均 vs 最高觀看)
                </h3>
                <p className="text-xs text-slate-500">
                  根據是次 Scrapling 真實擷取之公開影片觀看次數繪製
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                  <span className="text-slate-500">平均觀看 </span>
                  <strong className="font-mono text-slate-900">{avgViews.toLocaleString()}</strong>
                </div>
                <div className="rounded-lg bg-blue-50 px-2.5 py-1.5">
                  <span className="text-blue-600">最高 Peak </span>
                  <strong className="font-mono text-blue-700">{peakViews.toLocaleString()}</strong>
                </div>
              </div>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748B" }}
                    tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [Number(val).toLocaleString() + " 次觀看", "觀看次數"]}
                    labelFormatter={(_, payload) =>
                      String(payload?.[0]?.payload?.fullTitle ?? "")
                    }
                  />
                  {avgViews > 0 && (
                    <ReferenceLine
                      y={avgViews}
                      stroke="#F59E0B"
                      strokeDasharray="4 4"
                      label={{ value: "平均", position: "right", fill: "#D97706", fontSize: 11 }}
                    />
                  )}
                  <Bar dataKey="views" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Scraped Videos List */}
          <Card className="border-slate-200/80 bg-white/90 p-5 backdrop-blur-md">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Video className="h-4 w-4 text-slate-600" />
              公開擷取影片清單 ({videos.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {videos.map((v, idx) => (
                <div key={`${v.url}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate font-medium text-slate-900 hover:text-blue-600"
                    >
                      {v.title}
                    </a>
                    <div className="text-[11px] text-slate-400">{v.published_at || "近期發布"}</div>
                  </div>
                  <div className="shrink-0 text-right font-mono font-semibold text-slate-700">
                    {v.views ? `${v.views.toLocaleString()} views` : "—"}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Right 5 cols: Individual Deterministic ROI + Live AI Commercial Analysis */}
        <div className="space-y-5 lg:col-span-5">
          {/* Individual ROI / Payback Card */}
          <Card className="border-slate-200/80 bg-white/90 p-5 backdrop-blur-md">
            <h3 className="text-sm font-semibold text-slate-900">
              單一 KOL 確定性回報試算 (純 Python / 確定性公式)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              基準假設：客單價 HK${assumptions.aov} · 毛利 {Math.round(assumptions.margin * 100)}% ·
              CTR {(assumptions.ctr * 100).toFixed(1)}% · CVR {(assumptions.cvr * 100).toFixed(1)}%
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <div className="text-[11px] text-slate-500">單次報價 / CPM</div>
                <div className="mt-0.5 text-base font-bold text-slate-900">
                  HK${kol.quote_hkd.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-500">
                  CPM HK${cpm.toFixed(0)} · CPC HK${cpc.toFixed(1)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <div className="text-[11px] text-slate-500">預計點擊 / 訂單</div>
                <div className="mt-0.5 text-base font-bold text-slate-900">
                  {Math.round(estClicks).toLocaleString()} / {estOrders.toFixed(1)} 單
                </div>
                <div className="text-[11px] text-slate-500">
                  香港受眾約 {Math.round(kol.hk_audience_share * 100)}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <div className="text-[11px] text-slate-500">預計營業額 / ROAS</div>
                <div className="mt-0.5 text-base font-bold text-blue-700">
                  HK${Math.round(estRevenue).toLocaleString()}
                </div>
                <div className="text-[11px] font-medium text-blue-600">{roas.toFixed(2)}× ROAS</div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <div className="text-[11px] text-slate-500">淨利潤 / 預計回本</div>
                <div
                  className={`mt-0.5 text-base font-bold ${
                    netProfit >= 0 ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {netProfit >= 0
                    ? `+HK$${Math.round(netProfit).toLocaleString()}`
                    : `-HK$${Math.round(Math.abs(netProfit)).toLocaleString()}`}
                </div>
                <div className="text-[11px] text-slate-500">
                  {paybackDays ? `約 ${paybackDays} 日回本` : "30 日內未回本"}
                </div>
              </div>
            </div>

            {/* Upgrade Firm Quote */}
            <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
              <input
                type="number"
                min={500}
                step={500}
                value={quoteInput}
                onChange={(e) => setQuoteInput(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                placeholder="輸入實際核實報價 (HK$)"
              />
              <Button size="sm" variant="secondary" disabled={savingQuote} onClick={handleSaveQuote}>
                {savingQuote ? "更新中…" : "確認為 Track B 實價"}
              </Button>
            </div>
          </Card>

          {/* Live AI Cantonese Commercial Analysis Card */}
          <Card className="border-indigo-200/70 bg-gradient-to-br from-indigo-50/50 via-white to-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                AI 廣東話商業價值與品牌安全分析
              </h3>
              {runId && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={runningAi}
                  onClick={handleTriggerCreatorAi}
                >
                  {runningAi ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> 分析中…
                    </>
                  ) : kol.ai_insight ? (
                    "重新分析"
                  ) : (
                    "即時 AI 分析"
                  )}
                </Button>
              )}
            </div>

            {aiError && (
              <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{aiError}</p>
            )}

            {kol.ai_insight ? (
              <div className="mt-3 space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {kol.ai_insight.hk_relevance_score != null && (
                    <Badge tone="blue">香港受眾相關度 {kol.ai_insight.hk_relevance_score}/100</Badge>
                  )}
                  {kol.ai_insight.creator_style && (
                    <Badge tone="neutral">{kol.ai_insight.creator_style}</Badge>
                  )}
                </div>
                {kol.ai_insight.summary && (
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">內容風格摘要</div>
                    <p className="mt-0.5 leading-relaxed text-slate-800">{kol.ai_insight.summary}</p>
                  </div>
                )}
                {kol.ai_insight.brand_fit_notes && (
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">商業合作與轉化建議</div>
                    <p className="mt-0.5 leading-relaxed text-slate-800">
                      {kol.ai_insight.brand_fit_notes}
                    </p>
                  </div>
                )}
                {kol.ai_insight.topics?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {kol.ai_insight.topics.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
                <div className="rounded-lg border border-slate-100 bg-white/80 p-2.5">
                  <div className="text-[11px] font-medium text-slate-500">品牌安全風險標記</div>
                  {kol.ai_insight.risk_flags?.length > 0 ? (
                    <ul className="mt-1 list-disc pl-4 text-amber-700">
                      {kol.ai_insight.risk_flags.map((rf) => (
                        <li key={rf}>{rf}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-0.5 text-emerald-700">未發現爭議或品牌安全風險標記。</p>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-slate-500">
                尚未為此創作者執行即時 LLM 商業分析。點擊右上角「即時 AI 分析」，系統會透過自動偵測的
                OpenRouter / Gemini 模型即時分析其香港相關度、風格與品牌安全。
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
  assumptions: { aov: number; margin: number; ctr: number; cvr: number };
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
  if (!open || kols.length === 0) return null;

  const computed = kols.map((k) => {
    const views = Math.max(8000, k.observed_views ?? 18000);
    const clicks = views * assumptions.ctr;
    const orders = clicks * assumptions.cvr;
    const rev = orders * assumptions.aov;
    const gross = rev * assumptions.margin;
    const cpm = k.quote_hkd > 0 ? (k.quote_hkd / views) * 1000 : 99999;
    const cpc = clicks > 0 ? k.quote_hkd / clicks : 99999;
    const paybackDays = gross > 0 ? Math.ceil(k.quote_hkd / (gross / 30)) : 999;
    return { kol: k, views, cpm, cpc, paybackDays, roas: k.quote_hkd > 0 ? rev / k.quote_hkd : 0 };
  });

  const maxViews = Math.max(...computed.map((c) => c.views));
  const minCpm = Math.min(...computed.map((c) => c.cpm));
  const minPayback = Math.min(...computed.map((c) => c.paybackDays));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <GitCompare className="h-4 w-4 text-blue-600" />
              KOL 並排 PK 對比 ({kols.length}/3 位)
            </h3>
            <p className="text-xs text-slate-500">
              以相同 AOV (HK${assumptions.aov}) 與毛利率 ({Math.round(assumptions.margin * 100)}%) 公平比較性價比
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-medium">對比指標</th>
                {computed.map(({ kol }) => (
                  <th key={kol.creator_name} className="min-w-[180px] px-3 py-2.5 font-semibold text-slate-900">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">{kol.creator_name}</span>
                      <button
                        type="button"
                        onClick={() => onRemove(kol.creator_name)}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="移除"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">主要平台 / 真實連結</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5">
                    <Badge tone="blue">{kol.platform}</Badge>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {Object.keys(kol.social_links ?? {}).length} 個已擷取公開連結
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">最高觀察觀看 (Views)</td>
                {computed.map(({ kol, views }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                    <span className={views === maxViews ? "font-bold text-emerald-600" : "text-slate-900"}>
                      {views.toLocaleString()}
                    </span>
                    {views === maxViews && (
                      <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                        最高
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">報價 (HK$)</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono font-semibold">
                    HK${kol.quote_hkd.toLocaleString()}
                    <div className="text-[10px] font-normal text-slate-400">
                      {kol.pricing_basis === "verified_track_b" ? "已核實 Track B" : "市場基準估算"}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">CPM / CPC</td>
                {computed.map(({ kol, cpm, cpc }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                    <span className={cpm === minCpm ? "font-bold text-emerald-600" : ""}>
                      HK${cpm.toFixed(0)}
                    </span>{" "}
                    / HK${cpc.toFixed(1)}
                    {cpm === minCpm && (
                      <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                        最抵 CPM
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">預計回本期 / ROAS</td>
                {computed.map(({ kol, paybackDays, roas }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                    <span className={paybackDays === minPayback ? "font-bold text-emerald-600" : ""}>
                      {paybackDays < 999 ? `${paybackDays} 日` : "—"}
                    </span>{" "}
                    <span className="text-slate-400">({roas.toFixed(2)}×)</span>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">香港受眾 / 互動率</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5 font-mono">
                    {Math.round(kol.hk_audience_share * 100)}% · {(kol.interaction_rate * 100).toFixed(1)}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-500">品牌安全風險</td>
                {computed.map(({ kol }) => (
                  <td key={kol.creator_name} className="px-3 py-2.5">
                    {kol.brand_safety === "review_recommended" ? (
                      <Badge tone="amber">建議覆核</Badge>
                    ) : (
                      <Badge tone="emerald">低風險</Badge>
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
