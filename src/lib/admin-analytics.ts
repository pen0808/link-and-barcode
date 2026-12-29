import { Prisma } from "@prisma/client";
import { prisma, withPrismaRetry } from "@/lib/prisma";
import { BARCODE_FORMAT_MAP, type BarcodeFormatId } from "@/components/barcode/barcode-config";
import {
  buildTimeBuckets,
  lagosDayKey,
  parseLagosDayStart,
  type AnalyticsWindow,
} from "@/lib/analytics-dates";

// Keep per-request concurrency equal to the bounded Prisma pool size so queries
// never pile up waiting on pool connections (which triggers P2024).
const ANALYTICS_DB_CONCURRENCY = 3;

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function shiftDay(dayKey: string, delta: number) {
  const d = new Date(`${dayKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// Bind a JS Date as a UTC wall-clock `timestamp without time zone` (matching
// Prisma's Postgres column type) so comparisons stay session-TimeZone independent
// and can use the existing btree indexes on createdAt / clickedAt / firstSeenAt.
function utcTimestamp(date: Date): Prisma.Sql {
  return Prisma.sql`${date.toISOString()}::timestamptz AT TIME ZONE 'UTC'`;
}

async function runBounded(
  tasks: Array<() => Promise<unknown>>,
  concurrency = ANALYTICS_DB_CONCURRENCY
): Promise<unknown[]> {
  const results: unknown[] = new Array(tasks.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < tasks.length) {
      const index = nextIndex++;
      results[index] = await tasks[index]();
    }
  }

  const workerCount = Math.min(concurrency, tasks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

// Analytics cards are independent read-only aggregates; wrapping them in an
// interactive/batch $transaction would pin one connection and serialize every
// query. Instead we push aggregation into Postgres (FILTER / COUNT DISTINCT),
// return tiny aggregate rows, and run them at bounded concurrency. Each single
// read query is retried individually only on transient connection drops.
export async function getAdminAnalytics(options: {
  window: AnalyticsWindow;
  page?: number;
  pageSize?: number;
}) {
  const { window } = options;
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.min(50, Math.max(5, Math.floor(options.pageSize ?? 10)));
  const { start, end, prevStart, prevEnd } = window;

  const todayKey = lagosDayKey(new Date());
  const dailyStart = parseLagosDayStart(todayKey);
  const weeklyStart = parseLagosDayStart(shiftDay(todayKey, -6));
  const monthlyStart = parseLagosDayStart(shiftDay(todayKey, -29));

  const bucketFormat =
    window.granularity === "hour" ? 'YYYY-MM-DD"T"HH24' : window.granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";

  type EventTotalsRow = {
    pageViews: number;
    prevPageViews: number;
    allTimePageViews: number;
    qrGenerated: number;
    prevQrGenerated: number;
    allTimeQrGenerated: number;
    qrDownloaded: number;
    prevQrDownloaded: number;
    allTimeQrDownloaded: number;
    barcodeGenerated: number;
    prevBarcodeGenerated: number;
    allTimeBarcodeGenerated: number;
    barcodeDownloaded: number;
    prevBarcodeDownloaded: number;
    allTimeBarcodeDownloaded: number;
    uniqueVisitors: number;
    prevUniqueVisitors: number;
    uniqueLinkVisitors: number;
    dailyVisitors: number;
    weeklyVisitors: number;
    monthlyVisitors: number;
  };

  type OtherTotalsRow = {
    clicksCount: number;
    prevClicksCount: number;
    allTimeClicks: number;
    qrScansCount: number;
    allTimeQrScans: number;
    dailyClicks: number;
    weeklyClicks: number;
    monthlyClicks: number;
    linksCreated: number;
    prevLinksCreated: number;
    allTimeLinks: number;
    allTimeVisitors: number;
    newVisitors: number;
  };

  type EventSeriesRow = {
    key: string;
    visitors: number;
    pageViews: number;
    qrGenerated: number;
    barcodeGenerated: number;
    qrDownloads: number;
    barcodeDownloads: number;
  };

  type ClickSeriesRow = { key: string; linkId: string; clicks: number };
  type LinkSeriesRow = { key: string; linksCreated: number };
  type DistinctCountRow = { kind: "page" | "device" | "country" | "link"; key: string; visitors: number };

  const linkSelect = {
    id: true,
    code: true,
    originalUrl: true,
    title: true,
    isActive: true,
    expiresAt: true,
    createdAt: true,
    _count: { select: { clicks: true } },
  } as const;

  const requestedSkip = (page - 1) * pageSize;

  const tasks = [
    () =>
      withPrismaRetry(() => prisma.$queryRaw<EventTotalsRow[]>`
        SELECT
          COUNT(*) FILTER (WHERE "eventType" = 'page_view' AND "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "pageViews",
          COUNT(*) FILTER (WHERE "eventType" = 'page_view' AND "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevPageViews",
          COUNT(*) FILTER (WHERE "eventType" = 'page_view')::int AS "allTimePageViews",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_generated' AND "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "qrGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_generated' AND "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevQrGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_generated')::int AS "allTimeQrGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_downloaded' AND "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "qrDownloaded",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_downloaded' AND "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevQrDownloaded",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_downloaded')::int AS "allTimeQrDownloaded",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_generated' AND "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "barcodeGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_generated' AND "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevBarcodeGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_generated')::int AS "allTimeBarcodeGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_downloaded' AND "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "barcodeDownloaded",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_downloaded' AND "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevBarcodeDownloaded",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_downloaded')::int AS "allTimeBarcodeDownloaded",
          COUNT(DISTINCT "visitorId") FILTER (WHERE "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "uniqueVisitors",
          COUNT(DISTINCT "visitorId") FILTER (WHERE "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevUniqueVisitors",
          COUNT(DISTINCT "visitorId") FILTER (WHERE "eventType" = 'short_link_clicked' AND "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "uniqueLinkVisitors",
          COUNT(DISTINCT "visitorId") FILTER (WHERE "createdAt" >= ${utcTimestamp(dailyStart)})::int AS "dailyVisitors",
          COUNT(DISTINCT "visitorId") FILTER (WHERE "createdAt" >= ${utcTimestamp(weeklyStart)})::int AS "weeklyVisitors",
          COUNT(DISTINCT "visitorId") FILTER (WHERE "createdAt" >= ${utcTimestamp(monthlyStart)})::int AS "monthlyVisitors"
        FROM "AnalyticsEvent"
      `),
    () =>
      withPrismaRetry(() => prisma.$queryRaw<OtherTotalsRow[]>`
        WITH click_agg AS (
          SELECT
            COUNT(*) FILTER (WHERE "clickedAt" >= ${utcTimestamp(start)} AND "clickedAt" <= ${utcTimestamp(end)})::int AS "clicksCount",
            COUNT(*) FILTER (WHERE "clickedAt" >= ${utcTimestamp(prevStart)} AND "clickedAt" < ${utcTimestamp(prevEnd)})::int AS "prevClicksCount",
            COUNT(*)::int AS "allTimeClicks",
            COUNT(*) FILTER (WHERE "source" = 'qr' AND "clickedAt" >= ${utcTimestamp(start)} AND "clickedAt" <= ${utcTimestamp(end)})::int AS "qrScansCount",
            COUNT(*) FILTER (WHERE "source" = 'qr')::int AS "allTimeQrScans",
            COUNT(*) FILTER (WHERE "clickedAt" >= ${utcTimestamp(dailyStart)})::int AS "dailyClicks",
            COUNT(*) FILTER (WHERE "clickedAt" >= ${utcTimestamp(weeklyStart)})::int AS "weeklyClicks",
            COUNT(*) FILTER (WHERE "clickedAt" >= ${utcTimestamp(monthlyStart)})::int AS "monthlyClicks"
          FROM "Click"
        ),
        link_agg AS (
          SELECT
            COUNT(*) FILTER (WHERE "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)})::int AS "linksCreated",
            COUNT(*) FILTER (WHERE "createdAt" >= ${utcTimestamp(prevStart)} AND "createdAt" < ${utcTimestamp(prevEnd)})::int AS "prevLinksCreated",
            COUNT(*)::int AS "allTimeLinks"
          FROM "Link"
        )
        SELECT
          c.*,
          l.*,
          (SELECT COUNT(*)::int FROM "Visitor") AS "allTimeVisitors",
          (
            SELECT COUNT(*)::int
            FROM "Visitor" v
            WHERE v."firstSeenAt" >= ${utcTimestamp(start)}
              AND v."firstSeenAt" <= ${utcTimestamp(end)}
              AND EXISTS (
                SELECT 1
                FROM "AnalyticsEvent" e
                WHERE e."visitorId" = v."id"
                  AND e."createdAt" >= ${utcTimestamp(start)}
                  AND e."createdAt" <= ${utcTimestamp(end)}
              )
          ) AS "newVisitors"
        FROM click_agg c CROSS JOIN link_agg l
      `),
    () =>
      withPrismaRetry(() => prisma.$queryRaw<EventSeriesRow[]>`
        SELECT
          to_char("createdAt" + INTERVAL '1 hour', ${bucketFormat}) AS "key",
          COUNT(DISTINCT "visitorId")::int AS "visitors",
          COUNT(*) FILTER (WHERE "eventType" = 'page_view')::int AS "pageViews",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_generated')::int AS "qrGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_generated')::int AS "barcodeGenerated",
          COUNT(*) FILTER (WHERE "eventType" = 'qr_downloaded')::int AS "qrDownloads",
          COUNT(*) FILTER (WHERE "eventType" = 'barcode_downloaded')::int AS "barcodeDownloads"
        FROM "AnalyticsEvent"
        WHERE "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)}
        GROUP BY 1
      `),
    () =>
      withPrismaRetry(() => prisma.$queryRaw<ClickSeriesRow[]>`
        SELECT
          to_char("clickedAt" + INTERVAL '1 hour', ${bucketFormat}) AS "key",
          "linkId",
          COUNT(*)::int AS "clicks"
        FROM "Click"
        WHERE "clickedAt" >= ${utcTimestamp(start)} AND "clickedAt" <= ${utcTimestamp(end)}
        GROUP BY 1, "linkId"
      `),
    () =>
      withPrismaRetry(() => prisma.$queryRaw<LinkSeriesRow[]>`
        SELECT
          to_char("createdAt" + INTERVAL '1 hour', ${bucketFormat}) AS "key",
          COUNT(*)::int AS "linksCreated"
        FROM "Link"
        WHERE "createdAt" >= ${utcTimestamp(start)} AND "createdAt" <= ${utcTimestamp(end)}
        GROUP BY 1
      `),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["pagePath"],
          where: { eventType: "page_view", pagePath: { not: null }, createdAt: { gte: start, lte: end } },
          _count: { _all: true },
          orderBy: { _count: { pagePath: "desc" } },
          take: 15,
        })
      ),
    () =>
      withPrismaRetry(() => prisma.$queryRaw<DistinctCountRow[]>`
        SELECT 'page'::text AS kind, "pagePath" AS key, COUNT(DISTINCT "visitorId")::int AS visitors
        FROM "AnalyticsEvent"
        WHERE "eventType" = 'page_view'
          AND "pagePath" IS NOT NULL
          AND "visitorId" IS NOT NULL
          AND "createdAt" >= ${utcTimestamp(start)}
          AND "createdAt" <= ${utcTimestamp(end)}
        GROUP BY "pagePath"
        UNION ALL
        SELECT 'device'::text AS kind, "device" AS key, COUNT(DISTINCT "visitorId")::int AS visitors
        FROM "AnalyticsEvent"
        WHERE "device" IS NOT NULL
          AND "visitorId" IS NOT NULL
          AND "createdAt" >= ${utcTimestamp(start)}
          AND "createdAt" <= ${utcTimestamp(end)}
        GROUP BY "device"
        UNION ALL
        SELECT 'country'::text AS kind, "country" AS key, COUNT(DISTINCT "visitorId")::int AS visitors
        FROM "AnalyticsEvent"
        WHERE "country" IS NOT NULL
          AND "visitorId" IS NOT NULL
          AND "createdAt" >= ${utcTimestamp(start)}
          AND "createdAt" <= ${utcTimestamp(end)}
        GROUP BY "country"
        UNION ALL
        SELECT 'link'::text AS kind, "resourceId" AS key, COUNT(DISTINCT "visitorId")::int AS visitors
        FROM "AnalyticsEvent"
        WHERE "eventType" = 'short_link_clicked'
          AND "resourceId" IS NOT NULL
          AND "visitorId" IS NOT NULL
          AND "createdAt" >= ${utcTimestamp(start)}
          AND "createdAt" <= ${utcTimestamp(end)}
        GROUP BY "resourceId"
      `),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["source"],
          where: { eventType: "qr_generated", createdAt: { gte: start, lte: end } },
          _count: { _all: true },
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["optionSummary"],
          where: { eventType: "qr_generated", optionSummary: { not: null }, createdAt: { gte: start, lte: end } },
          _count: { _all: true },
          orderBy: { _count: { optionSummary: "desc" } },
          take: 10,
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["exportFormat"],
          where: { eventType: "qr_downloaded", exportFormat: { not: null }, createdAt: { gte: start, lte: end } },
          _count: { _all: true },
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["format"],
          where: { eventType: "barcode_generated", format: { not: null }, createdAt: { gte: start, lte: end } },
          _count: { _all: true },
          orderBy: { _count: { format: "desc" } },
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["format"],
          where: { eventType: "barcode_downloaded", format: { not: null }, createdAt: { gte: start, lte: end } },
          _count: { _all: true },
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.analyticsEvent.groupBy({
          by: ["exportFormat"],
          where: { eventType: "barcode_downloaded", exportFormat: { not: null }, createdAt: { gte: start, lte: end } },
          _count: { _all: true },
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.link.findMany({
          select: linkSelect,
          orderBy: [{ clicks: { _count: "desc" } }, { createdAt: "desc" }],
          take: 250,
        })
      ),
    () =>
      withPrismaRetry(() =>
        prisma.link.findMany({
          select: linkSelect,
          orderBy: { createdAt: "desc" },
          skip: requestedSkip,
          take: pageSize,
        })
      ),
  ];

  const [
    eventTotalsRows,
    otherTotalsRows,
    eventSeriesRows,
    clickSeriesRows,
    linkSeriesRows,
    pageGroupRows,
    distinctCountRows,
    qrSourceRows,
    qrOptionRows,
    qrExportRows,
    barcodeFormatGenRows,
    barcodeFormatDlRows,
    barcodeExportRows,
    allCatalogLinks,
    requestedRecentLinks,
  ] = (await runBounded(tasks)) as [
    EventTotalsRow[],
    OtherTotalsRow[],
    EventSeriesRow[],
    ClickSeriesRow[],
    LinkSeriesRow[],
    Array<{ pagePath: string | null; _count: { _all: number } }>,
    DistinctCountRow[],
    Array<{ source: string | null; _count: { _all: number } }>,
    Array<{ optionSummary: string | null; _count: { _all: number } }>,
    Array<{ exportFormat: string | null; _count: { _all: number } }>,
    Array<{ format: string | null; _count: { _all: number } }>,
    Array<{ format: string | null; _count: { _all: number } }>,
    Array<{ exportFormat: string | null; _count: { _all: number } }>,
    Array<{
      id: string;
      code: string;
      originalUrl: string;
      title: string | null;
      isActive: boolean;
      expiresAt: Date | null;
      createdAt: Date;
      _count: { clicks: number };
    }>,
    Array<{
      id: string;
      code: string;
      originalUrl: string;
      title: string | null;
      isActive: boolean;
      expiresAt: Date | null;
      createdAt: Date;
      _count: { clicks: number };
    }>,
  ];

  const eventTotals = eventTotalsRows[0];
  const otherTotals = otherTotalsRows[0];
  const totalLinksInCatalog = otherTotals.allTimeLinks;
  const totalPages = Math.max(1, Math.ceil(totalLinksInCatalog / pageSize));
  const safePage = Math.min(page, totalPages);
  const skip = (safePage - 1) * pageSize;

  // Only refetch when the requested page had to be clamped to totalPages.
  const recentLinksPage =
    safePage === page
      ? requestedRecentLinks
      : await withPrismaRetry(() =>
          prisma.link.findMany({
            select: linkSelect,
            orderBy: { createdAt: "desc" },
            skip,
            take: pageSize,
          })
        );

  const {
    pageViews,
    prevPageViews,
    allTimePageViews,
    qrGenerated,
    prevQrGenerated,
    allTimeQrGenerated,
    qrDownloaded,
    prevQrDownloaded,
    allTimeQrDownloaded,
    barcodeGenerated,
    prevBarcodeGenerated,
    allTimeBarcodeGenerated,
    barcodeDownloaded,
    prevBarcodeDownloaded,
    allTimeBarcodeDownloaded,
    uniqueVisitors,
    prevUniqueVisitors,
    uniqueLinkVisitors,
    dailyVisitors,
    weeklyVisitors,
    monthlyVisitors,
  } = eventTotals;

  const {
    clicksCount,
    prevClicksCount,
    allTimeClicks,
    qrScansCount,
    allTimeQrScans,
    dailyClicks,
    weeklyClicks,
    monthlyClicks,
    linksCreated,
    prevLinksCreated,
    allTimeLinks,
    allTimeVisitors,
    newVisitors,
  } = otherTotals;

  const returningVisitors = Math.max(0, uniqueVisitors - newVisitors);

  const totalDownloads = qrDownloaded + barcodeDownloaded;
  const prevTotalDownloads = prevQrDownloaded + prevBarcodeDownloaded;
  const allTimeDownloads = allTimeQrDownloaded + allTimeBarcodeDownloaded;

  // Build time series
  const buckets = buildTimeBuckets(window);
  const bucketMap = new Map(
    buckets.map((b) => [
      b.key,
      {
        key: b.key,
        label: b.label,
        visitors: 0,
        pageViews: 0,
        clicks: 0,
        linksCreated: 0,
        qrGenerated: 0,
        barcodeGenerated: 0,
        qrDownloads: 0,
        barcodeDownloads: 0,
        totalDownloads: 0,
      },
    ])
  );

  for (const row of eventSeriesRows) {
    const entry = bucketMap.get(row.key);
    if (!entry) continue;
    entry.visitors = row.visitors;
    entry.pageViews = row.pageViews;
    entry.qrGenerated = row.qrGenerated;
    entry.barcodeGenerated = row.barcodeGenerated;
    entry.qrDownloads = row.qrDownloads;
    entry.barcodeDownloads = row.barcodeDownloads;
    entry.totalDownloads = row.qrDownloads + row.barcodeDownloads;
  }

  const periodClicksByLink = new Map<string, number>();
  for (const row of clickSeriesRows) {
    periodClicksByLink.set(row.linkId, (periodClicksByLink.get(row.linkId) || 0) + row.clicks);
    const entry = bucketMap.get(row.key);
    if (entry) entry.clicks += row.clicks;
  }

  for (const row of linkSeriesRows) {
    const entry = bucketMap.get(row.key);
    if (entry) entry.linksCreated += row.linksCreated;
  }

  const series = Array.from(bucketMap.values()).map((b) => ({
    key: b.key,
    label: b.label,
    visitors: b.visitors,
    pageViews: b.pageViews,
    clicks: b.clicks,
    linksCreated: b.linksCreated,
    qrGenerated: b.qrGenerated,
    barcodeGenerated: b.barcodeGenerated,
    qrDownloads: b.qrDownloads,
    barcodeDownloads: b.barcodeDownloads,
    totalDownloads: b.totalDownloads,
  }));

  // Distinct-visitor breakdowns (page, device, country, link)
  const uniquePerPage = new Map<string, number>();
  const deviceCounts = new Map<string, number>();
  const countryCounts = new Map<string, number>();
  const uniqueClickVisitorsByLink = new Map<string, number>();
  for (const row of distinctCountRows) {
    if (row.kind === "page") uniquePerPage.set(row.key, row.visitors);
    else if (row.kind === "device") deviceCounts.set(row.key, row.visitors);
    else if (row.kind === "country") countryCounts.set(row.key, row.visitors);
    else if (row.kind === "link") uniqueClickVisitorsByLink.set(row.key, row.visitors);
  }

  // Most visited pages
  const topPages = pageGroupRows
    .filter((r): r is typeof r & { pagePath: string } => typeof r.pagePath === "string")
    .map((r) => ({
      path: r.pagePath,
      views: r._count._all,
      uniqueVisitors: uniquePerPage.get(r.pagePath) || 0,
    }));

  // Audience: Devices & Countries
  const devices = ["Desktop", "Mobile", "Tablet"].map((name) => ({
    device: name,
    visitors: deviceCounts.get(name) || 0,
  }));
  const countries = Array.from(countryCounts.entries())
    .map(([country, visitors]) => ({ country, visitors }))
    .sort((a, b) => b.visitors - a.visitors)
    .slice(0, 20);

  // QR options breakdown
  const qrSources = qrSourceRows.map((r) => ({
    source: r.source || "custom",
    count: r._count._all,
  }));
  const qrOptions = qrOptionRows
    .filter((r): r is typeof r & { optionSummary: string } => typeof r.optionSummary === "string")
    .map((r) => ({ option: r.optionSummary, count: r._count._all }));

  // Barcode formats breakdown
  const dlByFormat = new Map<string, number>();
  for (const row of barcodeFormatDlRows) {
    if (row.format) dlByFormat.set(row.format, row._count._all);
  }
  const barcodeFormats = barcodeFormatGenRows
    .filter((r): r is typeof r & { format: string } => typeof r.format === "string")
    .map((r) => {
      const cfg = BARCODE_FORMAT_MAP[r.format as BarcodeFormatId];
      return {
        formatId: r.format,
        label: cfg?.label || r.format,
        category: cfg?.category || "Other",
        generated: r._count._all,
        downloaded: dlByFormat.get(r.format) || 0,
      };
    });

  // Export formats breakdown
  const formatCountMap = (rows: Array<{ exportFormat: string | null; _count: { _all: number } }>) => {
    const map = { png: 0, svg: 0 };
    for (const r of rows) {
      if (r.exportFormat === "png") map.png += r._count._all;
      else if (r.exportFormat === "svg") map.svg += r._count._all;
    }
    return map;
  };

  const rankedLinks = allCatalogLinks
    .map((l) => ({
      id: l.id,
      code: l.code,
      title: l.title,
      originalUrl: l.originalUrl,
      isActive: l.isActive,
      expiresAt: l.expiresAt,
      createdAt: l.createdAt.toISOString(),
      periodClicks: periodClicksByLink.get(l.id) || 0,
      totalClicks: l._count.clicks,
      uniqueVisitors: uniqueClickVisitorsByLink.get(l.id) || 0,
    }))
    .sort((a, b) => b.periodClicks - a.periodClicks || b.totalClicks - a.totalClicks || b.createdAt.localeCompare(a.createdAt));

  const topLinksPage = rankedLinks.slice(skip, skip + pageSize);

  const recentLinks = recentLinksPage.map((l) => ({
    id: l.id,
    code: l.code,
    title: l.title,
    originalUrl: l.originalUrl,
    isActive: l.isActive,
    expiresAt: l.expiresAt,
    createdAt: l.createdAt.toISOString(),
    periodClicks: periodClicksByLink.get(l.id) || 0,
    totalClicks: l._count.clicks,
    uniqueVisitors: uniqueClickVisitorsByLink.get(l.id) || 0,
  }));

  return {
    meta: {
      timezone: "Africa/Lagos",
      range: window.range,
      label: window.label,
      fromDay: window.fromDay,
      toDay: window.toDay,
      granularity: window.granularity,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    },
    overview: {
      uniqueVisitors: {
        period: uniqueVisitors,
        previous: prevUniqueVisitors,
        changePct: pctChange(uniqueVisitors, prevUniqueVisitors),
        allTime: allTimeVisitors,
      },
      pageViews: {
        period: pageViews,
        previous: prevPageViews,
        changePct: pctChange(pageViews, prevPageViews),
        allTime: allTimePageViews,
      },
      clicks: {
        period: clicksCount,
        previous: prevClicksCount,
        changePct: pctChange(clicksCount, prevClicksCount),
        allTime: allTimeClicks,
      },
      linksCreated: {
        period: linksCreated,
        previous: prevLinksCreated,
        changePct: pctChange(linksCreated, prevLinksCreated),
        allTime: allTimeLinks,
      },
      qrGenerated: {
        period: qrGenerated,
        previous: prevQrGenerated,
        changePct: pctChange(qrGenerated, prevQrGenerated),
        allTime: allTimeQrGenerated,
      },
      barcodeGenerated: {
        period: barcodeGenerated,
        previous: prevBarcodeGenerated,
        changePct: pctChange(barcodeGenerated, prevBarcodeGenerated),
        allTime: allTimeBarcodeGenerated,
      },
      downloads: {
        period: totalDownloads,
        previous: prevTotalDownloads,
        changePct: pctChange(totalDownloads, prevTotalDownloads),
        allTime: allTimeDownloads,
      },
    },
    trafficSummary: {
      dailyVisitors,
      weeklyVisitors,
      monthlyVisitors,
      dailyClicks,
      weeklyClicks,
      monthlyClicks,
      newVisitors,
      returningVisitors,
      uniqueLinkVisitors,
      verifiedQrScans: qrScansCount,
      allTimeQrScans,
    },
    series,
    tools: {
      urlShortener: { period: linksCreated, allTime: allTimeLinks, clicks: clicksCount },
      qrGenerator: {
        period: qrGenerated,
        allTime: allTimeQrGenerated,
        downloads: qrDownloaded,
        allTimeDownloads: allTimeQrDownloaded,
        verifiedScans: qrScansCount,
        sources: qrSources,
        options: qrOptions,
        exportFormats: formatCountMap(qrExportRows),
      },
      barcodeGenerator: {
        period: barcodeGenerated,
        allTime: allTimeBarcodeGenerated,
        downloads: barcodeDownloaded,
        allTimeDownloads: allTimeBarcodeDownloaded,
        formats: barcodeFormats,
        exportFormats: formatCountMap(barcodeExportRows),
      },
    },
    audience: {
      devices,
      countries,
      topPages,
      newVsReturning: {
        newVisitors,
        returningVisitors,
      },
    },
    downloads: {
      total: totalDownloads,
      qr: qrDownloaded,
      barcode: barcodeDownloaded,
      allTimeTotal: allTimeDownloads,
      allTimeQr: allTimeQrDownloaded,
      allTimeBarcode: allTimeBarcodeDownloaded,
      qrFormats: formatCountMap(qrExportRows),
      barcodeFormats: formatCountMap(barcodeExportRows),
    },
    links: {
      pagination: {
        page: safePage,
        pageSize,
        totalCount: totalLinksInCatalog,
        totalPages,
      },
      topLinks: topLinksPage,
      recentLinks,
    },
  };
}

export type AdminAnalyticsResponse = Awaited<ReturnType<typeof getAdminAnalytics>>;
