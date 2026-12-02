// Small date and text formatters for the Expeditions pages. Dates are 'YYYY-MM-DD'; everything is formatted in UTC so a
// calendar day never shifts with the viewer's time zone.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const monthDay = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
export const monthYear = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
export const withWeekday = (d: string) => `${DAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${monthDay(d)}`;
/** "Jun – Aug" (or "Dec 2026 – Feb 2027" across a year) */
export const rangeLabel = (start: string, end: string) =>
	start.slice(0, 4) === end.slice(0, 4) ? `${MONTHS[Number(start.slice(5, 7)) - 1]} – ${MONTHS[Number(end.slice(5, 7)) - 1]}` : `${monthYear(start)} – ${monthYear(end)}`;
/** 220 -> "3h 40m", 45 -> "45m", 0 -> "0m" */
export const duration = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` : `${minutes}m`);
export const TRACK_LABEL = { body: 'Body', brain: 'Brain', build: 'Build' } as const;
