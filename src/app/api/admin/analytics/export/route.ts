import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS, requireAdminApi } from "@/lib/admin-auth";
import { getAdminAnalytics } from "@/lib/admin-analytics";
import { resolveAnalyticsWindow } from "@/lib/analytics-dates";
import { describePrismaError, logPrismaServerError } from "@/lib/prisma";

type ExportDataset = "all" | "traffic" | "links" | "qr" | "barcodes" | "downloads";
const VALID_DATASETS = new Set<ExportDataset>(["all", "traffic", "links", "qr", "barcodes", "downloads"]);

function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  // Protect spreadsheets against CSV formula injection.
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(",");
}

export async function GET(request: NextRequest) {
  const auth = requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const dataset = (sp.get("dataset") || "all").trim() as ExportDataset;
  if (!VALID_DATASETS.has(dataset)) {
    return NextResponse.json({ error: "Invalid export dataset." }, { status: 400, headers: NO_STORE_HEADERS });
  }

  let window;
  try {
    window = resolveAnalyticsWindow({
      range: sp.get("range"),
      from: sp.get("from"),
      to: sp.get("to"),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid date filter." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const data = await getAdminAnalytics({ window, page: 1, pageSize: 50 });
    const lines: string[] = [];

    lines.push(csvRow(["Report", "PENCode Admin Analytics"]));
    lines.push(csvRow(["Timezone", data.meta.timezone]));
    lines.push(csvRow(["Period Label", data.meta.label]));
    lines.push(csvRow(["From (Lagos)", data.meta.fromDay]));
    lines.push(csvRow(["To (Lagos)", data.meta.toDay]));
    lines.push(csvRow(["Dataset", dataset]));
    lines.push("");

    if (dataset === "all") {
      lines.push(csvRow(["OVERVIEW METRICS", "Selected Period", "Previous Period", "Change %", "All-Time Total"]));
      lines.push(csvRow(["Unique Visitors", data.overview.uniqueVisitors.period, data.overview.uniqueVisitors.previous, data.overview.uniqueVisitors.changePct ?? "", data.overview.uniqueVisitors.allTime]));
      lines.push(csvRow(["Page Views", data.overview.pageViews.period, data.overview.pageViews.previous, data.overview.pageViews.changePct ?? "", data.overview.pageViews.allTime]));
      lines.push(csvRow(["Short Link Clicks", data.overview.clicks.period, data.overview.clicks.previous, data.overview.clicks.changePct ?? "", data.overview.clicks.allTime]));
      lines.push(csvRow(["Short Links Created", data.overview.linksCreated.period, data.overview.linksCreated.previous, data.overview.linksCreated.changePct ?? "", data.overview.linksCreated.allTime]));
      lines.push(csvRow(["QR Codes Generated", data.overview.qrGenerated.period, data.overview.qrGenerated.previous, data.overview.qrGenerated.changePct ?? "", data.overview.qrGenerated.allTime]));
      lines.push(csvRow(["Barcodes Generated", data.overview.barcodeGenerated.period, data.overview.barcodeGenerated.previous, data.overview.barcodeGenerated.changePct ?? "", data.overview.barcodeGenerated.allTime]));
      lines.push(csvRow(["Total Downloads", data.overview.downloads.period, data.overview.downloads.previous, data.overview.downloads.changePct ?? "", data.overview.downloads.allTime]));
      lines.push("");
    }

    if (dataset === "all" || dataset === "traffic") {
      lines.push(csvRow(["TRAFFIC & TOOL SERIES", "Bucket", "Visitors", "Page Views", "Clicks", "Links Created", "QR Generated", "Barcodes Generated", "Downloads"]));
      for (const row of data.series) {
        lines.push(csvRow([row.key, row.label, row.visitors, row.pageViews, row.clicks, row.linksCreated, row.qrGenerated, row.barcodeGenerated, row.totalDownloads]));
      }
      lines.push("");
      lines.push(csvRow(["AUDIENCE PAGES", "Page Path", "Page Views", "Unique Visitors"]));
      for (const p of data.audience.topPages) {
        lines.push(csvRow(["", p.path, p.views, p.uniqueVisitors]));
      }
      lines.push("");
      lines.push(csvRow(["AUDIENCE DEVICES", "Device", "Unique Visitors"]));
      for (const d of data.audience.devices) {
        lines.push(csvRow(["", d.device, d.visitors]));
      }
      lines.push("");
      lines.push(csvRow(["AUDIENCE COUNTRIES", "Country Code", "Unique Visitors"]));
      for (const c of data.audience.countries) {
        lines.push(csvRow(["", c.country, c.visitors]));
      }
      lines.push("");
    }

    if (dataset === "all" || dataset === "links") {
      lines.push(csvRow(["LINK PERFORMANCE", "Code", "Title", "Destination", "Clicks (Period)", "Clicks (All Time)", "Unique Visitors (Period)", "Status", "Created At"]));
      for (const link of data.links.topLinks) {
        lines.push(csvRow(["", link.code, link.title || "", link.originalUrl, link.periodClicks, link.totalClicks, link.uniqueVisitors, link.isActive ? "Active" : "Paused", link.createdAt]));
      }
      lines.push("");
    }

    if (dataset === "all" || dataset === "qr") {
      lines.push(csvRow(["QR CODE USAGE", "Metric", "Value"]));
      lines.push(csvRow(["", "QR Generated (Period)", data.tools.qrGenerator.period]));
      lines.push(csvRow(["", "QR Generated (All Time)", data.tools.qrGenerator.allTime]));
      lines.push(csvRow(["", "QR Downloads (Period)", data.tools.qrGenerator.downloads]));
      lines.push(csvRow(["", "QR Downloads PNG (Period)", data.tools.qrGenerator.exportFormats.png]));
      lines.push(csvRow(["", "QR Downloads SVG (Period)", data.tools.qrGenerator.exportFormats.svg]));
      lines.push(csvRow(["", "Verified PENCode QR Scans (Period)", data.tools.qrGenerator.verifiedScans]));
      for (const s of data.tools.qrGenerator.sources) {
        lines.push(csvRow(["", `Source: ${s.source}`, s.count]));
      }
      for (const o of data.tools.qrGenerator.options) {
        lines.push(csvRow(["", `Option: ${o.option}`, o.count]));
      }
      lines.push("");
    }

    if (dataset === "all" || dataset === "barcodes") {
      lines.push(csvRow(["BARCODE FORMAT USAGE", "Format ID", "Label", "Category", "Generated (Period)", "Downloaded (Period)"]));
      for (const fmt of data.tools.barcodeGenerator.formats) {
        lines.push(csvRow(["", fmt.formatId, fmt.label, fmt.category, fmt.generated, fmt.downloaded]));
      }
      lines.push("");
    }

    if (dataset === "all" || dataset === "downloads") {
      lines.push(csvRow(["DOWNLOADS SERIES", "Bucket", "QR Downloads", "Barcode Downloads", "Total Downloads"]));
      for (const row of data.series) {
        lines.push(csvRow([row.key, row.label, row.qrDownloads, row.barcodeDownloads, row.totalDownloads]));
      }
      lines.push("");
      lines.push(csvRow(["DOWNLOAD FORMATS", "Tool", "PNG", "SVG", "Total"]));
      lines.push(csvRow(["", "QR Code", data.downloads.qrFormats.png, data.downloads.qrFormats.svg, data.downloads.qr]));
      lines.push(csvRow(["", "Barcode", data.downloads.barcodeFormats.png, data.downloads.barcodeFormats.svg, data.downloads.barcode]));
    }

    const csv = lines.join("\r\n");
    const filename = `pencoder-analytics-${dataset}-${data.meta.fromDay}-to-${data.meta.toDay}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    logPrismaServerError("Admin analytics CSV export", error);
    return NextResponse.json(
      { error: describePrismaError(error, "Could not export analytics CSV.") },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
