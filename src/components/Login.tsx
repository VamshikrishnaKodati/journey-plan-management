import React, { useState } from "react";
import { api, messageOf, type User } from "../data";

export function Login({
  onLogin,
  online,
}: {
  onLogin: (user: User) => void;
  online: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      onLogin(
        await api<User>("/login", {
          username: data.get("username"),
          password: data.get("password"),
        }),
      );
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-layout">
      <section className="login-context">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" />
          Journey Plan
        </a>
        <div>
          <p className="eyebrow">For your day in the field</p>
          <h1>
            The right customers.
            <br />A clear plan.
          </h1>
          <p>
            View today’s assigned visits, keep your notes, and record sales as
            you go.
          </p>
          <div className="route-art" aria-hidden="true">
            <span>Daily plan</span>
            <i />
            <span>Customer visit</span>
            <i />
            <span>Visit recorded</span>
          </div>
        </div>
        <small>Built around the way van sales teams work</small>
      </section>
      <section className="login-panel">
        <form onSubmit={submit}>
          <p className="eyebrow">Your workspace</p>
          <h2>Sign in</h2>
          <p className="subtle">Use your administrator or van sales account.</p>
          {!online && (
            <p className="notice">
              You need a connection to sign in for the first time.
            </p>
          )}
          <label>
            Username
            <input
              name="username"
              autoComplete="username"
              required
              maxLength={100}
              autoFocus
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={200}
            />
          </label>
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy || !online}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <p className="demo-help">
            Local demo accounts and setup instructions are in the project
            README.
          </p>
        </form>
      </section>
    </main>
  );
}
