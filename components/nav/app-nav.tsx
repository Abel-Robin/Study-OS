"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NavIcon } from "@/components/nav/icons";
import {
  isActivePath,
  MOBILE_LINKS,
  MORE_LINKS,
  SIDEBAR_LINKS,
  type NavLink,
} from "@/lib/nav";

function SidebarLink({ link }: { link: NavLink }) {
  const pathname = usePathname();
  const active = isActivePath(pathname, link.href);

  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
        active
          ? "bg-ember-400/15 text-ember-200 shadow-[inset_0_0_0_1px_rgba(255,180,87,0.25)]"
          : "text-white/60 hover:bg-white/[0.06] hover:text-white"
      }`}
    >
      <NavIcon name={link.icon} className="size-[1.15rem] shrink-0" />
      <span className="truncate">{link.label}</span>
    </Link>
  );
}

export interface BrandBlock {
  mark: string;
  name: string;
  tagline?: string | null;
}

export function AppNav({
  hasNudge = false,
  hideGame = false,
  brand = { mark: "S", name: "Study OS" },
}: {
  hasNudge?: boolean;
  hideGame?: boolean;
  brand?: BrandBlock;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  // "Hide game elements" removes the Arena from both navigation surfaces.
  const visible = (links: readonly NavLink[]) =>
    hideGame ? links.filter((link) => link.href !== "/arena") : links;
  const sidebarLinks = visible(SIDEBAR_LINKS);
  const mobileLinks = visible(MOBILE_LINKS);
  const showNudge = hasNudge && !hideGame;

  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-white/10 px-3 py-6 md:flex">
        <Link href="/" className="group flex items-start gap-3 px-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ember-400 font-black text-ink-950 shadow-[0_0_24px_rgba(255,180,87,0.35)]">
            {brand.mark}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-semibold uppercase tracking-[0.32em] text-white/70 transition group-hover:text-white">
              {brand.name}
            </span>
            {brand.tagline && (
              <span className="mt-1 block text-[0.6rem] leading-snug text-white/35">
                {brand.tagline}
              </span>
            )}
          </span>
        </Link>

        <nav aria-label="Main" className="mt-8 flex flex-1 flex-col gap-1">
          {sidebarLinks.map((link) => (
            <SidebarLink key={link.href} link={link} />
          ))}
        </nav>

        <nav aria-label="Account" className="mt-6 flex flex-col gap-1 border-t border-white/10 pt-4">
          {MORE_LINKS.map((link) => (
            <SidebarLink key={link.href} link={link} />
          ))}
        </nav>
      </aside>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-950/95 backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex max-w-lg items-stretch">
          {mobileLinks.map((link) => {
            const active = isActivePath(pathname, link.href);
            return (
              <li key={link.href} className="flex-1">
                <Link
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={link.label}
                  className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[0.65rem] transition ${
                    active ? "text-ember-200" : "text-white/55 hover:text-white"
                  }`}
                >
                  <span className="relative">
                    <NavIcon name={link.icon} className="size-[1.15rem]" />
                    {link.href === "/arena" && showNudge && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-0.5 size-1.5 rounded-full bg-ember-400"
                      />
                    )}
                  </span>
                  <span className="truncate">{link.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="More"
              aria-expanded={moreOpen}
              className="flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 py-2 text-[0.65rem] text-white/55 transition hover:text-white"
            >
              <NavIcon name="more" className="size-[1.15rem]" />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 h-full w-full bg-black/60"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-white/10 bg-ink-900 p-5 pb-8 shadow-[0_-20px_60px_rgba(0,0,0,0.55)]"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15" />
            <ul className="grid gap-1">
              {MORE_LINKS.map((link) => {
                const active = isActivePath(pathname, link.href);
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMoreOpen(false)}
                      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${
                        active
                          ? "bg-ember-400/15 text-ember-200"
                          : "text-white/75 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <NavIcon name={link.icon} className="size-[1.15rem]" />
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              className="mt-3 w-full rounded-xl border border-white/15 px-3 py-2.5 text-sm text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
