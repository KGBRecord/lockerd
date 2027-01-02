// A date as YYYY-MM-DD in the browser's own time zone (toISOString would shift the day).
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
