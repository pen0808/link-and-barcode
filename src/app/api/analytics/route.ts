import { NextRequest } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { describePrismaError, prisma, withPrismaRetry } from "@/lib/prisma";
import { buildSevenDayChart, getOwnerId } from "@/lib/workspace";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(request: NextRequest) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) {
      return corsJson({
        links: 0,
        totalClicks: 0,
        recentClicks: [],
        chart: buildSevenDayChart([]),
      });
    }

    const [links, totalClicks, recentClicks, daily] = await withPrismaRetry(() =>
      Promise.all([
        prisma.link.count({ where: { ownerId } }),
        prisma.click.count({ where: { link: { ownerId } } }),
        prisma.click.findMany({
          where: { link: { ownerId } },
          orderBy: { clickedAt: "desc" },
          take: 8,
          include: { link: { select: { code: true, title: true } } },
        }),
        prisma.click.findMany({
          where: {
            link: { ownerId },
            clickedAt: { gte: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) },
          },
          select: { clickedAt: true },
        }),
      ])
    );

    return corsJson({ links, totalClicks, recentClicks, chart: buildSevenDayChart(daily) });
  } catch (error) {
    console.error("Analytics GET failed:", error);
    return corsJson(
      {
        links: 0,
        totalClicks: 0,
        recentClicks: [],
        chart: [],
        error: describePrismaError(error, "Could not load analytics."),
      },
      { status: 500 }
    );
  }
}
