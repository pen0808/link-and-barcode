import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
function json(body: unknown, init?: ResponseInit) {
  const res = NextResponse.json(body, init);
  for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
  return res;
}
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

export async function GET() {
  try {
    const [links, totalClicks, recentClicks, daily] = await Promise.all([
      prisma.link.count(),
      prisma.click.count(),
      prisma.click.findMany({ orderBy: { clickedAt: "desc" }, take: 8, include: { link: { select: { code: true, title: true } } } }),
      prisma.click.findMany({ where: { clickedAt: { gte: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) } }, select: { clickedAt: true } })
    ]);
    const chart = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      const key = date.toISOString().slice(0, 10);
      return {
        date: date.toLocaleDateString("en-US", { weekday: "short" }),
        clicks: daily.filter((c: { clickedAt: Date }) => c.clickedAt.toISOString().slice(0, 10) === key).length
      };
    });
    return json({ links, totalClicks, recentClicks, chart });
  } catch (error) {
    console.error("Analytics GET failed:", error);
    return json(
      { links: 0, totalClicks: 0, recentClicks: [], chart: [], error: "Could not load analytics. Check your database connection." },
      { status: 500 }
    );
  }
}
