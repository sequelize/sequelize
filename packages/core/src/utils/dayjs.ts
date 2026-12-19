import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);
dayjs.extend(timezone);

const history = new Map<string, boolean>();

export function timeZoneToOffsetString(timeZone: string) {
  if (isValidTimeZone(timeZone)) {
    return dayjs().tz(timeZone).format('Z');
  }

  throw new Error(`Invalid time zone: ${timeZone}`);
}

/**
 * Returns whether the string is the name of a time zone, such as 'America/New_York'.
 * UTC offsets, such as '+05:00', are not: the callers of this function handle them separately.
 *
 * @param tz
 */
export function isValidTimeZone(tz: string) {
  if (history.has(tz)) {
    return history.get(tz);
  }

  let status: boolean;
  try {
    const { timeZone } = new Intl.DateTimeFormat(undefined, { timeZone: tz }).resolvedOptions();

    // Since Node 22, Intl accepts UTC offsets as time zones, and resolves them to '+HH:MM' or '-HH:MM'.
    status = !/^[+-]/.test(timeZone);
  } catch {
    status = false;
  }

  history.set(tz, status);

  return status;
}
