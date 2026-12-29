import { prisma, withPrismaRetry } from "@/lib/prisma";
import { BARCODE_FORMAT_MAP, type BarcodeFormatId } from "@/components/barcode/barcode-config";
import {
  bucketKeyForDate,
  buildTimeBuckets,
  lagosDayKey,
  parseLagosDayStart,
  type AnalyticsWindow,
} from "@/lib/analytics-dates";

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function shiftDay(dayKey: string, delta: number) {
  const d = new Date(`${dayKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

async function countNewVisitorsInRange(visitorIds: string[], start: Date, end: Date): Promise<number> {
  if (visitorIds.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < visitorIds.length; i += 2000) {
    const chunk = visitorIds.slice(i, i + 2000);
    total += await withPrismaRetry(() =>
      prisma.visitor.count({
        where: { id: { in: chunk }, firstSeenAt: { gte: start, lte: end } },
      })
    );
  }
  return total;
}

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

  const [
    // Current period event counts
    pageViews,
    qrGenerated,
    qrDownloaded,
    barcodeGenerated,
    barcodeDownloaded,
    linksCreated,
    clicksCount,
    qrScansCount,
    // Previous period counts for delta comparisons
    prevPageViews,
    prevQrGenerated,
    prevQrDownloaded,
    prevBarcodeGenerated,
    prevBarcodeDownloaded,
    prevLinksCreated,
    prevClicksCount,
    // All-time totals
    allTimeVisitors,
    allTimePageViews,
    allTimeLinks,
    allTimeClicks,
    allTimeQrGenerated,
    allTimeQrDownloaded,
    allTimeBarcodeGenerated,
    allTimeBarcodeDownloaded,
    allTimeQrScans,
    // Reference daily/weekly/monthly visitors & clicks
    dailyClicksRef,
    weeklyClicksRef,
    monthlyClicksRef,
    dailyVisitorRows,
    weeklyVisitorRows,
    monthlyVisitorRows,
    // Active visitors in current & prev window
    activeVisitorRows,
    prevVisitorRows,
    linkVisitorRows,
    // Time series lightweight projections
    periodEvents,
    periodClicks,
    periodLinks,
    // Audience & tool groupings
    pageGroupRows,
    pageVisitorDistinctRows,
    deviceDistinctRows,
    countryDistinctRows,
    qrSourceRows,
    qrOptionRows,
    qrExportRows,
    barcodeFormatGenRows,
    barcodeFormatDlRows,
    barcodeExportRows,
    // Links pagination base
    totalLinksInCatalog,
  ] = await withPrismaRetry(() =>
    Promise.all([
      prisma.analyticsEvent.count({ where: { eventType: "page_view", createdAt: { gte: start, lte: end } } }),
      prisma.analyticsEvent.count({ where: { eventType: "qr_generated", createdAt: { gte: start, lte: end } } }),
      prisma.analyticsEvent.count({ where: { eventType: "qr_downloaded", createdAt: { gte: start, lte: end } } }),
      prisma.analyticsEvent.count({ where: { eventType: "barcode_generated", createdAt: { gte: start, lte: end } } }),
      prisma.analyticsEvent.count({ where: { eventType: "barcode_downloaded", createdAt: { gte: start, lte: end } } }),
      prisma.link.count({ where: { createdAt: { gte: start, lte: end } } }),
      prisma.click.count({ where: { clickedAt: { gte: start, lte: end } } }),
      prisma.click.count({ where: { source: "qr", clickedAt: { gte: start, lte: end } } }),

      prisma.analyticsEvent.count({ where: { eventType: "page_view", createdAt: { gte: prevStart, lt: prevEnd } } }),
      prisma.analyticsEvent.count({ where: { eventType: "qr_generated", createdAt: { gte: prevStart, lt: prevEnd } } }),
      prisma.analyticsEvent.count({ where: { eventType: "qr_downloaded", createdAt: { gte: prevStart, lt: prevEnd } } }),
      prisma.analyticsEvent.count({ where: { eventType: "barcode_generated", createdAt: { gte: prevStart, lt: prevEnd } } }),
      prisma.analyticsEvent.count({ where: { eventType: "barcode_downloaded", createdAt: { gte: prevStart, lt: prevEnd } } }),
      prisma.link.count({ where: { createdAt: { gte: prevStart, lt: prevEnd } } }),
      prisma.click.count({ where: { clickedAt: { gte: prevStart, lt: prevEnd } } }),

      prisma.visitor.count(),
      prisma.analyticsEvent.count({ where: { eventType: "page_view" } }),
      prisma.link.count(),
      prisma.click.count(),
      prisma.analyticsEvent.count({ where: { eventType: "qr_generated" } }),
      prisma.analyticsEvent.count({ where: { eventType: "qr_downloaded" } }),
      prisma.analyticsEvent.count({ where: { eventType: "barcode_generated" } }),
      prisma.analyticsEvent.count({ where: { eventType: "barcode_downloaded" } }),
      prisma.click.count({ where: { source: "qr" } }),

      prisma.click.count({ where: { clickedAt: { gte: dailyStart } } }),
      prisma.click.count({ where: { clickedAt: { gte: weeklyStart } } }),
      prisma.click.count({ where: { clickedAt: { gte: monthlyStart } } }),
      prisma.analyticsEvent.findMany({
        where: { visitorId: { not: null }, createdAt: { gte: dailyStart } },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { visitorId: { not: null }, createdAt: { gte: weeklyStart } },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { visitorId: { not: null }, createdAt: { gte: monthlyStart } },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),

      prisma.analyticsEvent.findMany({
        where: { visitorId: { not: null }, createdAt: { gte: start, lte: end } },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { visitorId: { not: null }, createdAt: { gte: prevStart, lt: prevEnd } },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { eventType: "short_link_clicked", visitorId: { not: null }, createdAt: { gte: start, lte: end } },
        distinct: ["visitorId"],
        select: { visitorId: true },
      }),

      prisma.analyticsEvent.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: { eventType: true, createdAt: true, visitorId: true },
      }),
      prisma.click.findMany({
        where: { clickedAt: { gte: start, lte: end } },
        select: { clickedAt: true, linkId: true },
      }),
      prisma.link.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: { createdAt: true },
      }),

      prisma.analyticsEvent.groupBy({
        by: ["pagePath"],
        where: { eventType: "page_view", pagePath: { not: null }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
        orderBy: { _count: { pagePath: "desc" } },
        take: 15,
      }),
      prisma.analyticsEvent.findMany({
        where: { eventType: "page_view", pagePath: { not: null }, visitorId: { not: null }, createdAt: { gte: start, lte: end } },
        distinct: ["pagePath", "visitorId"],
        select: { pagePath: true, visitorId: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { device: { not: null }, visitorId: { not: null }, createdAt: { gte: start, lte: end } },
        distinct: ["visitorId", "device"],
        select: { device: true },
      }),
      prisma.analyticsEvent.findMany({
        where: { country: { not: null }, visitorId: { not: null }, createdAt: { gte: start, lte: end } },
        distinct: ["visitorId", "country"],
        select: { country: true },
      }),

      prisma.analyticsEvent.groupBy({
        by: ["source"],
        where: { eventType: "qr_generated", createdAt: { gte: start, lte: end } },
        _count: { _all: true },
      }),
      prisma.analyticsEvent.groupBy({
        by: ["optionSummary"],
        where: { eventType: "qr_generated", optionSummary: { not: null }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
        orderBy: { _count: { optionSummary: "desc" } },
        take: 10,
      }),
      prisma.analyticsEvent.groupBy({
        by: ["exportFormat"],
        where: { eventType: "qr_downloaded", exportFormat: { not: null }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
      }),

      prisma.analyticsEvent.groupBy({
        by: ["format"],
        where: { eventType: "barcode_generated", format: { not: null }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
        orderBy: { _count: { format: "desc" } },
      }),
      prisma.analyticsEvent.groupBy({
        by: ["format"],
        where: { eventType: "barcode_downloaded", format: { not: null }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
      }),
      prisma.analyticsEvent.groupBy({
        by: ["exportFormat"],
        where: { eventType: "barcode_downloaded", exportFormat: { not: null }, createdAt: { gte: start, lte: end } },
        _count: { _all: true },
      }),

      prisma.link.count(),
    ])
  );

  const activeVisitorIds = activeVisitorRows
    .map((r) => r.visitorId)
    .filter((id): id is string => typeof id === "string");
  const uniqueVisitors = activeVisitorIds.length;
  const prevUniqueVisitors = prevVisitorRows.length;
  const newVisitors = await countNewVisitorsInRange(activeVisitorIds, start, end);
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
        visitorSet: new Set<string>(),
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

  for (const ev of periodEvents) {
    const key = bucketKeyForDate(ev.createdAt, window.granularity);
    const entry = bucketMap.get(key);
    if (!entry) continue;
    if (ev.visitorId) entry.visitorSet.add(ev.visitorId);
    if (ev.eventType === "page_view") entry.pageViews += 1;
    else if (ev.eventType === "qr_generated") entry.qrGenerated += 1;
    else if (ev.eventType === "barcode_generated") entry.barcodeGenerated += 1;
    else if (ev.eventType === "qr_downloaded") {
      entry.qrDownloads += 1;
      entry.totalDownloads += 1;
    } else if (ev.eventType === "barcode_downloaded") {
      entry.barcodeDownloads += 1;
      entry.totalDownloads += 1;
    }
  }

  const periodClicksByLink = new Map<string, number>();
  for (const click of periodClicks) {
    periodClicksByLink.set(click.linkId, (periodClicksByLink.get(click.linkId) || 0) + 1);
    const key = bucketKeyForDate(click.clickedAt, window.granularity);
    const entry = bucketMap.get(key);
    if (entry) entry.clicks += 1;
  }

  for (const link of periodLinks) {
    const key = bucketKeyForDate(link.createdAt, window.granularity);
    const entry = bucketMap.get(key);
    if (entry) entry.linksCreated += 1;
  }

  const series = Array.from(bucketMap.values()).map((b) => ({
    key: b.key,
    label: b.label,
    visitors: b.visitorSet.size,
    pageViews: b.pageViews,
    clicks: b.clicks,
    linksCreated: b.linksCreated,
    qrGenerated: b.qrGenerated,
    barcodeGenerated: b.barcodeGenerated,
    qrDownloads: b.qrDownloads,
    barcodeDownloads: b.barcodeDownloads,
    totalDownloads: b.totalDownloads,
  }));

  // Most visited pages
  const uniquePerPage = new Map<string, number>();
  for (const row of pageVisitorDistinctRows) {
    if (!row.pagePath) continue;
    uniquePerPage.set(row.pagePath, (uniquePerPage.get(row.pagePath) || 0) + 1);
  }
  const topPages = pageGroupRows
    .filter((r): r is typeof r & { pagePath: string } => typeof r.pagePath === "string")
    .map((r) => ({
      path: r.pagePath,
      views: r._count._all,
      uniqueVisitors: uniquePerPage.get(r.pagePath) || 0,
    }));

  // Audience: Devices & Countries
  const deviceCounts = new Map<string, number>();
  for (const row of deviceDistinctRows) {
    if (!row.device) continue;
    deviceCounts.set(row.device, (deviceCounts.get(row.device) || 0) + 1);
  }
  const devices = ["Desktop", "Mobile", "Tablet"].map((name) => ({
    device: name,
    visitors: deviceCounts.get(name) || 0,
  }));

  const countryCounts = new Map<string, number>();
  for (const row of countryDistinctRows) {
    if (!row.country) continue;
    countryCounts.set(row.country, (countryCounts.get(row.country) || 0) + 1);
  }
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

  // Paginated link performance (most clicked in period + recent created)
  const totalPages = Math.max(1, Math.ceil(totalLinksInCatalog / pageSize));
  const safePage = Math.min(page, totalPages);
  const skip = (safePage - 1) * pageSize;

  const [allCatalogLinks, recentLinksPage, linkUniqueRows] = await withPrismaRetry(() =>
    Promise.all([
      prisma.link.findMany({
        select: {
          id: true,
          code: true,
          originalUrl: true,
          title: true,
          isActive: true,
          expiresAt: true,
          createdAt: true,
          _count: { select: { clicks: true } },
        },
        orderBy: [{ clicks: { _count: "desc" } }, { createdAt: "desc" }],
        take: 250,
      }),
      prisma.link.findMany({
        select: {
          id: true,
          code: true,
          originalUrl: true,
          title: true,
          isActive: true,
          expiresAt: true,
          createdAt: true,
          _count: { select: { clicks: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
      prisma.analyticsEvent.findMany({
        where: {
          eventType: "short_link_clicked",
          resourceId: { not: null },
          visitorId: { not: null },
          createdAt: { gte: start, lte: end },
        },
        distinct: ["resourceId", "visitorId"],
        select: { resourceId: true },
      }),
    ])
  );

  const uniqueClickVisitorsByLink = new Map<string, number>();
  for (const row of linkUniqueRows) {
    if (row.resourceId) {
      uniqueClickVisitorsByLink.set(row.resourceId, (uniqueClickVisitorsByLink.get(row.resourceId) || 0) + 1);
    }
  }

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
      dailyVisitors: dailyVisitorRows.length,
      weeklyVisitors: weeklyVisitorRows.length,
      monthlyVisitors: monthlyVisitorRows.length,
      dailyClicks: dailyClicksRef,
      weeklyClicks: weeklyClicksRef,
      monthlyClicks: monthlyClicksRef,
      newVisitors,
      returningVisitors,
      uniqueLinkVisitors: linkVisitorRows.length,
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
