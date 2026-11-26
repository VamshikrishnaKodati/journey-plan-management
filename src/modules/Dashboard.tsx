import {
  Route,
  CircleCheck,
  Users,
  UserRound,
  CalendarDays,
  Clock,
} from "lucide-react";
import { useResource, Feedback, PageHeading } from "./common";
import type { DashboardData } from "./models";
import { dateLabel } from "../ui";

export function Dashboard({ navigate }: { navigate: (page: string) => void }) {
  const { data, error, busy, reload } =
    useResource<DashboardData>("/admin/dashboard");
  const cards = [
    ["Total routes", "routes", Route, "routes"],
    ["Active routes", "activeRoutes", CircleCheck, "routes"],
    ["Total customers", "customers", Users, "customers"],
    ["Van sales users", "salesUsers", UserRound, "users"],
    ["Today's plans", "todayRoutes", CalendarDays, "tracking"],
    ["Pending visits today", "pendingVisits", Clock, "tracking"],
  ] as const;
  const total = data?.stops.length || 0;
  const visited =
    data?.stops.filter((stop) => stop.status === "visited").length || 0;
  return (
    <>
      <PageHeading
        title="Dashboard"
        description="An overview of your van sales operations"
      >
        <button className="secondary" disabled={busy} onClick={reload}>
          Refresh dashboard
        </button>
      </PageHeading>
      <Feedback error={error} />
      {!data ? (
        <p role="status">Loading dashboard…</p>
      ) : (
        <>
          <p className="dashboard-date">{dateLabel(data.date)}</p>
          <section className="metric-grid" aria-label="Operations summary">
            {cards.map(([label, key, Icon, page]) => (
              <button
                className="metric-card"
                key={key}
                onClick={() => navigate(page)}
              >
                <span className={`metric-icon ${key}`}>
                  <Icon size={22} />
                </span>
                <span>
                  <span className="subtle">{label}</span>
                  <strong>{data.counts[key]}</strong>
                </span>
              </button>
            ))}
          </section>
          <div className="dashboard-columns">
            <section className="panel">
              <div className="section-title">
                <h2>Today’s visit progress</h2>
                <span>
                  {visited} of {total} visited
                </span>
              </div>
              {[
                ["Visited", "visited"],
                ["Pending", "pending"],
                ["Missed", "missed"],
                ["Zero sales", "zero_sales"],
              ].map(([label, status]) => {
                const count = data.stops.filter(
                  (stop) => stop.status === status,
                ).length;
                return (
                  <div className="breakdown" key={status}>
                    <span>{label}</span>
                    <progress
                      value={count}
                      max={Math.max(1, total)}
                      aria-label={`${label} visits`}
                    />
                    <strong>{count}</strong>
                  </div>
                );
              })}
              <p className="subtle small">
                Counts include recorded daily plans. Cancelled assignments
                remain available in Track Progress.
              </p>
            </section>
            <section className="panel">
              <div className="section-title">
                <h2>Today’s assignments</h2>
                <button
                  className="secondary"
                  onClick={() => navigate("tracking")}
                >
                  View progress
                </button>
              </div>
              {data.plans.length ? (
                data.plans.slice(0, 5).map((plan) => (
                  <div className="assignment-row" key={plan.id}>
                    <div>
                      <strong>{plan.name}</strong>
                      <p className="subtle">{plan.assignee}</p>
                    </div>
                    <span className="subtle">
                      {plan.visited}/{plan.total} visited
                    </span>
                  </div>
                ))
              ) : (
                <div className="empty">
                  <h3>No assignments today</h3>
                  <p>Create an active route or a dated Journey Plan.</p>
                  <button
                    className="primary"
                    onClick={() => navigate("routes")}
                  >
                    Create a route
                  </button>
                </div>
              )}
            </section>
          </div>
          <section className="panel activity-panel">
            <div className="section-title">
              <h2>Recent visit activity</h2>
              <span className="subtle">Today</span>
            </div>
            {data.stops
              .filter((stop) => stop.updated_at)
              .sort((a, b) =>
                (b.updated_at || "").localeCompare(a.updated_at || ""),
              )
              .slice(0, 6)
              .map((stop) => (
                <div className="assignment-row" key={stop.id}>
                  <div>
                    <strong>{stop.name}</strong>
                    <p className="subtle">
                      {stop.assignee} · {stop.plan_name}
                    </p>
                  </div>
                  <span className={`status ${stop.status}`}>
                    {stop.status.replace("_", " ")}
                  </span>
                </div>
              ))}
            {!data.stops.some((stop) => stop.updated_at) && (
              <p className="subtle">
                Visit updates will appear here when the sales team records
                activity.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
