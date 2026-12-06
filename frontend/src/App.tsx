import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Activity,
  Database,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CollectionCoreWorkspace } from "./components/CollectionCoreWorkspace";
import { HarbourlineWorkspace } from "./components/HarbourlineWorkspace";
import { Button, Card, Input } from "./components/ui";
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
        <div className="mx-auto flex min-h-14 max-w-[1360px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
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

      <main className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6">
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
          <HarbourlineWorkspace
            user={user}
            campaigns={campaigns}
            onCampaignCreated={(created) => setCampaigns((prev) => [created, ...prev])}
            onError={setActionError}
          />
        ) : (
          <CollectionCoreWorkspace overview={coreOverview} onError={setActionError} />
        )}
      </main>
    </div>
  );
}
