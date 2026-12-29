export const LAGOS_TIMEZONE = "Africa/Lagos";
const LAGOS_OFFSET_MS = 60 * 60 * 1000; // Africa/Lagos is permanently UTC+01:00 (no DST)

export type AnalyticsRange = "today" | "7d" | "30d" | "90d" | "this_year" | "custom";
export type BucketGranularity = "hour" | "day" | "month";

export interface AnalyticsWindow {
  range: AnalyticsRange;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  fromDay: string;
  toDay: string;
  granularity: BucketGranularity;
  label: string;
}

const VALID_RANGES = new Set<AnalyticsRange>(["today", "7d", "30d", "90d", "this_year", "custom"]);

export function lagosDayKey(date: Date): string {
  return new Date(date.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

export function lagosHourKey(date: Date): string {
  return new Date(date.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 13);
}

export function lagosMonthKey(date: Date): string {
  return new Date(date.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 7);
}

export function isValidDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseLagosDayStart(dayKey: string): Date {
  if (!isValidDayKey(dayKey)) throw new Error("Invalid start date. Use YYYY-MM-DD.");
  return new Date(`${dayKey}T00:00:00.000+01:00`);
}

export function parseLagosDayEnd(dayKey: string): Date {
  if (!isValidDayKey(dayKey)) throw new Error("Invalid end date. Use YYYY-MM-DD.");
  return new Date(`${dayKey}T23:59:59.999+01:00`);
}

function shiftLagosDay(dayKey: string, deltaDays: number): string {
  const base = new Date(`${dayKey}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

export function resolveAnalyticsWindow(params: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  now?: Date;
}): AnalyticsWindow {
  const now = params.now ?? new Date();
  const rawRange = (params.range || "7d").trim() as AnalyticsRange;
  if (!VALID_RANGES.has(rawRange)) {
    throw new Error("Invalid range parameter.");
  }

  const todayKey = lagosDayKey(now);
  let fromDay = todayKey;
  let toDay = todayKey;
  let start: Date;
  let end: Date = now;
  let granularity: BucketGranularity = "day";
  let label = "Last 7 days";

  switch (rawRange) {
    case "today": {
      start = parseLagosDayStart(todayKey);
      granularity = "hour";
      label = "Today";
      break;
    }
    case "7d": {
      fromDay = shiftLagosDay(todayKey, -6);
      start = parseLagosDayStart(fromDay);
      granularity = "day";
      label = "Last 7 days";
      break;
    }
    case "30d": {
      fromDay = shiftLagosDay(todayKey, -29);
      start = parseLagosDayStart(fromDay);
      granularity = "day";
      label = "Last 30 days";
      break;
    }
    case "90d": {
      fromDay = shiftLagosDay(todayKey, -89);
      start = parseLagosDayStart(fromDay);
      granularity = "day";
      label = "Last 90 days";
      break;
    }
    case "this_year": {
      fromDay = `${todayKey.slice(0, 4)}-01-01`;
      start = parseLagosDayStart(fromDay);
      granularity = "month";
      label = `This year (${todayKey.slice(0, 4)})`;
      break;
    }
    case "custom": {
      const fromInput = (params.from || "").trim();
      const toInput = (params.to || "").trim();
      if (!fromInput || !toInput) {
        throw new Error("Provide both 'from' and 'to' dates for a custom range.");
      }
      start = parseLagosDayStart(fromInput);
      const customEnd = parseLagosDayEnd(toInput);
      if (start.getTime() > customEnd.getTime()) {
        throw new Error("Start date must be on or before end date.");
      }
      const spanDays = Math.ceil((customEnd.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
      if (spanDays > 3660) {
        throw new Error("Custom range cannot exceed 10 years.");
      }
      fromDay = fromInput;
      toDay = toInput;
      end = customEnd.getTime() > now.getTime() && toInput === todayKey ? now : customEnd;
      granularity = spanDays <= 2 ? "hour" : spanDays <= 120 ? "day" : "month";
      label = `${fromDay} to ${toDay}`;
      break;
    }
  }

  const durationMs = Math.max(60 * 1000, end.getTime() - start.getTime());
  const prevEnd = start;
  const prevStart = new Date(start.getTime() - durationMs);

  return {
    range: rawRange,
    start,
    end,
    prevStart,
    prevEnd,
    fromDay,
    toDay,
    granularity,
    label,
  };
}

export function buildTimeBuckets(window: AnalyticsWindow): Array<{ key: string; label: string }> {
  const buckets: Array<{ key: string; label: string }> = [];
  if (window.granularity === "hour") {
    const startHour = lagosHourKey(window.start);
    const endHour = lagosHourKey(window.end);
    let cursor = new Date(`${startHour}:00:00.000+01:00`);
    const limit = new Date(`${endHour}:00:00.000+01:00`);
    while (cursor.getTime() <= limit.getTime() && buckets.length < 72) {
      const key = lagosHourKey(cursor);
      buckets.push({ key, label: `${key.slice(11, 13)}:00` });
      cursor = new Date(cursor.getTime() + 60 * 60 * 1000);
    }
    return buckets;
  }

  if (window.granularity === "month") {
    let year = Number(window.fromDay.slice(0, 4));
    let month = Number(window.fromDay.slice(5, 7));
    const endKey = window.toDay.slice(0, 7);
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    while (`${year}-${String(month).padStart(2, "0")}` <= endKey && buckets.length < 120) {
      const key = `${year}-${String(month).padStart(2, "0")}`;
      buckets.push({ key, label: `${monthNames[month - 1]} ${String(year).slice(2)}` });
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    return buckets;
  }

  let day = window.fromDay;
  while (day <= window.toDay && buckets.length < 130) {
    const d = new Date(`${day}T12:00:00.000Z`);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    buckets.push({ key: day, label });
    day = shiftLagosDay(day, 1);
  }
  return buckets;
}

export function bucketKeyForDate(date: Date, granularity: BucketGranularity): string {
  if (granularity === "hour") return lagosHourKey(date);
  if (granularity === "month") return lagosMonthKey(date);
  return lagosDayKey(date);
}
