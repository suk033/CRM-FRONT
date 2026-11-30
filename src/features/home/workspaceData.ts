import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import { call } from "../inventory/labels";
import type { Activity } from "../activities/activities";

export type CompanyOverview = components["schemas"]["CompanyOverviewItem"];
export type CurrentUser = components["schemas"]["CurrentUserResponse"];

/** Company overview; the key starts with "companies-overview" so activity mutations refresh it. */
export function useCompaniesOverview(enabled = true) {
  return useQuery({
    queryKey: ["companies-overview", "all"],
    enabled,
    retry: false,
    queryFn: () => call(() => api.GET("/api/v1/companies/overview")),
  });
}

/** Advisor performance (admin only); the key starts with "advisor-report". */
export function useAdvisorReport(enabled = true) {
  return useQuery({
    queryKey: ["advisor-report"],
    enabled,
    retry: false,
    queryFn: () => call(() => api.GET("/api/v1/reports/advisors")),
  });
}

export function companyName(company: CompanyOverview) {
  return company.trade_name || company.legal_name;
}

export function roleLabel(role: CurrentUser["role"]) {
  return role === "admin" ? "Administrador" : "Asesor";
}

const DAY = 24 * 60 * 60 * 1000;

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function byDue(a: Activity, b: Activity) {
  return a.due_at.localeCompare(b.due_at);
}

/** Splits pending activities into overdue, due today and upcoming, each sorted by due date. */
export function groupPending(items: Activity[], now = new Date()) {
  const overdue: Activity[] = [];
  const today: Activity[] = [];
  const upcoming: Activity[] = [];
  for (const activity of items) {
    if (activity.status !== "pending") continue;
    const due = new Date(activity.due_at);
    if (activity.overdue || due < now) overdue.push(activity);
    else if (sameDay(due, now)) today.push(activity);
    else upcoming.push(activity);
  }
  const nextWeek = now.getTime() + 7 * DAY;
  return {
    overdue: overdue.sort(byDue),
    today: today.sort(byDue),
    upcoming: upcoming.sort(byDue),
    // Upcoming after today within a week; today's work has its own tile.
    nextSevenDays: upcoming.filter(
      (a) => new Date(a.due_at).getTime() <= nextWeek,
    ).length,
  };
}

/** Done activities, most recently completed first. */
export function recentlyCompleted(items: Activity[], limit = 5) {
  return items
    .filter((activity) => activity.status === "done")
    .sort((a, b) =>
      (b.completed_at ?? b.due_at).localeCompare(a.completed_at ?? a.due_at),
    )
    .slice(0, limit);
}

export function completedWithin(
  items: Activity[],
  days: number,
  now = new Date(),
) {
  const since = now.getTime() - days * DAY;
  return items.filter(
    (activity) =>
      activity.status === "done" &&
      activity.completed_at !== null &&
      new Date(activity.completed_at).getTime() >= since,
  ).length;
}

const MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "set",
  "oct",
  "nov",
  "dic",
];

/** Short es-PE date such as "9 mar", independent of the runtime's ICU data. */
export function shortDate(date: Date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

function startOfWeek(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Weeks start on Monday (getDay: 0 = Sunday).
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** Done activities per week (Monday start) for the last `weeks` weeks, oldest first. */
export function completedPerWeek(
  items: Activity[],
  weeks = 8,
  now = new Date(),
) {
  const current = startOfWeek(now);
  const buckets = Array.from({ length: weeks }, (_, index) => {
    const start = new Date(current);
    start.setDate(current.getDate() - (weeks - 1 - index) * 7);
    return { start, label: `Sem. ${shortDate(start)}`, value: 0 };
  });
  for (const activity of items) {
    if (activity.status !== "done" || !activity.completed_at) continue;
    const week = startOfWeek(new Date(activity.completed_at)).getTime();
    const bucket = buckets.find((b) => b.start.getTime() === week);
    if (bucket) bucket.value += 1;
  }
  return buckets.map(({ label, value }) => ({ label, value }));
}

/** Counts per key, largest first. */
export function countBy<T>(items: T[], key: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

/** "hoy", "ayer", "hace 3 días" or a short date for anything older than a month. */
export function relativeDay(value: string | null, now = new Date()) {
  if (!value) return null;
  const date = new Date(value);
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      DAY,
  );
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 30) return `hace ${days} días`;
  return `el ${shortDate(date)} ${date.getFullYear()}`;
}

export function plural(count: number, singular: string, many: string) {
  return `${count} ${count === 1 ? singular : many}`;
}

/** One plain sentence about today's workload. */
export function daySummary(groups: ReturnType<typeof groupPending>) {
  const parts: string[] = [];
  if (groups.overdue.length > 0)
    parts.push(
      plural(
        groups.overdue.length,
        "actividad vencida",
        "actividades vencidas",
      ),
    );
  if (groups.today.length > 0) parts.push(`${groups.today.length} para hoy`);
  const first =
    parts.length > 0
      ? `Tienes ${parts.join(" y ")}.`
      : "No tienes nada vencido ni para hoy.";
  const next =
    groups.nextSevenDays > 0
      ? `En los próximos 7 días tienes ${groups.nextSevenDays} más.`
      : "No tienes nada agendado para los próximos 7 días.";
  return `${first} ${next}`;
}
