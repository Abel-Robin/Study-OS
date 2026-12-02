"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const ARENA_TABS = [
  { href: "/arena", label: "Home" },
  { href: "/arena/quests", label: "Quests" },
  { href: "/arena/progress", label: "Progress" },
  { href: "/arena/collection", label: "Collection" },
  { href: "/arena/season", label: "Season" },
  { href: "/arena/shop", label: "Shop" },
  { href: "/arena/ranks", label: "Ranks" },
] as const;

export function ArenaTabs() {
  const pathname = usePathname();

  return (
    <nav aria-label="Arena sections" className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex min-w-max gap-1 px-1">
        {ARENA_TABS.map((tab) => {
          const active =
            tab.href === "/arena" ? pathname === "/arena" : pathname.startsWith(tab.href);

          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`block rounded-xl px-3 py-2 text-sm transition ${
                  active
                    ? "bg-ember-400/15 text-ember-200 shadow-[inset_0_0_0_1px_rgba(255,180,87,0.25)]"
                    : "text-white/55 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
