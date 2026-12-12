import type { LaptopApp } from "./laptop-apps";

export type Tab = "world" | "map" | LaptopApp;

/** Icon paths on a 24px grid, drawn with a thick round stroke. */
const TABS: { id: Tab; label: string; path: string }[] = [
  { id: "world", label: "Duniya", path: "M3 11l9-7 9 7v9H3zM9 20v-6h6v6" },
  { id: "map", label: "Map", path: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14" },
  { id: "linkedout", label: "LinkedOut", path: "M4 4h16v16H4zM8 10v6M8 7v.01M12 16v-6M12 12a2 2 0 0 1 4 0v4" },
  { id: "work", label: "Kaam", path: "M4 8h16v11H4zM9 8V5h6v3M4 13h16" },
  {
    id: "payslips",
    label: "Paisa",
    path: "M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6 10v.01M18 14v.01",
  },
];

/** The bottom tab bar, like a phone game's home row. The current tab lifts and turns gold. */
export function TabBar({ current, unread, onTab }: { current: Tab; unread: number; onTab: (tab: Tab) => void }) {
  return (
    <nav class="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <button type="button" key={t.id} class="tab" aria-current={current === t.id} onClick={() => onTab(t.id)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d={t.path} />
          </svg>
          {t.label}
          {t.id === "linkedout" && unread > 0 && <span class="badge">{unread > 9 ? "9+" : unread}</span>}
        </button>
      ))}
    </nav>
  );
}
