import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  api,
  ApiError,
  local,
  messageOf,
  queueAction,
  syncActions,
  type User,
  type Stop,
  type Snapshot,
  type VisitStatus,
} from "../data";
import { dateLabel, statuses } from "../ui";
import { VisitDialog } from "./VisitDialog";
import { UnplannedVisit } from "../modules/UnplannedVisit";
const VisitMap = lazy(() => import("../modules/VisitMap"));

export function Sales({
  user,
  online,
  onExpired,
}: {
  user: User;
  online: boolean;
  onExpired: () => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Stop | null>(null);
  const [filter, setFilter] = useState<VisitStatus | "all" | "unplanned">(
    "all",
  );
  const [planFilter, setPlanFilter] = useState("");
  const [view, setView] = useState<"list" | "map">("list");
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const refreshing = useRef(false);
  const refreshAgain = useRef(false);
  async function loadLocal() {
    const cached = await local.snapshots.get(user.id);
    if (cached) setSnapshot(cached.data);
    setPending(await local.pending.where({ userId: user.id }).count());
  }
  async function refresh() {
    if (refreshing.current) {
      refreshAgain.current = true;
      return;
    }
    refreshing.current = true;
    setBusy(true);
    setError("");
    try {
      await loadLocal();
      if (!navigator.onLine) return;
      const rejected = await syncActions(user.id);
      if (rejected) setError(rejected.message);
      const result = await api<Snapshot>("/today");
      await local.transaction(
        "rw",
        local.snapshots,
        local.pending,
        async () => {
          const pending = await local.pending
            .where({ userId: user.id })
            .toArray();
          const pendingIds = new Set(pending.map((item) => item.stopId));
          const cached = await local.snapshots.get(user.id);
          const unsynced = new Map(
            cached?.data.stops
              .filter((stop) => pendingIds.has(stop.id))
              .map((stop) => [stop.id, stop]),
          );
          // Keep queued edits while refreshing every other visit and the current assignment date.
          result.stops = result.stops.map((stop) => {
            const edited = unsynced.get(stop.id);
            return edited
              ? {
                  ...stop,
                  notes: edited.notes,
                  status: edited.status,
                  version: edited.version,
                }
              : stop;
          });
          await local.snapshots.put({ userId: user.id, data: result });
          setSnapshot(result);
        },
      );
    } catch (error) {
      setError(
        error instanceof ApiError
          ? messageOf(error)
          : "Connection unavailable. Downloaded visits and new actions remain on this device.",
      );
      if (error instanceof ApiError && error.status === 401) {
        // Keep queued work on expiry; the same user can sign in again and sync it.
        onExpired();
      }
    } finally {
      await loadLocal();
      setBusy(false);
      refreshing.current = false;
      if (refreshAgain.current) {
        refreshAgain.current = false;
        void refresh();
      }
    }
  }
  useEffect(() => {
    void refresh();
    // Reconnect must refresh even when React batches offline/online indicator updates.
    const reconnected = () => {
      void refresh();
    };
    window.addEventListener("online", reconnected);
    return () => window.removeEventListener("online", reconnected);
  }, [user.id]);
  async function save(stop: Stop, form: HTMLFormElement) {
    setError("");
    setNotice("");
    const values = new FormData(form);
    await queueAction(user.id, stop, {
      operationId: crypto.randomUUID(),
      version: stop.version,
      status: values.get("status") as VisitStatus,
      notes: String(values.get("notes") || ""),
      ...(values.get("includeOrder")
        ? {
            order: {
              description: String(values.get("description")),
              quantity: Number(values.get("quantity")),
              unitPrice: String(values.get("unitPrice")),
            },
          }
        : {}),
    });
    setSelected(null);
    setNotice("Visit saved on this device");
    await loadLocal();
    await refresh();
  }
  async function exportPending() {
    const data = await local.pending.where({ userId: user.id }).toArray();
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "journey-pending-actions.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }
  // An open form keeps its original version so background refresh cannot bypass conflict checks.
  const current = selected;
  const visible =
    snapshot?.stops.filter(
      (stop) =>
        (filter === "all" ||
          (filter === "unplanned"
            ? !!stop.unplanned
            : stop.status === filter)) &&
        (!planFilter || String(stop.plan_id) === planFilter) &&
        `${stop.name} ${stop.code} ${stop.address}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) || [];
  const routeStops =
    snapshot?.stops.filter(
      (stop) => !planFilter || String(stop.plan_id) === planFilter,
    ) || [];
  const visited = routeStops.filter((stop) => stop.status === "visited").length;
  const recorded = routeStops.filter(
    (stop) => stop.status !== "pending",
  ).length;
  return (
    <main className="workspace sales-workspace">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Your day in the field</p>
          <h1>Today’s journey</h1>
          <p className="subtle">{dateLabel(snapshot?.date || user.date)}</p>
        </div>
        <div className="sync-controls">
          <span className={`connection ${online ? "" : "offline"}`}>
            {online ? "Connected" : "Offline · saved on device"}
          </span>
          <button className="secondary" onClick={refresh} disabled={busy}>
            {busy ? "Syncing…" : "Sync visits"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice success">
          {notice}
        </p>
      )}
      {pending > 0 && (
        <div className="notice pending">
          <span>
            {pending} action{pending === 1 ? "" : "s"} pending sync. Keep this
            device’s data until synced.
          </span>
          <button className="secondary" onClick={exportPending}>
            Export pending work
          </button>
        </div>
      )}
      {snapshot && (
        <>
          <div className="mobile-route-picker">
            <label>
              Today’s route
              <select
                value={planFilter}
                onChange={(event) => setPlanFilter(event.target.value)}
              >
                <option value="">All assigned plans</option>
                {snapshot.plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={!online || !snapshot.plans.length || busy}
              onClick={() => setAdding(true)}
            >
              Add unplanned visit
            </button>
          </div>
          <section
            className="journey-summary panel"
            aria-label="Journey progress"
          >
            <div>
              <span className="subtle">Visits recorded</span>
              <p className="progress-count">
                {recorded}
                <span> / {routeStops.length}</span>
              </p>
            </div>
            <div className="progress-area">
              <progress
                value={recorded}
                max={Math.max(1, routeStops.length)}
                aria-label="Visits recorded"
              />
              <p className="subtle">
                {snapshot.plans.length
                  ? snapshot.plans
                      .filter(
                        (plan) => !planFilter || String(plan.id) === planFilter,
                      )
                      .map((plan) => plan.name)
                      .join(" · ")
                  : "No assignment for today"}
              </p>
            </div>
            <div className="sync-time">
              <span className="subtle">Last downloaded</span>
              <p>
                {new Date(snapshot.fetchedAt).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </section>
          <div className="mobile-counts" aria-label="Route totals">
            <div>
              <strong>{routeStops.length}</strong>
              <span>Total</span>
            </div>
            <div>
              <strong>{visited}</strong>
              <span>Visited</span>
            </div>
            <div>
              <strong>
                {routeStops.filter((stop) => stop.status === "pending").length}
              </strong>
              <span>Remaining</span>
            </div>
            <div>
              <strong>
                {routeStops.length
                  ? Math.round((recorded / routeStops.length) * 100)
                  : 0}
                %
              </strong>
              <span>Recorded</span>
            </div>
          </div>
          <nav className="visit-tabs" aria-label="Filter visits">
            {statuses.map((status) => (
              <button
                key={status.value}
                className={filter === status.value ? "selected" : ""}
                aria-pressed={filter === status.value}
                onClick={() => setFilter(status.value)}
              >
                {status.label}
                <span>
                  {status.value === "all"
                    ? routeStops.length
                    : routeStops.filter((stop) => stop.status === status.value)
                        .length}
                </span>
              </button>
            ))}
            <button
              className={filter === "unplanned" ? "selected" : ""}
              aria-pressed={filter === "unplanned"}
              onClick={() => setFilter("unplanned")}
            >
              Unplanned
              <span>{routeStops.filter((stop) => stop.unplanned).length}</span>
            </button>
          </nav>
          <div className="list-tools">
            <label className="search-label">
              Search customers
              <input
                type="search"
                placeholder="Customer name, code, or address"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <span className="subtle">{visible.length} visits</span>
            <button
              className="secondary"
              onClick={() => setView(view === "list" ? "map" : "list")}
              disabled={!online && view === "list"}
              title={
                !online && view === "list"
                  ? "Connect to open map view"
                  : undefined
              }
            >
              {view === "list" ? "Map view" : "List view"}
            </button>
          </div>
          {snapshot.plans.length === 0 ? (
            <section className="panel empty">
              <h2>No Journey Plan for today</h2>
              <p>
                Your administrator has not assigned an active plan for this
                date.
              </p>
              <button className="secondary" onClick={refresh} disabled={busy}>
                Check again
              </button>
            </section>
          ) : snapshot.stops.length === 0 ? (
            <section className="panel empty">
              <h2>No customers in your plan</h2>
              <p>
                Your plan is assigned. Ask your administrator to add customer
                visits.
              </p>
            </section>
          ) : visible.length === 0 ? (
            <section className="panel empty">
              <h2>No matching customers</h2>
              <p>Try another name, code, or visit filter.</p>
              <button
                className="secondary"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                Clear filters
              </button>
            </section>
          ) : view === "map" ? (
            <Suspense fallback={<p>Opening map…</p>}>
              <VisitMap stops={visible} onOpen={setSelected} />
            </Suspense>
          ) : (
            <section className="customer-grid" aria-label="Scheduled customers">
              {visible.map((stop) => (
                <button
                  className="customer-card"
                  key={stop.id}
                  onClick={() => setSelected(stop)}
                  aria-label={`Open ${stop.name}`}
                >
                  <div className="card-top">
                    <span className="stop-number">
                      {String(stop.position + 1).padStart(2, "0")}
                    </span>
                    <span className={`status ${stop.status}`}>
                      {
                        statuses.find((status) => status.value === stop.status)
                          ?.label
                      }
                    </span>
                  </div>
                  <h2>{stop.name}</h2>
                  <p className="subtle">
                    {stop.zone} · {stop.route}
                  </p>
                  <p className="customer-address">{stop.address}</p>
                  {(stop.scheduled_time || stop.unplanned) && (
                    <p className="subtle small">
                      {stop.unplanned
                        ? "Unplanned visit"
                        : `${stop.scheduled_time} · ${stop.duration} min · ${stop.priority} priority`}
                    </p>
                  )}
                  <dl>
                    <div>
                      <dt>Customer code</dt>
                      <dd>{stop.code}</dd>
                    </div>
                    <div>
                      <dt>Contact</dt>
                      <dd>{stop.phone}</dd>
                    </div>
                  </dl>
                  <div className="card-bottom">
                    <span>{stop.plan_name}</span>
                    <span>View visit</span>
                  </div>
                </button>
              ))}
            </section>
          )}
        </>
      )}
      {!snapshot && (
        <section className="panel empty">
          <h2>{busy ? "Loading your Journey Plan…" : "No downloaded plan"}</h2>
          <p>Connect and sync visits to download your assigned customers.</p>
        </section>
      )}
      {current && snapshot && (
        <VisitDialog
          stop={current}
          orders={snapshot.orders.filter(
            (order) => order.stop_id === current.id,
          )}
          onClose={() => setSelected(null)}
          onSave={save}
        />
      )}
      {adding && snapshot && (
        <UnplannedVisit
          plans={snapshot.plans}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setNotice("Unplanned visit added");
            refresh();
          }}
        />
      )}
    </main>
  );
}
