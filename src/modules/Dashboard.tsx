import { useResource, Feedback, PageHeading } from "./common";
import type { DashboardData } from "./models";
import { dateLabel } from "../ui";

export function Dashboard({ navigate }: { navigate: (page: string) => void }) {
  const { data, error, busy, reload } =
    useResource<DashboardData>("/admin/dashboard");
  const cards = [
    ["Total routes", "routes", "routes"],
    ["Active routes", "activeRoutes", "routes"],
    ["Total customers", "customers", "customers"],
    ["Van sales users", "salesUsers", "users"],
    ["Today's plans", "todayRoutes", "tracking"],
    ["Pending visits today", "pendingVisits", "tracking"],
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
            {cards.map(([label, key, page]) => (
              <button
                className="metric-card"
                key={key}
                onClick={() => navigate(page)}
              >
                <span className="subtle">{label}</span>
                <strong>{data.counts[key]}</strong>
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
              {total ? (
                <ol className="route-line" aria-label="Today's visit stops">
                  {data.stops.slice(0, 16).map((stop) => (
                    <li key={stop.id} className={`is-${stop.status}`}>
                      <span className="sr-only">
                        {stop.name}: {stop.status.replace("_", " ")}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
              <div className="route-legend">
                {[
                  ["Visited", "visited"],
                  ["Pending", "pending"],
                  ["Missed", "missed"],
                  ["Zero sales", "zero_sales"],
                ].map(([label, status]) => (
                  <span key={status}>
                    <i className={`is-${status}`} aria-hidden="true" />
                    {label}
                    <strong>
                      {
                        data.stops.filter((stop) => stop.status === status)
                          .length
                      }
                    </strong>
                  </span>
                ))}
              </div>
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
