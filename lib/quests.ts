import type { QuestKind } from "./types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toDateTime(date: Date): string {
  return `${toDateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function startOfDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, date.getDate());
}

/** Monday 00:00 of the ISO week that contains `now`. */
export function startOfIsoWeek(now: Date): Date {
  const day = startOfDay(now);
  const offset = (day.getDay() + 6) % 7;
  return addDays(day, -offset);
}

export function startOfMonth(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export function startOfQuarter(now: Date): Date {
  return new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
}

export interface PeriodBounds {
  start: string;
  end: string;
  startDate: string;
  endDate: string;
}

export function periodBounds(kind: QuestKind, now: Date = new Date()): PeriodBounds {
  const start =
    kind === "daily"
      ? startOfDay(now)
      : kind === "weekly"
        ? startOfIsoWeek(now)
        : kind === "monthly"
          ? startOfMonth(now)
          : startOfQuarter(now);

  const end =
    kind === "daily"
      ? addDays(start, 1)
      : kind === "weekly"
        ? addDays(start, 7)
        : kind === "monthly"
          ? addMonths(start, 1)
          : addMonths(start, 3);

  return {
    start: toDateTime(start),
    end: toDateTime(end),
    startDate: toDateKey(start),
    endDate: toDateKey(end),
  };
}

export function questTierLabel(kind: QuestKind): string {
  switch (kind) {
    case "daily":
      return "Daily";
    case "weekly":
      return "Weekly";
    case "monthly":
      return "Monthly";
    case "quarterly":
      return "Quarterly";
  }
}

export function questPeriodLabel(kind: QuestKind, now: Date = new Date()): string {
  const bounds = periodBounds(kind, now);
  switch (kind) {
    case "daily":
      return bounds.startDate;
    case "weekly":
      return `Week of ${bounds.startDate}`;
    case "monthly":
      return `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
    case "quarterly":
      return `Q${Math.floor(now.getMonth() / 3) + 1} ${now.getFullYear()}`;
  }
}

export function formatDateLabel(value: string | null): string {
  if (!value) return "No exam date";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}
