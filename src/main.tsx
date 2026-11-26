import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError, local, messageOf, type User } from "./data";
import { Login } from "./components/Login";
import { Sales } from "./components/Sales";
import { ApplicationUpdates } from "./components/ApplicationUpdates";
import "./style.css";
const AdminWorkspace = lazy(() => import("./modules/AdminWorkspace"));

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const connected = () => setOnline(true);
    const disconnected = () => setOnline(false);
    const expired = () => {
      localStorage.removeItem("journey-user");
      setError("");
      setUser(null);
    };
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    window.addEventListener("journey-session-expired", expired);
    api<User>("/me")
      .then(setUser)
      .catch((error) => {
        if (!(error instanceof ApiError)) {
          try {
            const saved = localStorage.getItem("journey-user");
            if (saved) setUser(JSON.parse(saved));
          } catch {
            /* An invalid cached identity requires a fresh sign-in. */
          }
        }
      })
      .finally(() => setLoading(false));
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("journey-session-expired", expired);
    };
  }, []);
  useEffect(() => {
    if (user) localStorage.setItem("journey-user", JSON.stringify(user));
  }, [user]);
  async function signOut() {
    setError("");
    try {
      if (user && (await local.pending.where({ userId: user.id }).count()))
        throw new Error(
          "Sync your pending visits before signing out. Your work is saved on this device.",
        );
      await api("/logout", {});
      await local.snapshots.clear();
      localStorage.removeItem("journey-user");
      setUser(null);
    } catch (error) {
      setError(messageOf(error));
    }
  }
  if (loading)
    return (
      <main className="loading" aria-live="polite">
        Opening Journey Plan…
      </main>
    );
  if (!user) return <Login onLogin={setUser} online={online} />;
  return (
    <>
      {user.role !== "admin" && (
        <header className="topbar">
          <a className="brand" href="/" aria-label="Journey Plan home">
            <img src="/icon.svg" alt="" />
            Journey Plan
          </a>
          <div className="account">
            <span>
              {user.name}
              <small>Van sales</small>
            </span>
            <button className="secondary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
      )}
      {error && (
        <div role="alert" className="notice error page-notice">
          {error}
        </div>
      )}
      {user.role === "admin" ? (
        <Suspense
          fallback={<main className="loading">Opening administration…</main>}
        >
          <AdminWorkspace user={user} onSignOut={signOut} />
        </Suspense>
      ) : (
        <Sales
          user={user}
          online={online}
          onExpired={() => {
            localStorage.removeItem("journey-user");
            setUser(null);
          }}
        />
      )}
      {user.role !== "admin" && (
        <footer>Journey Plan · v{__APP_VERSION__}</footer>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <ApplicationUpdates>
    <App />
  </ApplicationUpdates>,
);
