// The institute runs on Philippine time (UTC+08:00, no daylight saving).
const OFFSET = '+08:00';
export const TZ = 'Asia/Manila';

export const dayOf = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
export const hourOf = (d: Date) => (d.getUTCHours() + 8) % 24;
export const timeOf = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(11, 16);
export const today = () => dayOf(new Date());
export const at = (day: string, time = '00:00') => new Date(`${day}T${time}:00${OFFSET}`);
export const dayRange = (from: string, to = from) => ({ gte: at(from), lt: new Date(at(to).getTime() + 86400_000) });
