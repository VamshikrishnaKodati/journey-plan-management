import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";

export function ActionMenu({
  name,
  actions,
}: {
  name: string;
  actions: { label: string; onSelect: () => void; danger?: boolean }[];
}) {
  const [position, setPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  function open() {
    const rect = trigger.current!.getBoundingClientRect();
    const height = 44 * actions.length + 16;
    setPosition({
      left: Math.max(8, Math.min(rect.right - 192, window.innerWidth - 200)),
      top:
        rect.bottom + height > window.innerHeight
          ? Math.max(8, rect.top - height)
          : rect.bottom + 4,
    });
  }
  function close() {
    setPosition(null);
  }
  function choose(action: () => void) {
    close();
    trigger.current?.focus();
    action();
  }
  useEffect(() => {
    if (!position) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (
        !menu.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        close();
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", close);
    };
  }, [position]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="record-action-trigger secondary"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={!!position}
        aria-controls={position ? menuId : undefined}
        onClick={() => (position ? close() : open())}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            open();
          }
        }}
      >
        <MoreVertical size={20} aria-hidden="true" />
      </button>
      {position &&
        createPortal(
          <div
            id={menuId}
            ref={menu}
            className="record-action-menu"
            role="menu"
            aria-label={`Actions for ${name}`}
            style={position}
            onKeyDown={(event) => {
              const items = Array.from(
                menu.current!.querySelectorAll<HTMLButtonElement>(
                  '[role="menuitem"]',
                ),
              );
              const index = items.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                items[
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? items.length - 1
                      : (index +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          items.length) %
                        items.length
                ]?.focus();
              } else if (event.key === "Escape") {
                event.preventDefault();
                close();
                trigger.current?.focus();
              } else if (event.key === "Tab") {
                event.preventDefault();
                close();
                trigger.current?.focus();
              }
            }}
          >
            {actions.map((action) => (
              <button
                key={action.label}
                role="menuitem"
                type="button"
                className={action.danger ? "danger" : undefined}
                onClick={() => choose(action.onSelect)}
              >
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
