export interface WeeklyHoursDay {
  open?: string;
  close?: string;
  closed?: boolean;
  isOpen?: boolean;
}

export type DayKey = 'lun' | 'mar' | 'mie' | 'jue' | 'vie' | 'sab' | 'dom';

export interface BusinessOpenStatus {
  isOpen: boolean;
  isClosedDay: boolean;
  dayKey: DayKey;
  todayOpen?: string;
  todayClose?: string;
}

const ORDERED_DAYS: DayKey[] = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];

const DAY_LABELS_ES: Record<DayKey, string> = {
  lun: 'Lun',
  mar: 'Mar',
  mie: 'Mié',
  jue: 'Jue',
  vie: 'Vie',
  sab: 'Sáb',
  dom: 'Dom',
};

const WEEKDAY_TO_KEY: Record<string, DayKey> = {
  sun: 'dom',
  mon: 'lun',
  tue: 'mar',
  wed: 'mie',
  thu: 'jue',
  fri: 'vie',
  sat: 'sab',
};

const DAY_KEY_ALIASES: Record<DayKey, string[]> = {
  lun: ['lun', 'mon', 'monday', 'lunes'],
  mar: ['mar', 'tue', 'tuesday', 'martes'],
  mie: ['mie', 'wed', 'wednesday', 'miercoles', 'miércoles'],
  jue: ['jue', 'thu', 'thursday', 'jueves'],
  vie: ['vie', 'fri', 'friday', 'viernes'],
  sab: ['sab', 'sat', 'saturday', 'sabado', 'sábado'],
  dom: ['dom', 'sun', 'sunday', 'domingo'],
};

function parseTimeToMinutes(raw?: string): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

function getDayEntry(
  hours: Record<string, WeeklyHoursDay>,
  dayKey: DayKey
): WeeklyHoursDay | undefined {
  if (hours[dayKey]) return hours[dayKey];
  const lowerMap = new Map<string, WeeklyHoursDay>();
  for (const [k, v] of Object.entries(hours)) {
    lowerMap.set(k.toLowerCase(), v);
  }
  for (const alias of DAY_KEY_ALIASES[dayKey]) {
    const found = lowerMap.get(alias);
    if (found) return found;
  }
  return undefined;
}

function isDayExplicitlyClosed(entry?: WeeklyHoursDay): boolean {
  if (!entry) return true;
  if (entry.closed === true || entry.isOpen === false) return true;
  const openMin = parseTimeToMinutes(entry.open);
  const closeMin = parseTimeToMinutes(entry.close);
  return openMin === null || closeMin === null;
}

function getLocalClockInTimeZone(
  now: Date,
  timeZone?: string | null
): { dayKey: DayKey; minutes: number } {
  const jsDayToKey: DayKey[] = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(now);

      const weekdayRaw = parts.find((p) => p.type === 'weekday')?.value?.toLowerCase().slice(0, 3) || '';
      const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value);
      const minuteRaw = Number(parts.find((p) => p.type === 'minute')?.value);
      const dayKey = WEEKDAY_TO_KEY[weekdayRaw];
      if (dayKey && Number.isFinite(hourRaw) && Number.isFinite(minuteRaw)) {
        return {
          dayKey,
          minutes: (hourRaw % 24) * 60 + minuteRaw,
        };
      }
    } catch {
      // Fall back to runtime local time if timeZone is invalid
    }
  }
  return {
    dayKey: jsDayToKey[now.getDay()],
    minutes: now.getHours() * 60 + now.getMinutes(),
  };
}

function getPreviousDayKey(dayKey: DayKey): DayKey {
  const idx = ORDERED_DAYS.indexOf(dayKey);
  return ORDERED_DAYS[(idx + 6) % 7];
}

/**
 * Evaluates whether a business is open at `now` based strictly on its weekly
 * `hours` map and optional IANA `timeZone`. Unchecked days (`closed: true`)
 * always evaluate as closed.
 */
export function evaluateBusinessHoursStatus(
  hours?: Record<string, WeeklyHoursDay> | null,
  timeZone?: string | null,
  now: Date = new Date()
): BusinessOpenStatus | null {
  if (!hours || typeof hours !== 'object' || Object.keys(hours).length === 0) {
    return null;
  }

  const { dayKey, minutes: nowMin } = getLocalClockInTimeZone(now, timeZone);
  const todayEntry = getDayEntry(hours, dayKey);

  // Check if an overnight shift from yesterday is still open right now
  const prevKey = getPreviousDayKey(dayKey);
  const prevEntry = getDayEntry(hours, prevKey);
  if (!isDayExplicitlyClosed(prevEntry)) {
    const prevOpen = parseTimeToMinutes(prevEntry?.open)!;
    const prevClose = parseTimeToMinutes(prevEntry?.close)!;
    if (prevClose < prevOpen && nowMin < prevClose) {
      return {
        isOpen: true,
        isClosedDay: isDayExplicitlyClosed(todayEntry),
        dayKey,
        todayOpen: prevEntry?.open,
        todayClose: prevEntry?.close,
      };
    }
  }

  if (isDayExplicitlyClosed(todayEntry)) {
    return {
      isOpen: false,
      isClosedDay: true,
      dayKey,
    };
  }

  const openMin = parseTimeToMinutes(todayEntry?.open)!;
  const closeMin = parseTimeToMinutes(todayEntry?.close)!;

  let isOpen = false;
  if (openMin === closeMin) {
    isOpen = true;
  } else if (openMin < closeMin) {
    isOpen = nowMin >= openMin && nowMin < closeMin;
  } else {
    isOpen = nowMin >= openMin;
  }

  return {
    isOpen,
    isClosedDay: false,
    dayKey,
    todayOpen: todayEntry?.open,
    todayClose: todayEntry?.close,
  };
}

/**
 * Normalizes weekly hours for public projections so any closed day (`closed: true`)
 * explicitly clears open/close times and cannot be misread as open by any client.
 */
export function sanitizePublicBusinessHours(
  hours?: Record<string, WeeklyHoursDay> | null
): Record<DayKey, { open: string; close: string; closed: boolean }> | null {
  if (!hours || typeof hours !== 'object' || Object.keys(hours).length === 0) {
    return null;
  }

  const out = {} as Record<DayKey, { open: string; close: string; closed: boolean }>;
  for (const key of ORDERED_DAYS) {
    const entry = getDayEntry(hours, key);
    if (isDayExplicitlyClosed(entry)) {
      out[key] = { open: '', close: '', closed: true };
    } else {
      out[key] = {
        open: String(entry?.open || '').trim(),
        close: String(entry?.close || '').trim(),
        closed: false,
      };
    }
  }
  return out;
}

/**
 * Builds a concise human-readable Spanish schedule summary where closed days
 * are explicitly labeled as "Cerrado".
 */
export function formatBusinessHoursSummary(
  hours?: Record<string, WeeklyHoursDay> | null
): string | null {
  const sanitized = sanitizePublicBusinessHours(hours);
  if (!sanitized) return null;

  const parts: string[] = [];
  let i = 0;
  while (i < ORDERED_DAYS.length) {
    const startKey = ORDERED_DAYS[i];
    const startVal = sanitized[startKey];
    const signature = startVal.closed ? 'CLOSED' : `${startVal.open}-${startVal.close}`;

    let j = i;
    while (j + 1 < ORDERED_DAYS.length) {
      const nextVal = sanitized[ORDERED_DAYS[j + 1]];
      const nextSig = nextVal.closed ? 'CLOSED' : `${nextVal.open}-${nextVal.close}`;
      if (nextSig !== signature) break;
      j++;
    }

    const daySpan =
      i === j
        ? DAY_LABELS_ES[startKey]
        : `${DAY_LABELS_ES[startKey]}-${DAY_LABELS_ES[ORDERED_DAYS[j]]}`;
    const valueLabel = startVal.closed ? 'Cerrado' : `${startVal.open}-${startVal.close}`;
    parts.push(`${daySpan}: ${valueLabel}`);
    i = j + 1;
  }

  return parts.join(' · ');
}
