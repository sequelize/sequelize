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

const wallClockFormats = new Map<string, Intl.DateTimeFormat>();

function toWallClock(time: number, timeZone: string): number {
  let format = wallClockFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    wallClockFormats.set(timeZone, format);
  }

  const parts = Object.fromEntries(
    format.formatToParts(time).map(({ type, value }) => [type, value]),
  );

  const wallClock = new Date(0);
  wallClock.setUTCFullYear(
    parts.era === 'BC' ? 1 - Number(parts.year) : Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
  );

  return wallClock.setUTCHours(
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
    new Date(time).getUTCMilliseconds(),
  );
}

const DAY_IN_MS = 86_400_000;

/**
 * Returns the instant at which clocks in the time zone show the given wall-clock time.
 * A time that is skipped by a clock change moves forward, and of a time that occurs twice the first one is returned.
 *
 * Unlike `dayjs.tz`, this is also correct before 1970 (dayjs is off by a second if the time has milliseconds)
 * and for years below 100.
 *
 * @param wallClock The wall-clock time, in the UTC fields of the date
 * @param timeZone The name of the time zone
 */
export function wallClockToDate(wallClock: Date, timeZone: string): Date {
  const time = wallClock.getTime();
  const getOffset = (instant: number) => toWallClock(instant, timeZone) - instant;

  const offsetBefore = getOffset(time - DAY_IN_MS);
  const offsetAfter = getOffset(time + DAY_IN_MS);
  const isAfterChange =
    offsetBefore !== offsetAfter &&
    getOffset(time - offsetBefore) !== offsetBefore &&
    getOffset(time - offsetAfter) === offsetAfter;

  return new Date(time - (isAfterChange ? offsetAfter : offsetBefore));
}
