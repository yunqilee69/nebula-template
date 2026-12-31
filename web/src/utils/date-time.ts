const DATE_TIME_PATTERN = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/;
const INVALID_DATE_TIME = '-';

function localDateTimeParts(value: string | null | undefined) {
  const match = DATE_TIME_PATTERN.exec(value ?? '');
  if (!match) {
    return null;
  }

  const [, date, hourMinute, seconds = '00'] = match;
  // Use UTC only to validate the components, so the browser's time zone and DST never affect display.
  const validationInput = `${date}T${hourMinute}:${seconds}.000Z`;
  const parsed = new Date(validationInput);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === validationInput
    ? { date, hourMinute, seconds }
    : null;
}

export function formatDateTime(value: string | null | undefined): string {
  const parts = localDateTimeParts(value);
  return parts ? `${parts.date} ${parts.hourMinute}:${parts.seconds}` : INVALID_DATE_TIME;
}

export function formatDateTimeToMinutes(value: string | null | undefined): string {
  const parts = localDateTimeParts(value);
  return parts ? `${parts.date} ${parts.hourMinute}` : INVALID_DATE_TIME;
}
