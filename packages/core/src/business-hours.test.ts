import { describe, it, expect } from 'vitest';
import {
  evaluateBusinessHoursStatus,
  sanitizePublicBusinessHours,
  formatBusinessHoursSummary,
} from './business-hours';

const SAMPLE_HOURS = {
  lun: { open: '10:00', close: '20:00', closed: false },
  mar: { open: '10:00', close: '20:00', closed: false },
  mie: { open: '10:00', close: '20:00', closed: false },
  jue: { open: '10:00', close: '20:00', closed: false },
  vie: { open: '10:00', close: '20:00', closed: false },
  sab: { open: '12:00', close: '20:00', closed: false },
  dom: { open: '10:00', close: '14:00', closed: true },
};

describe('Business Hours Evaluator', () => {
  it('treats unchecked/closed day as closed even when open/close strings remain', () => {
    // Sunday 2026-11-29 11:30 America/Los_Angeles (19:30 UTC)
    const sundayNoon = new Date('2026-11-29T19:30:00Z');
    const status = evaluateBusinessHoursStatus(SAMPLE_HOURS, 'America/Los_Angeles', sundayNoon);
    expect(status?.dayKey).toBe('dom');
    expect(status?.isClosedDay).toBe(true);
    expect(status?.isOpen).toBe(false);
  });

  it('returns open during active weekday hours in business timezone', () => {
    // Monday 2026-11-30 15:00 America/Los_Angeles (23:00 UTC)
    const mondayAfternoon = new Date('2026-11-30T23:00:00Z');
    const status = evaluateBusinessHoursStatus(SAMPLE_HOURS, 'America/Los_Angeles', mondayAfternoon);
    expect(status?.dayKey).toBe('lun');
    expect(status?.isClosedDay).toBe(false);
    expect(status?.isOpen).toBe(true);
  });

  it('returns closed after closing time in business timezone', () => {
    // Monday 2026-11-30 22:25 America/Los_Angeles (2026-12-01T06:25:00Z)
    const mondayLate = new Date('2026-12-01T06:25:00Z');
    const status = evaluateBusinessHoursStatus(SAMPLE_HOURS, 'America/Los_Angeles', mondayLate);
    expect(status?.dayKey).toBe('lun');
    expect(status?.isClosedDay).toBe(false);
    expect(status?.isOpen).toBe(false);
  });

  it('clears open/close times on closed days in public projections', () => {
    const sanitized = sanitizePublicBusinessHours(SAMPLE_HOURS);
    expect(sanitized?.dom).toEqual({ open: '', close: '', closed: true });
    expect(sanitized?.lun).toEqual({ open: '10:00', close: '20:00', closed: false });
  });

  it('formats weekly schedule summary explicitly marking closed days', () => {
    const summary = formatBusinessHoursSummary(SAMPLE_HOURS);
    expect(summary).toBe('Lun-Vie: 10:00-20:00 · Sáb: 12:00-20:00 · Dom: Cerrado');
  });
});
