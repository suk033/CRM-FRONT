const DAY_MS = 24 * 60 * 60 * 1000;

const longDate = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "long",
  timeStyle: "short",
});

/** Full Peruvian-Spanish date, e.g. "1 de enero de 2025, 10:00". */
export function formatLongDate(value: string) {
  return longDate.format(new Date(value));
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function span(days: number) {
  if (days < 30) return plural(days, "día", "días");
  if (days < 365) return plural(Math.round(days / 30), "mes", "meses");
  return plural(Math.round(days / 365), "año", "años");
}

/** Calendar distance in plain words: "hoy", "mañana", "hace 3 días", "en 2 meses". */
export function relativeDay(value: string, now = new Date()) {
  const date = new Date(value);
  const startOf = (day: Date) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((startOf(date) - startOf(now)) / DAY_MS);
  if (days === 0) return "hoy";
  if (days === 1) return "mañana";
  if (days === -1) return "ayer";
  return days > 0 ? `en ${span(days)}` : `hace ${span(-days)}`;
}
