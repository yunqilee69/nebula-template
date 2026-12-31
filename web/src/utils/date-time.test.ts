import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDateTimeToMinutes } from './date-time';

describe('date-time formatting', () => {
  it('formats a precise API timestamp to seconds without changing its wall-clock time', () => {
    expect(formatDateTime('2026-12-30T20:12:10.437045')).toBe('2026-12-30 20:12:10');
  });

  it('formats an API timestamp to minutes when the view does not need seconds', () => {
    expect(formatDateTimeToMinutes('2026-12-30T20:12:59.437045')).toBe('2026-12-30 20:12');
  });

  it('preserves wall-clock times that do not exist in the browser time zone', () => {
    expect(formatDateTime('2026-03-08T02:30:00')).toBe('2026-03-08 02:30:00');
  });

  it('pads missing seconds and also accepts the space separator', () => {
    expect(formatDateTime('2026-12-30 20:12')).toBe('2026-12-30 20:12:00');
  });

  it.each([undefined, null, '', 'not-a-date', '2026-02-29T10:00:00', '2026-12-30T24:00:00', '2026-12-30T20:12:10Z'])(
    'returns a placeholder for %s',
    (value) => {
      expect(formatDateTime(value)).toBe('-');
      expect(formatDateTimeToMinutes(value)).toBe('-');
    },
  );
});
