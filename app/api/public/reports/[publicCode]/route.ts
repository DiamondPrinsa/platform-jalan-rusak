import { getPublicReport } from "@/features/public-reporting/public-reporting.repository";

export async function GET(_request: Request, context: { params: Promise<{ publicCode: string }> }) {
  const { publicCode } = await context.params;
  if (publicCode.length > 32) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  const report = await getPublicReport(publicCode);
  if (!report) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  return Response.json({ data: report }, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
}
