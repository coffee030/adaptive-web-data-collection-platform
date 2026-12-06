export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  role: string;
  company_id: string | null;
  company_name: string | null;
  allowed_workspaces: ("core" | "harbourline")[];
}

export interface HealthStatus {
  status: string;
  database: string;
  redis: string;
  timestamp: string;
}

export interface WorkerItem {
  instance_id: string;
  hostname: string;
  status: string;
  last_heartbeat_at: string;
}

export interface CoreOverview {
  status: string;
  database: string;
  redis: string;
  active_workers: WorkerItem[];
}

export interface CampaignItem {
  id: string;
  company_id: string;
  title: string;
  market: string;
  budget_hkd: number;
  status: string;
  created_at: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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
    throw new ApiError(res.status, data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthStatus>("/api/health"),
  me: () => request<UserProfile>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  coreOverview: () => request<CoreOverview>("/api/core/overview"),
  listCampaigns: () => request<CampaignItem[]>("/api/harbourline/campaigns"),
  createCampaign: (payload: { title: string; market: string; budget_hkd: number }) =>
    request<CampaignItem>("/api/harbourline/campaigns", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
