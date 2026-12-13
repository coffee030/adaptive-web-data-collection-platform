import { FormEvent, Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Compass,
  Database,
  Globe,
  Layers,
  Lock,
  LogOut,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CommandPalette, type CommandPaletteAction } from "./components/CommandPalette";
import { CopilotSidebar } from "./components/CopilotSidebar";
import { useToast } from "./components/ToastProvider";
import { Button, Card, Input } from "./components/ui";
import {
  api,
  ApiError,
  type CampaignItem,
  type CoreOverview,
  type HealthStatus,
  type UserProfile,
} from "./lib/api";
import { useI18n } from "./lib/i18n";

const CollectionCoreWorkspace = lazy(() =>
  import("./components/CollectionCoreWorkspace").then((m) => ({
    default: m.CollectionCoreWorkspace,
  }))
);
const HarbourlineWorkspace = lazy(() =>
  import("./components/HarbourlineWorkspace").then((m) => ({
    default: m.HarbourlineWorkspace,
  }))
);

function WorkspaceSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading workspace">
      <div className="rounded-3xl border border-[#E7E5E0] bg-white/85 p-7 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <div className="h-6 w-56 rounded-full bg-[#EFECE5]" />
          <div className="h-8 w-44 rounded-full bg-[#EFECE5]" />
        </div>
        <div className="mt-4 h-4 w-80 rounded-full bg-[#F5F3ED]" />
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="h-44 rounded-3xl border border-[#E7E5E0] bg-white/80 p-6">
            <div className="h-4 w-28 rounded-full bg-[#EFECE5]" />
            <div className="mt-4 h-8 w-36 rounded-xl bg-[#F5F3ED]" />
            <div className="mt-4 h-3 w-full rounded-full bg-[#F5F3ED]" />
          </div>
        ))}
      </div>
    </div>
  );
}

const DEMO_ACCOUNTS = [
  {
    roleTitleEn: "HK Brand Advertiser",
    roleTitleZh: "香港品牌廣告主",
    forWhoEn: "Dining campaigns · Harbourline Studio",
    forWhoZh: "餐飲品牌推廣 · Harbourline",
    badgeEn: "Brand Co. A",
    badgeZh: "品牌 A",
    username: "planner_dining",
    password: "planner123",
  },
  {
    roleTitleEn: "Skincare Brand",
    roleTitleZh: "護膚品牌團隊",
    forWhoEn: "Beauty campaigns · Harbourline Studio",
    forWhoZh: "護膚品牌推廣 · Harbourline",
    badgeEn: "Brand Co. B",
    badgeZh: "品牌 B",
    username: "planner_skincare",
    password: "planner123",
  },
  {
    roleTitleEn: "Scraper Admin",
    roleTitleZh: "數據採集管理員",
    forWhoEn: "Web extraction & ops · Collection Core",
    forWhoZh: "網頁擷取與維運 · Collection Core",
    badgeEn: "Data Ops",
    badgeZh: "採集維運",
    username: "operator",
    password: "operator123",
  },
  {
    roleTitleEn: "Platform Admin",
    roleTitleZh: "平台總管理員",
    forWhoEn: "Full access · Both Studios",
    forWhoZh: "跨工作區權限 · 雙平台",
    badgeEn: "All Access",
    badgeZh: "全權限",
    username: "admin",
    password: "admin123",
  },
];

function LanguageSwitch() {
  const { locale, setLocale } = useI18n();
  return (
    <div
      className="inline-flex shrink-0 items-center rounded-full border border-black/10 bg-black/[0.04] p-0.5 text-[11px] font-medium"
      role="group"
      aria-label="Language switch"
    >
      <Globe className="ml-2 mr-1 h-3 w-3 text-[#6E6E73]" />
      <button
        type="button"
        onClick={() => setLocale("en")}
        className={`rounded-full px-2.5 py-1 transition-all cursor-pointer ${
          locale === "en" ? "bg-white text-[#141413] shadow-xs" : "text-[#6E6E73] hover:text-[#141413]"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLocale("zh-HK")}
        className={`rounded-full px-2.5 py-1 transition-all cursor-pointer ${
          locale === "zh-HK" ? "bg-white text-[#141413] shadow-xs" : "text-[#6E6E73] hover:text-[#141413]"
        }`}
      >
        繁中
      </button>
    </div>
  );
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function App() {
  const { pick } = useI18n();
  const toast = useToast();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<"harbourline" | "core">("harbourline");

  const [username, setUsername] = useState("planner_dining");
  const [password, setPassword] = useState("planner123");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [coreOverview, setCoreOverview] = useState<CoreOverview | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await api.health());
    } catch {
      setHealth(null);
    }
  }, []);

  const loadWorkspaceData = useCallback(
    async (profile: UserProfile, target: "harbourline" | "core") => {
      setAccessDeniedMessage(null);
      setActionError(null);
      if (target === "harbourline") {
        if (!profile.allowed_workspaces.includes("harbourline")) {
          setCampaigns([]);
          setAccessDeniedMessage(
            pick(
              "Harbourline is scoped to brand company accounts.",
              "Harbourline 僅限品牌公司帳戶存取。"
            )
          );
          return;
        }
        try {
          setCampaigns(await api.listCampaigns());
        } catch (err) {
          setActionError(err instanceof ApiError ? err.message : "Failed to load campaigns");
        }
      } else {
        if (!profile.allowed_workspaces.includes("core")) {
          setCoreOverview(null);
          setAccessDeniedMessage(
            pick(
              "Collection Core is scoped to operators and administrators.",
              "Collection Core 僅限數據採集操作員及管理員存取。"
            )
          );
          return;
        }
        try {
          setCoreOverview(await api.coreOverview());
        } catch (err) {
          setActionError(err instanceof ApiError ? err.message : "Failed to load Core overview");
        }
      }
    },
    [pick]
  );

  useEffect(() => {
    void refreshHealth();
    api
      .me()
      .then((profile) => {
        setUser(profile);
        const initial = profile.allowed_workspaces[0] ?? "harbourline";
        setActiveWorkspace(initial);
        void loadWorkspaceData(profile, initial);
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, [loadWorkspaceData, refreshHealth]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    try {
      const res = await api.login(username.trim(), password);
      setUser(res.user);
      const initial = res.user.allowed_workspaces[0] ?? "harbourline";
      setActiveWorkspace(initial);
      await loadWorkspaceData(res.user, initial);
      await refreshHealth();
      toast.success(
        pick(`Signed in as ${res.user.display_name}`, `已登入：${res.user.display_name}`)
      );
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : pick("Sign-in failed", "登入失敗"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setUser(null);
    setCampaigns([]);
    setCoreOverview(null);
    setAccessDeniedMessage(null);
    setActionError(null);
    toast.info(pick("Signed out", "已登出帳號"));
  };

  const handleSwitchWorkspace = (next: "harbourline" | "core") => {
    setActiveWorkspace(next);
    if (user) {
      void loadWorkspaceData(user, next);
    }
  };

  if (!authChecked) {
    return (
      <div className="editorial-canvas flex min-h-screen items-center justify-center text-sm text-[#6E6E73]">
        {pick("Loading studio…", "正在載入工作台…")}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="editorial-canvas flex min-h-screen flex-col justify-between px-5 py-8 sm:px-8">
        {/* Top calm bar */}
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#141413] text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-editorial text-xl tracking-tight text-[#141413]">
              Harbourline & Collection Core
            </span>
          </div>
          <LanguageSwitch />
        </div>

        {/* Guided Dual-Product + Sign-In Layout */}
        <div className="mx-auto my-8 grid w-full max-w-5xl items-center gap-10 lg:grid-cols-12">
          {/* Left: Calm Dual-Product Overview */}
          <div className="space-y-6 lg:col-span-6">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white/90 px-3 py-1 text-[11px] font-medium text-[#52524E]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                {pick(
                  "Verified Public Captures · Deterministic Economics",
                  "公開數據核實 · 確定性商業試算"
                )}
              </span>
              <h1 className="font-editorial text-4xl leading-[1.1] tracking-tight text-[#141413] sm:text-5xl">
                {pick(
                  "Decide who to sponsor — and collect clean web data.",
                  "看清創作者真實表現，輕鬆規劃預算與採集數據。"
                )}
              </h1>
              <p className="max-w-lg text-sm leading-relaxed text-[#6E6E73]">
                {pick(
                  "One calm workspace split into two focused studios, tailored for Hong Kong marketing teams and data operators.",
                  "一個專為香港品牌行銷團隊與數據管理員打造的雙工作室平台，流程清晰、數字如實。"
                )}
              </p>
            </div>

            <div className="grid gap-3.5">
              <div className="editorial-card p-5">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 border border-amber-200/70">
                    <Compass className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-[#141413]">
                      {pick("Harbourline · Creator Studio", "Harbourline · 創作者選號工作室")}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#6E6E73]">
                      {pick(
                        "Review HK creators' recent videos, check if quoted rates match fair market CPM, and allocate campaign budgets with transparent ROI forecasts.",
                        "一覽香港創作者過往影片與播放表現，即時核對報價是否貼合市價，並以透明公式試算活動回本與投資回報。"
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="editorial-card p-5">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 border border-sky-200/70">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-[#141413]">
                      {pick("Collection Core · Data Ops", "Collection Core · 數據採集中心")}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#6E6E73]">
                      {pick(
                        "Extract clean tables or Markdown from public websites without writing selectors, monitor pages for changes, and manage worker & proxy health.",
                        "免寫代碼即可從公開網頁擷取整齊表格或 Markdown，設定網頁異動追蹤通知，並管理 Worker 及代理健康狀態。"
                      )}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#6E6E73]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white/80 px-3 py-1">
                <Database className="h-3.5 w-3.5 text-[#52524E]" />
                PostgreSQL:{" "}
                <strong className="font-mono text-[#141413]">{health?.database ?? "—"}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-white/80 px-3 py-1">
                <Activity className="h-3.5 w-3.5 text-[#52524E]" />
                Redis: <strong className="font-mono text-[#141413]">{health?.redis ?? "—"}</strong>
              </span>
            </div>
          </div>

          {/* Right: Calm Sign-In Card + Demo Roles */}
          <div className="lg:col-span-6">
            <Card className="editorial-card p-7 sm:p-8">
              <div className="mb-5 space-y-1">
                <h2 className="font-editorial text-2xl text-[#141413]">
                  {pick("Sign in to your workspace", "登入工作台")}
                </h2>
                <p className="text-xs text-[#6E6E73]">
                  {pick(
                    "Enter your credentials or choose a demo role below to explore.",
                    "輸入帳號密碼，或直接點選下方示範角色快速體驗。"
                  )}
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="username">
                      {pick("Username", "帳號名稱")}
                    </label>
                    <Input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      className="h-10 rounded-xl"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#52525B]" htmlFor="password">
                      {pick("Password", "密碼")}
                    </label>
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      className="h-10 rounded-xl"
                      required
                    />
                  </div>
                </div>

                {loginError && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-[#E11D48]">
                    {loginError}
                  </p>
                )}

                <Button
                  type="submit"
                  className="h-10 w-full rounded-full bg-[#141413] text-sm font-medium text-white hover:bg-[#272725]"
                  disabled={submitting}
                >
                  {submitting ? pick("Signing in…", "登入中…") : pick("Sign in", "登入平台")}
                </Button>
              </form>

              <div className="mt-6 border-t border-[#E7E5E0] pt-5">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#141413]">
                    {pick("Quick Demo Roles", "示範角色切換")}
                  </p>
                  <span className="text-[11px] text-[#6E6E73]">
                    {pick("Click to fill credentials", "點擊即自動填入帳號")}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {DEMO_ACCOUNTS.map((acct) => {
                    const isActive = username === acct.username;
                    return (
                      <button
                        key={acct.username}
                        type="button"
                        onClick={() => {
                          setUsername(acct.username);
                          setPassword(acct.password);
                          setLoginError(null);
                        }}
                        className={`rounded-2xl border p-3.5 text-left transition-all active:scale-[0.99] cursor-pointer ${
                          isActive
                            ? "border-[#141413] bg-white shadow-xs ring-1 ring-[#141413]/15"
                            : "border-[#E7E5E0] bg-[#FAF9F5]/75 hover:border-[#141413]/30 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#141413]">
                            {pick(acct.roleTitleEn, acct.roleTitleZh)}
                          </span>
                          <span className="shrink-0 rounded-full bg-[#EFECE5] px-2 py-0.5 text-[10px] font-medium text-[#52524E]">
                            {pick(acct.badgeEn, acct.badgeZh)}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-[#6E6E73]">
                          {pick(acct.forWhoEn, acct.forWhoZh)}
                        </div>
                        <div className="mt-1.5 font-mono text-[10px] text-[#8E8E93]">
                          {acct.username}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>
          </div>
        </div>

        <div className="mx-auto w-full max-w-5xl text-center text-[11px] text-[#8E8E93]">
          {pick(
            "Honest gap reporting · Zero synthetic metrics · Company-scoped commercial evidence",
            "數據來源可追溯 · 缺漏欄位以 — 如實顯示 · 企業報價嚴格隔離"
          )}
        </div>
      </div>
    );
  }

  const canHarbourline = user.allowed_workspaces.includes("harbourline");
  const canCore = user.allowed_workspaces.includes("core");
  const isCoreView = activeWorkspace === "core" && canCore;

  const paletteActions: CommandPaletteAction[] = [
    {
      id: "open-agent",
      label: pick("Open AI Copilot", "開啟 AI Copilot"),
      hint: pick("Run scoped platform actions via MCP tools", "透過 MCP 工具指揮平台分析或檢查系統"),
      group: "AI Copilot",
      onSelect: () => setAgentOpen(true),
    },
    {
      id: "go-harbourline",
      label: pick("Switch to Harbourline · Creator Studio", "切換至 Harbourline · 創作者選號"),
      hint: pick("Creator discovery, fair-rate checks & budget studio", "創作者發現、市價對比與預算工作坊"),
      group: "Harbourline",
      onSelect: () => handleSwitchWorkspace("harbourline"),
    },
    {
      id: "go-core",
      label: pick("Switch to Collection Core · Data Ops", "切換至 Collection Core · 數據採集"),
      hint: pick("No-code extraction, monitors, workers & proxies", "免代碼擷取、網頁監控、Worker 與代理狀態"),
      group: "Collection Core",
      onSelect: () => handleSwitchWorkspace("core"),
    },
    {
      id: "sign-out",
      label: pick("Sign out", "登出帳號"),
      hint: `${user.username} (${user.role})`,
      group: pick("Account", "帳號"),
      onSelect: () => void handleLogout(),
    },
  ];

  return (
    <div className={isCoreView ? "core-bento-canvas min-h-screen" : "editorial-canvas min-h-screen"}>
      <header
        className={`sticky top-0 z-20 ${
          isCoreView ? "ceramic-shell-header" : "editorial-shell-header"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-8">
          {/* Left: Brand + Clear Workspace Switcher */}
          <div className="flex min-w-0 items-center gap-4 lg:gap-6">
            <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#141413] text-white shadow-xs">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="font-editorial text-xl tracking-tight text-[#141413]">
                {isCoreView ? "Collection Core" : "Harbourline"}
              </span>
            </div>

            <nav
              className="flex shrink-0 items-center rounded-full border border-black/10 bg-black/[0.04] p-1"
              aria-label={pick("Workspace switcher", "切換工作區")}
            >
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("harbourline")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  activeWorkspace === "harbourline"
                    ? "bg-white text-[#141413] shadow-xs"
                    : "text-[#6E6E73] hover:text-[#141413]"
                }`}
              >
                {!canHarbourline && <Lock className="h-3 w-3 text-[#A1A1AA]" />}
                <span>
                  {pick("Harbourline", "Harbourline · 創作者選號")}
                  <span className="hidden 2xl:inline">{pick(" · Creator Studio", "")}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("core")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  activeWorkspace === "core"
                    ? "bg-white text-[#141413] shadow-xs"
                    : "text-[#6E6E73] hover:text-[#141413]"
                }`}
              >
                {!canCore && <Lock className="h-3 w-3 text-[#A1A1AA]" />}
                <span>
                  {pick("Collection Core", "Collection Core · 數據採集")}
                  <span className="hidden 2xl:inline">{pick(" · Data Ops", "")}</span>
                </span>
              </button>
            </nav>
          </div>

          {/* Right: Language, Quick Search, AI Copilot, User Pill & Sign Out */}
          <div className="flex shrink-0 items-center gap-2.5">
            <LanguageSwitch />

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 whitespace-nowrap rounded-full border border-black/10 bg-white/85 px-3 py-1.5 text-xs font-medium text-[#52525B] transition hover:border-black/20 hover:bg-white hover:text-[#141413] sm:inline-flex cursor-pointer"
              title={pick("Quick Search (⌘K)", "快速搜尋 (⌘K)")}
            >
              <Search className="h-3.5 w-3.5 text-[#6E6E73]" />
              <span className="hidden 2xl:inline">{pick("Quick Search", "快速搜尋")}</span>
              <kbd className="rounded-md border border-black/10 bg-black/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-[#6E6E73]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setAgentOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-[#272725] active:scale-[0.98] cursor-pointer"
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{pick("AI Copilot", "AI 助手")}</span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </button>

            <div className="hidden items-center gap-2 rounded-full border border-black/[0.08] bg-white/80 py-1 pl-1.5 pr-3 md:flex">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#141413] text-[10px] font-semibold text-white">
                {getUserInitials(user.display_name)}
              </div>
              <div className="max-w-[140px] leading-tight">
                <div className="truncate text-xs font-medium text-[#141413]">{user.display_name}</div>
                <div className="truncate text-[10px] text-[#6E6E73]">
                  {user.company_name || user.role}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/10 bg-white/85 px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-black/20 hover:bg-white active:scale-[0.98] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-[#6E6E73]" />
              <span className="hidden sm:inline">{pick("Sign out", "登出")}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-5 py-7 sm:px-8">
        {actionError && (
          <Card className="border-rose-200 bg-rose-50/75 px-5 py-3.5 text-sm text-[#E11D48]">
            {actionError}
          </Card>
        )}
        {accessDeniedMessage ? (
          <Card className="editorial-card flex items-start gap-3.5 p-7">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-[#D97706]" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#141413]">
                {pick("Access restricted", "權限限制")}
              </h2>
              <p className="text-sm text-[#6E6E73]">{accessDeniedMessage}</p>
            </div>
          </Card>
        ) : (
          <Suspense fallback={<WorkspaceSkeleton />}>
            {activeWorkspace === "harbourline" ? (
              <HarbourlineWorkspace
                user={user}
                campaigns={campaigns}
                onCampaignCreated={(created) => setCampaigns((prev) => [created, ...prev])}
                onError={setActionError}
              />
            ) : (
              <CollectionCoreWorkspace overview={coreOverview} onError={setActionError} />
            )}
          </Suspense>
        )}
      </main>

      <CopilotSidebar open={agentOpen} onClose={() => setAgentOpen(false)} user={user} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={paletteActions} />
    </div>
  );
}
