import { NextRequest } from "next/server";
import { listPublicReports } from "@/features/public-reporting/public-reporting.repository";
import { reportQuerySchema, reportSubmissionSchema } from "@/features/public-reporting/public-reporting.schemas";
import { isSameOrigin, submitPublicReport } from "@/features/public-reporting/public-reporting.service";
import { RateLimitExceededError } from "@/lib/security/rate-limit";

export async function GET(request: NextRequest) {
  const parsed = reportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return Response.json({ error: "Filter pencarian tidak valid." }, { status: 400 });
  const result = await listPublicReports(parsed.data);
  return Response.json(result, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return Response.json({ error: "Permintaan tidak valid." }, { status: 403 });
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 64 * 1024) return Response.json({ error: "Data laporan terlalu besar." }, { status: 413 });
  try {
    const parsed = reportSubmissionSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Data laporan belum lengkap atau tidak valid.", fields: parsed.error.flatten().fieldErrors }, { status: 400 });
    const report = await submitPublicReport(parsed.data, request);
    return Response.json({ data: report }, { status: 201 });
  } catch (error) {
    if (error instanceof RateLimitExceededError) return Response.json({ error: "Terlalu banyak permintaan. Coba lagi nanti." }, { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } });
    if (error instanceof Error && error.message === "GUEST_SESSION_REQUIRED") return Response.json({ error: "Sesi pelapor tidak ditemukan. Muat ulang halaman, lalu coba lagi." }, { status: 401 });
    if (error instanceof Error && ["INVALID_CATEGORY", "INVALID_LOCATION_HIERARCHY", "INVALID_COORDINATES", "INVALID_IMAGE_REFERENCE"].includes(error.message)) return Response.json({ error: "Kategori, lokasi, atau foto tidak dapat diverifikasi." }, { status: 400 });
    console.error("[public-report] Submission failed.");
    return Response.json({ error: "Laporan belum dapat dikirim. Silakan coba lagi." }, { status: 503 });
  }
}
