import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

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

const offsetFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Returns the UTC offset of the time zone at the given moment, in minutes.
 * It is not always a whole number: before time zones were standardised, many offsets included seconds.
 *
 * @param time The moment, in milliseconds since the Unix epoch
 * @param timeZone The name of the time zone
 */
export function getTimeZoneOffset(time: number, timeZone: string): number {
  let format = offsetFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
    offsetFormats.set(timeZone, format);
  }

  const match = /([+-])(\d\d):(\d\d)(?::(\d\d))?$/.exec(format.format(time));
  if (!match) {
    return 0;
  }

  const minutes = Number(match[2]) * 60 + Number(match[3]) + Number(match[4] ?? 0) / 60;

  return match[1] === '-' ? -minutes : minutes;
}

const UTC_OFFSET_PATTERN = /^([+-])(\d\d):(\d\d)$/;

export function normalizeTimeZone(tz: string): string {
  try {
    const { timeZone } = new Intl.DateTimeFormat(undefined, { timeZone: tz }).resolvedOptions();

    return UTC_OFFSET_PATTERN.test(timeZone) ? timeZone : tz;
  } catch {
    return tz;
  }
}

export function parseUtcOffset(offset: string): number | null {
  const match = UTC_OFFSET_PATTERN.exec(offset);
  if (!match) {
    return null;
  }

  const minutes = Number(match[2]) * 60 + Number(match[3]);

  return match[1] === '-' ? -minutes : minutes;
}
