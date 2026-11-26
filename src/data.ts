import Dexie, { type Table } from "dexie";

export type User = {
  id: number;
  username: string;
  name: string;
  role: "admin" | "sales";
  date: string;
  timezone: string;
};
export type VisitStatus = "pending" | "visited" | "missed" | "zero_sales";
export type Stop = {
  id: number;
  plan_id: number;
  name: string;
  code: string;
  address: string;
  phone: string;
  zone: string;
  route: string;
  plan_name: string;
  status: VisitStatus;
  notes: string;
  version: number;
  customer_id: number;
  position: number;
  scheduled_time: string;
  duration: number;
  priority: string;
  unplanned: number;
  latitude: number | null;
  longitude: number | null;
  sector: string;
  town: string;
  dealer_category: string;
  shop_category: string;
  visit_frequency: string;
  stockist_name: string | null;
  last_order_at: string | null;
  last_order_cents: number | null;
  average_order_cents: number | null;
};
export type Order = {
  id: number;
  stop_id: number;
  description: string;
  quantity: number;
  unit_price_cents: number;
};
export type Snapshot = {
  date: string;
  plans: { id: number; name: string; company_id?: number | null }[];
  stops: Stop[];
  orders: Order[];
  fetchedAt: string;
};
export type Action = {
  operationId: string;
  version: number;
  status: VisitStatus;
  notes: string;
  order?: { description: string; quantity: number; unitPrice: string };
};
export type Pending = {
  operationId: string;
  userId: number;
  stopId: number;
  action: Action;
  createdAt: number;
};

class LocalStore extends Dexie {
  snapshots!: Table<{ userId: number; data: Snapshot }, number>;
  pending!: Table<Pending, string>;
  constructor() {
    super("journey-plan");
    this.version(1).stores({
      snapshots: "userId",
      pending: "operationId,userId,createdAt",
    });
  }
}
export const local = new LocalStore();

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Journey-Request": "1" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== "/login")
      window.dispatchEvent(new Event("journey-session-expired"));
    throw new ApiError(result.message || "Request failed", response.status);
  }
  return result as T;
}

export async function queueAction(userId: number, stop: Stop, action: Action) {
  await local.transaction("rw", local.snapshots, local.pending, async () => {
    const cached = await local.snapshots.get(userId);
    if (!cached) throw new Error("Download your plan before saving offline");
    await local.pending.add({
      operationId: action.operationId,
      userId,
      stopId: stop.id,
      action,
      createdAt: Date.now(),
    });
    cached.data.stops = cached.data.stops.map((item) =>
      item.id === stop.id
        ? {
            ...item,
            notes: action.notes,
            status: action.status,
            version: action.version + 1,
          }
        : item,
    );
    await local.snapshots.put(cached);
  });
}

let syncing: Promise<ApiError | null> | null = null;
export function syncActions(userId: number): Promise<ApiError | null> {
  if (syncing) return syncing;
  syncing = (async () => {
    const pending = (await local.pending.where({ userId }).toArray()).sort(
      (a, b) => a.createdAt - b.createdAt,
    );
    let rejected: ApiError | null = null;
    const blockedStops = new Set<number>();
    for (const item of pending) {
      if (blockedStops.has(item.stopId)) continue;
      try {
        await api(`/stops/${item.stopId}/actions`, item.action);
        await local.pending.delete(item.operationId);
      } catch (error) {
        if (
          !(error instanceof ApiError) ||
          ![400, 404, 409].includes(error.status)
        )
          throw error;
        // Dependent edits must wait for review, but other customer visits can still sync.
        blockedStops.add(item.stopId);
        rejected ??= error;
      }
    }
    return rejected;
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";
export const money = (cents: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    cents / 100,
  );
