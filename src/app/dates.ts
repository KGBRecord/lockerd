// Default filter values, in the browser's own time zone (toISOString would shift the day).
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function defaults(now = new Date()) {
  const thursday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7)); // ISO 8601: a week belongs to its Thursday's year
  const year = thursday.getUTCFullYear();
  return {
    start: isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)),
    end: isoDay(now),
    week: String(Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7)),
    year: String(year),
  };
}
