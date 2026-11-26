import { useEffect, useRef, type ReactNode } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

export function ApplicationUpdates({ children }: { children: ReactNode }) {
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, value) {
      registration.current = value || null;
    },
  });
  useEffect(() => {
    const check = () => {
      if (navigator.onLine) void registration.current?.update().catch(() => {});
    };
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
    };
  }, []);
  return (
    <>
      {children}
      {needRefresh && (
        <aside
          className="application-update"
          role="status"
          aria-label="Application update"
        >
          <div>
            <strong>A new application version is ready</strong>
            <p>
              Save open forms before updating. Saved offline visits remain on
              this device.
            </p>
          </div>
          <button
            className="primary"
            onClick={() => void updateServiceWorker(true)}
          >
            Load latest version
          </button>
        </aside>
      )}
    </>
  );
}
