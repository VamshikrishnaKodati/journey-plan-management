import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Users as UsersIcon,
  UserRound,
  Route,
  ChartNoAxesCombined,
  Database,
  CalendarDays,
  Menu,
  LogOut,
} from "lucide-react";
import type { User } from "../data";
import { Admin as DailyPlans } from "../components/Admin";
import { Dashboard } from "./Dashboard";
import { Customers } from "./Customers";
import { Users } from "./Users";
import { Masters } from "./Masters";
import { Routes } from "./Routes";
import { Tracking } from "./Tracking";

const pages = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["customers", "Customers", UsersIcon],
  ["users", "Users", UserRound],
  ["routes", "Routes", Route],
  ["tracking", "Track Progress", ChartNoAxesCombined],
  ["daily", "Daily Plans", CalendarDays],
  ["masters", "Master data", Database],
] as const;
export default function AdminWorkspace({
  user,
  onSignOut,
}: {
  user: User;
  onSignOut: () => void;
}) {
  const validPage = () =>
    pages.some(([key]) => key === location.hash.slice(1))
      ? location.hash.slice(1)
      : "dashboard";
  const [page, setPage] = useState(validPage);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const changed = () => setPage(validPage());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  function navigate(value: string) {
    location.hash = value;
    setPage(value);
    setOpen(false);
    window.scrollTo({ top: 0 });
  }
  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${open ? "sidebar-open" : ""}`}>
        <a
          className="sidebar-brand"
          href="#dashboard"
          onClick={() => navigate("dashboard")}
        >
          <Route size={28} />
          <span>
            Journey Plan<small>Van sales management</small>
          </span>
        </a>
        <nav aria-label="Administration modules">
          {pages.map(([key, label, Icon]) => (
            <button
              key={key}
              className={page === key ? "active" : ""}
              onClick={() => navigate(key)}
              aria-current={page === key ? "page" : undefined}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-account">
          <small>Signed in as</small>
          <strong>{user.name}</strong>
          <span>Administrator</span>
          <button onClick={onSignOut}>
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>
      <div className="admin-content">
        <header className="admin-topbar">
          <button
            className="secondary menu-toggle"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label="Toggle navigation"
          >
            <Menu size={20} />
          </button>
          <span>{pages.find(([key]) => key === page)?.[1]}</span>
          <span className="subtle">{user.date}</span>
        </header>
        <main className="module-content">
          {page === "dashboard" && <Dashboard navigate={navigate} />}{" "}
          {page === "customers" && <Customers />}
          {page === "users" && <Users user={user} />}{" "}
          {page === "routes" && <Routes date={user.date} />}{" "}
          {page === "tracking" && <Tracking today={user.date} />}{" "}
          {page === "daily" && <DailyPlans user={user} />}{" "}
          {page === "masters" && <Masters />}
        </main>
        <footer className="admin-footer">
          Journey Plan · v{__APP_VERSION__} · Daily plans and field operations
        </footer>
      </div>
    </div>
  );
}
