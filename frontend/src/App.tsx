import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Database,
  Lock,
  LogOut,
  Plus,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge, Button, Card, Input } from "./components/ui";
import {
  api,
  ApiError,
  type CampaignItem,
  type CoreOverview,
  type HealthStatus,
  type UserProfile,
} from "./lib/api";

const DEMO_ACCOUNTS = [
  {
    label: "Dining Planner (Company A)",
    username: "planner_dining",
    password: "planner123",
    workspace: "Harbourline",
  },
  {
    label: "Skincare Planner (Company B)",
    username: "planner_skincare",
    password: "planner123",
    workspace: "Harbourline",
  },
  {
    label: "Collection Operator",
    username: "operator",
    password: "operator123",
    workspace: "Collection Core",
  },
  {
    label: "Core Admin",
    username: "admin",
    password: "admin123",
    workspace: "Collection Core",
  },
];

export default function App() {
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

  const [newTitle, setNewTitle] = useState("");
  const [newBudget, setNewBudget] = useState("25000");
  const [creating, setCreating] = useState(false);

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
            "Harbourline requires company membership. Core operators cannot read company campaigns."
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
            "Collection Core is restricted to collection operators and administrators."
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
    []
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
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : "Sign-in failed");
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
  };

  const handleSwitchWorkspace = (next: "harbourline" | "core") => {
    setActiveWorkspace(next);
    if (user) {
      void loadWorkspaceData(user, next);
    }
  };

  const handleCreateCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setActionError(null);
    try {
      const created = await api.createCampaign({
        title: newTitle.trim(),
        market: "Hong Kong",
        budget_hkd: Number(newBudget) || 20000,
      });
      setCampaigns((prev) => [created, ...prev]);
      setNewTitle("");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not create campaign");
    } finally {
      setCreating(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[#71717A]">
        Checking session…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#09090B] text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-[#09090B]">
              Harbourline & Collection Core
            </h1>
            <p className="text-sm text-[#71717A]">
              Adaptive Web Data Collection & Creator Intelligence Platform
            </p>
          </div>

          <Card className="p-6">
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#52525B]" htmlFor="username">
                  Username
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
                  Password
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
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-[#E11D48]">
                  {loginError}
                </p>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Signing in…" : "Sign in"}
              </Button>
            </form>

            <div className="mt-5 border-t border-[#E4E4E7] pt-4">
              <p className="mb-2.5 text-xs font-medium text-[#71717A]">
                Quick demo accounts (role & company isolation)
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
                    className="rounded-lg border border-[#E4E4E7] px-2.5 py-2 text-left transition-colors duration-150 hover:bg-[#F4F4F5] cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#09090B]">{acct.label}</div>
                    <div className="font-mono text-[11px] text-[#71717A]">{acct.username}</div>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <div className="flex items-center justify-center gap-3 text-xs text-[#71717A]">
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5" />
              DB: <strong className="font-mono text-[#09090B]">{health?.database ?? "—"}</strong>
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5" />
              Redis: <strong className="font-mono text-[#09090B]">{health?.redis ?? "—"}</strong>
            </span>
          </div>
        </div>
      </div>
    );
  }

  const canHarbourline = user.allowed_workspaces.includes("harbourline");
  const canCore = user.allowed_workspaces.includes("core");

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      <header className="sticky top-0 z-10 border-b border-[#E4E4E7] bg-white/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2 whitespace-nowrap font-semibold tracking-tight text-[#09090B]">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#09090B] text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <span>Platform v2</span>
            </div>

            <nav className="flex items-center rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("harbourline")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  activeWorkspace === "harbourline"
                    ? "bg-white text-[#09090B] shadow-xs"
                    : "text-[#71717A] hover:text-[#09090B]"
                }`}
              >
                {!canHarbourline && <Lock className="h-3 w-3 text-[#A1A1AA]" />}
                Harbourline
              </button>
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("core")}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  activeWorkspace === "core"
                    ? "bg-white text-[#09090B] shadow-xs"
                    : "text-[#71717A] hover:text-[#09090B]"
                }`}
              >
                {!canCore && <Lock className="h-3 w-3 text-[#A1A1AA]" />}
                Collection Core
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="max-w-[180px] text-right sm:max-w-none">
              <div className="truncate text-xs font-medium text-[#09090B]">{user.display_name}</div>
              <div className="flex items-center justify-end gap-1.5 truncate text-[11px] text-[#71717A]">
                <span className="font-mono">{user.role}</span>
                {user.company_name && (
                  <>
                    <span>·</span>
                    <span className="truncate">{user.company_name}</span>
                  </>
                )}
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={handleLogout} className="whitespace-nowrap">
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {actionError && (
          <Card className="border-rose-200 bg-rose-50/60 px-4 py-3 text-sm text-[#E11D48]">
            {actionError}
          </Card>
        )}
        {accessDeniedMessage ? (
          <Card className="flex items-start gap-3 border-amber-200 bg-amber-50/50 p-5">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-[#D97706]" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#09090B]">Access boundary enforced</h2>
              <p className="text-sm text-[#52525B]">{accessDeniedMessage}</p>
            </div>
          </Card>
        ) : activeWorkspace === "harbourline" ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Badge tone="blue">Harbourline Workspace</Badge>
                  <Badge tone="neutral">
                    <Building2 className="h-3 w-3" />
                    {user.company_id}
                  </Badge>
                </div>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#09090B]">
                  Company Campaigns
                </h1>
                <p className="text-sm text-[#71717A]">
                  Scoped exclusively to {user.company_name}. Track A scraped leads, AI insights, and Track B quotes remain strictly separated.
                </p>
              </div>
            </div>

            <Card className="p-5">
              <form onSubmit={handleCreateCampaign} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[260px] flex-1 space-y-1">
                  <label className="text-xs font-medium text-[#52525B]" htmlFor="campaign-title">
                    New campaign brief title
                  </label>
                  <Input
                    id="campaign-title"
                    placeholder="e.g. Causeway Bay Ramen Launch — Cantonese YouTube"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="w-40 space-y-1">
                  <label className="text-xs font-medium text-[#52525B]" htmlFor="campaign-budget">
                    Budget (HK$)
                  </label>
                  <Input
                    id="campaign-budget"
                    type="number"
                    min={1000}
                    step={1000}
                    value={newBudget}
                    onChange={(e) => setNewBudget(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <Button type="submit" disabled={creating}>
                  <Plus className="h-4 w-4" />
                  {creating ? "Saving…" : "Create Campaign"}
                </Button>
              </form>
            </Card>

            {campaigns.length === 0 ? (
              <Card className="p-8 text-center text-sm text-[#71717A]">
                No campaigns yet for {user.company_name}. Create your first campaign brief above.
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {campaigns.map((c) => (
                  <Card key={c.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-[#09090B]">{c.title}</h3>
                        <p className="text-xs text-[#71717A]">
                          {c.market} · <span className="font-mono">{c.company_id}</span>
                        </p>
                      </div>
                      <Badge tone="neutral">{c.status}</Badge>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#F4F4F5] pt-3 text-xs">
                      <span className="text-[#71717A]">Planned budget</span>
                      <span className="font-semibold tabular-nums text-[#09090B]">
                        HK${c.budget_hkd.toLocaleString()}
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <Badge tone="emerald">Collection Core · Operator View</Badge>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#09090B]">
                Infrastructure & Worker Health
              </h1>
              <p className="text-sm text-[#71717A]">
                Real-time PostgreSQL, Redis, and Celery worker presence (Slice 1 foundation).
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Card className="p-5">
                <div className="flex items-center justify-between text-xs text-[#71717A]">
                  <span>PostgreSQL</span>
                  <Database className="h-4 w-4" />
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-lg font-semibold text-[#09090B]">
                    {coreOverview?.database ?? "—"}
                  </span>
                  <Badge tone={coreOverview?.database === "ok" ? "emerald" : "rose"}>
                    {coreOverview?.database === "ok" ? "Healthy" : "Check"}
                  </Badge>
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between text-xs text-[#71717A]">
                  <span>Redis Queue</span>
                  <Activity className="h-4 w-4" />
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-lg font-semibold text-[#09090B]">
                    {coreOverview?.redis ?? "—"}
                  </span>
                  <Badge tone={coreOverview?.redis === "ok" ? "emerald" : "amber"}>
                    {coreOverview?.redis === "ok" ? "Connected" : "Offline"}
                  </Badge>
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between text-xs text-[#71717A]">
                  <span>Active Celery Workers</span>
                  <Server className="h-4 w-4" />
                </div>
                <div className="mt-2 text-lg font-semibold tabular-nums text-[#09090B]">
                  {coreOverview ? coreOverview.active_workers.length : "—"}
                </div>
              </Card>
            </div>

            <Card className="p-5">
              <h2 className="text-sm font-semibold text-[#09090B]">Registered Workers</h2>
              {coreOverview && coreOverview.active_workers.length > 0 ? (
                <div className="mt-3 divide-y divide-[#F4F4F5]">
                  {coreOverview.active_workers.map((w) => (
                    <div key={w.instance_id} className="flex items-center justify-between py-2.5 text-xs">
                      <span className="font-mono text-[#09090B]">{w.hostname}</span>
                      <div className="flex items-center gap-3">
                        <Badge tone="emerald">{w.status}</Badge>
                        <span className="font-mono tabular-nums text-[#71717A]">
                          {new Date(w.last_heartbeat_at).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[#71717A]">
                  No Celery worker heartbeats recorded yet. Start the worker service via Docker Compose.
                </p>
              )}
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
