import { FormEvent, Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Command,
  Database,
  Globe,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CommandPalette, type CommandPaletteAction } from "./components/CommandPalette";
import { CopilotSidebar } from "./components/CopilotSidebar";
import { useToast } from "./components/ToastProvider";
import { Button, Card, Input } from "./components/ui";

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
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading workspace">
      <div className="rounded-3xl border border-[#E7E5E0] bg-white/80 p-6 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <div className="h-6 w-56 rounded-full bg-[#EFECE5]" />
          <div className="h-8 w-40 rounded-full bg-[#EFECE5]" />
        </div>
        <div className="mt-4 h-4 w-80 rounded-full bg-[#F5F3ED]" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="h-44 rounded-3xl border border-[#E7E5E0] bg-white/75 p-5">
          <div className="h-4 w-28 rounded-full bg-[#EFECE5]" />
          <div className="mt-4 h-8 w-36 rounded-xl bg-[#F5F3ED]" />
          <div className="mt-4 h-3 w-full rounded-full bg-[#F5F3ED]" />
        </div>
        <div className="h-44 rounded-3xl border border-[#E7E5E0] bg-white/75 p-5">
          <div className="h-4 w-28 rounded-full bg-[#EFECE5]" />
          <div className="mt-4 h-8 w-36 rounded-xl bg-[#F5F3ED]" />
          <div className="mt-4 h-3 w-full rounded-full bg-[#F5F3ED]" />
        </div>
        <div className="h-44 rounded-3xl border border-[#E7E5E0] bg-white/75 p-5">
          <div className="h-4 w-28 rounded-full bg-[#EFECE5]" />
          <div className="mt-4 h-8 w-36 rounded-xl bg-[#F5F3ED]" />
          <div className="mt-4 h-3 w-full rounded-full bg-[#F5F3ED]" />
        </div>
      </div>
    </div>
  );
}
import {
  api,
  ApiError,
  type CampaignItem,
  type CoreOverview,
  type HealthStatus,
  type UserProfile,
} from "./lib/api";
import { useI18n } from "./lib/i18n";

const DEMO_ACCOUNTS = [
  {
    labelEn: "Dining Brand (Co. A)",
    labelZh: "餐飲品牌 (公司 A)",
    username: "planner_dining",
    password: "planner123",
  },
  {
    labelEn: "Skincare Brand (Co. B)",
    labelZh: "護膚品牌 (公司 B)",
    username: "planner_skincare",
    password: "planner123",
  },
  {
    labelEn: "Core Operator",
    labelZh: "採集操作員",
    username: "operator",
    password: "operator123",
  },
  {
    labelEn: "Platform Admin",
    labelZh: "平台管理員",
    username: "admin",
    password: "admin123",
  },
];

function LanguageSwitch() {
  const { locale, setLocale } = useI18n();
  return (
    <div
      className="inline-flex items-center rounded-full border border-black/10 bg-black/[0.04] p-0.5 text-[11px] font-medium"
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
        {pick("Loading studio…", "載入中…")}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="editorial-canvas flex min-h-screen flex-col items-center justify-center px-4 py-12">
        <div className="mb-6 flex w-full max-w-md justify-end">
          <LanguageSwitch />
        </div>
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#141413] text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <h1 className="font-editorial text-4xl tracking-tight text-[#141413]">
              Harbourline & Collection Core
            </h1>
            <p className="text-sm text-[#6E6E73]">
              {pick(
                "Creator Intelligence & Adaptive Web Collection",
                "香港創作者商業決策與自適應數據採集平台"
              )}
            </p>
          </div>

          <Card className="editorial-card p-6">
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="username">
                  {pick("Username", "帳號名稱")}
                </label>
                <Input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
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
                  required
                />
              </div>

              {loginError && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-[#E11D48]">
                  {loginError}
                </p>
              )}

              <Button
                type="submit"
                className="w-full rounded-full bg-[#141413] text-white hover:bg-[#272725]"
                disabled={submitting}
              >
                {submitting ? pick("Signing in…", "登入中…") : pick("Sign in", "登入平台")}
              </Button>
            </form>

            <div className="mt-5 border-t border-[#E7E5E0] pt-4">
              <p className="mb-2.5 text-xs font-medium text-[#6E6E73]">
                {pick("Demo Accounts", "示範帳號")}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.username}
                    type="button"
                    onClick={() => {
                      setUsername(acct.username);
                      setPassword(acct.password);
                      setLoginError(null);
                    }}
                    className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F5]/60 px-3 py-2 text-left transition-all hover:border-[#141413]/30 hover:bg-white active:scale-[0.98] cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#141413]">
                      {pick(acct.labelEn, acct.labelZh)}
                    </div>
                    <div className="font-mono text-[11px] text-[#6E6E73]">{acct.username}</div>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <div className="flex items-center justify-center gap-3 text-xs text-[#6E6E73]">
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5" />
              PostgreSQL:{" "}
              <strong className="font-mono text-[#141413]">{health?.database ?? "—"}</strong>
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5" />
              Redis: <strong className="font-mono text-[#141413]">{health?.redis ?? "—"}</strong>
            </span>
          </div>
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
      label: pick("Open AI Agent", "開啟 AI Agent"),
      hint: pick("Run scoped platform actions via MCP tools", "透過 MCP 工具指揮平台分析或檢查系統"),
      group: "AI Agent",
      onSelect: () => setAgentOpen(true),
    },
    {
      id: "go-harbourline",
      label: pick("Switch to Harbourline", "切換至 Harbourline"),
      hint: pick("Creator discovery, financial ROI & budget studio", "創作者發現、ROI 試算與預算工作坊"),
      group: "Harbourline",
      onSelect: () => handleSwitchWorkspace("harbourline"),
    },
    {
      id: "go-core",
      label: pick("Switch to Collection Core", "切換至 Collection Core"),
      hint: pick("Active scraper, worker pool, proxy routing & schedules", "主動爬蟲、Worker 併發、Proxy 容錯與排程"),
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
      <header className="sticky top-0 z-20 border-b border-black/[0.06] bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex min-h-14 max-w-[1380px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2.5 whitespace-nowrap">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#141413] text-white shadow-xs">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="font-editorial text-xl tracking-tight text-[#141413]">
                {isCoreView ? "Collection Core" : "Harbourline"}
              </span>
            </div>

            <nav className="flex items-center rounded-full border border-black/10 bg-black/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("harbourline")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                  activeWorkspace === "harbourline"
                    ? "bg-white text-[#141413] shadow-xs"
                    : "text-[#6E6E73] hover:text-[#141413]"
                }`}
              >
                {!canHarbourline && <Lock className="h-3 w-3 text-[#A1A1AA]" />}
                Harbourline
              </button>
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("core")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                  activeWorkspace === "core"
                    ? "bg-white text-[#141413] shadow-xs"
                    : "text-[#6E6E73] hover:text-[#141413]"
                }`}
              >
                {!canCore && <Lock className="h-3 w-3 text-[#A1A1AA]" />}
                Collection Core
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <LanguageSwitch />

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-1.5 rounded-full border border-black/10 bg-white/80 px-3 py-1.5 text-xs text-[#6E6E73] transition hover:border-black/20 hover:text-[#141413] sm:inline-flex cursor-pointer"
              title={pick("Command menu (Ctrl+K)", "快速指令 (Ctrl+K)")}
            >
              <Command className="h-3 w-3" />
              <span>K</span>
            </button>

            <button
              type="button"
              onClick={() => setAgentOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-[#272725] active:scale-[0.98] cursor-pointer"
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{pick("AI Agent", "AI 智能代理")}</span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </button>

            <div className="hidden max-w-[160px] text-right md:block">
              <div className="truncate text-xs font-medium text-[#141413]">{user.display_name}</div>
              <div className="truncate text-[11px] text-[#6E6E73]">
                {user.company_name || user.role}
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/80 px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:bg-white active:scale-[0.98] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{pick("Sign out", "登出")}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1380px] space-y-6 px-4 py-6 sm:px-6">
        {actionError && (
          <Card className="border-rose-200 bg-rose-50/70 px-4 py-3 text-sm text-[#E11D48]">
            {actionError}
          </Card>
        )}
        {accessDeniedMessage ? (
          <Card className="editorial-card flex items-start gap-3 p-6">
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
