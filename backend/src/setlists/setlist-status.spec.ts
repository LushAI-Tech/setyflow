import { describe, expect, it } from 'vitest';
import { effectiveStatus, today } from './setlist-status.js';

describe('effectiveStatus', () => {
  const on = '2026-12-11';

  it('counts a setlist whose date has passed as performed', () => {
    expect(
      effectiveStatus({ status: 'draft', eventDate: '2026-12-10' }, on),
    ).toBe('performed');
    expect(
      effectiveStatus({ status: 'ready', eventDate: '2025-01-31' }, on),
    ).toBe('performed');
  });

  it('keeps the status on the day itself, later, and without a date', () => {
    expect(effectiveStatus({ status: 'ready', eventDate: on }, on)).toBe(
      'ready',
    );
    expect(
      effectiveStatus({ status: 'draft', eventDate: '2027-01-01' }, on),
    ).toBe('draft');
    expect(effectiveStatus({ status: 'draft', eventDate: null }, on)).toBe(
      'draft',
    );
    expect(effectiveStatus({ status: 'performed', eventDate: null }, on)).toBe(
      'performed',
    );
  });
});

describe('today', () => {
  it('is the local date, zero-padded', () => {
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
