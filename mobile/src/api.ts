import * as SecureStore from "expo-secure-store";

const API_URL = (
  process.env.EXPO_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");
const TOKEN_KEY = "journey.session.token";

export type Role = "admin" | "sales";
export type User = {
  id: number;
  username: string;
  name: string;
  role: Role;
  date?: string;
  timezone?: string;
};
export type Plan = {
  id: number;
  name: string;
  scheduled_date: string;
  company_id: number | null;
};
export type StopStatus = "pending" | "visited" | "missed" | "zero_sales";
export type Stop = {
  id: number;
  plan_id: number;
  customer_id: number;
  position: number;
  unplanned: number;
  status: StopStatus;
  notes: string;
  version: number;
  name: string;
  code: string;
  address: string;
  phone: string;
  zone: string;
  route: string;
  company_id: number | null;
  sector: string;
  town: string;
  dealer_category: string;
  shop_category: string;
  visit_frequency: string;
  latitude: number | null;
  longitude: number | null;
  stockist_name: string | null;
  last_order_at: string | null;
  last_order_cents: number | null;
  average_order_cents: number | null;
  plan_name: string;
};
export type Today = {
  date: string;
  plans: Plan[];
  stops: Stop[];
  orders: unknown[];
  fetchedAt: string;
};
export type DirectoryCustomer = {
  id: number;
  name: string;
  code: string;
  address: string;
  phone: string;
  zone: string;
  company_id: number | null;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<T> {
  const method = options.method || "GET";
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(method !== "GET" ? { "X-Journey-Request": "1" } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      "Cannot reach the Journey Plan server. Check your connection.",
      0,
    );
  }
  const raw = await response.text();
  let data: { message?: string } | null = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = { message: raw };
  }
  if (!response.ok)
    throw new ApiError(
      data?.message || `Request failed (${response.status})`,
      response.status,
    );
  return data as T;
}

export const api = {
  url: API_URL,
  login: (username: string, password: string) =>
    request<{ token: string; expiresAt: string; user: User }>(
      "/api/mobile/login",
      { method: "POST", body: { username, password } },
    ),
  me: (token: string) => request<User>("/api/me", { token }),
  today: (token: string) => request<Today>("/api/today", { token }),
  directory: (token: string) =>
    request<DirectoryCustomer[]>("/api/customer-directory", { token }),
  addUnplanned: (token: string, planId: number, customerId: number) =>
    request<{ id: number }>("/api/unplanned", {
      method: "POST",
      token,
      body: { planId, customerId },
    }),
  saveStop: (
    token: string,
    stopId: number,
    body: {
      operationId: string;
      version: number;
      status: StopStatus;
      notes: string;
      order?: { description: string; quantity: number; unitPrice: string };
    },
  ) =>
    request<{ ok: true; version: number; orderId: number | null }>(
      `/api/stops/${stopId}/actions`,
      { method: "POST", token, body },
    ),
  logout: (token: string) =>
    request<{ ok: true }>("/api/logout", { method: "POST", token }),
};

export const tokenStore = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (token: string) => SecureStore.setItemAsync(TOKEN_KEY, token),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
};

export function money(cents: number | null | undefined) {
  if (cents == null) return "—";
  return `₹${(cents / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function newOperationId() {
  return `rn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}
