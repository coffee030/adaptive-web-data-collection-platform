export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requestJson<T>(
  path: string,
  init?: RequestInit,
  customError?: (status: number, data: Record<string, unknown>) => Error | null
): Promise<T> {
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

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (customError) {
      const mapped = customError(res.status, data);
      if (mapped) {
        throw mapped;
      }
    }
    const detail = data?.detail;
    throw new ApiError(
      res.status,
      typeof detail === "string" && detail ? detail : `Request failed (${res.status})`
    );
  }
  return data as T;
}
