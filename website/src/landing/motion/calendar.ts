/** Times as the page shows them: a weekday and a clock, counted in seconds from Monday's midnight. */

export const minute = 60;
export const hour = 60 * minute;
export const day = 24 * hour;

export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const twoDigits = (value: number) => String(Math.floor(value)).padStart(2, '0');

/** `Thu 10:42`. */
export function weekTime(seconds: number): string {
  const weekday = weekdays[Math.floor(seconds / day) % weekdays.length];
  return `${weekday} ${twoDigits((seconds % day) / hour)}:${twoDigits((seconds % hour) / minute)}`;
}

/** A length of time in its two largest units: `2d 4h`, `47m`. */
export function duration(seconds: number): string {
  const [days, hours, minutes] = [seconds / day, (seconds % day) / hour, (seconds % hour) / minute];
  if (days >= 1) {
    return `${Math.floor(days)}d ${Math.floor(hours)}h`;
  }
  return hours >= 1 ? `${Math.floor(hours)}h ${twoDigits(minutes)}m` : `${Math.floor(minutes)}m`;
}
