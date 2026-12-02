export type NavIconName =
  | "dashboard"
  | "sheets"
  | "groups"
  | "chat"
  | "focus"
  | "arena"
  | "profile"
  | "notifications"
  | "settings"
  | "more"
  | "season";

export interface NavLink {
  href: string;
  label: string;
  icon: NavIconName;
}

/** Desktop sidebar destinations, in the order the brief fixes them. */
export const SIDEBAR_LINKS: readonly NavLink[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/sheets", label: "Sheets", icon: "sheets" },
  { href: "/groups", label: "Groups", icon: "groups" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/focus", label: "Focus", icon: "focus" },
  { href: "/arena", label: "Arena", icon: "arena" },
];

/** The mobile bottom bar keeps exactly five slots; the last one opens More. */
export const MOBILE_LINKS: readonly NavLink[] = [
  { href: "/", label: "Dashboard", icon: "dashboard" },
  { href: "/sheets", label: "Sheets", icon: "sheets" },
  { href: "/groups", label: "Groups", icon: "groups" },
  { href: "/arena", label: "Arena", icon: "arena" },
];

/** Everything that is not a bottom-bar destination lives behind More on mobile. */
export const MORE_LINKS: readonly NavLink[] = [
  { href: "/focus", label: "Focus", icon: "focus" },
  { href: "/profile", label: "Profile", icon: "profile" },
  { href: "/notifications", label: "Notifications", icon: "notifications" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function getSeasonTabHref(): string {
  return "/arena/season";
}
