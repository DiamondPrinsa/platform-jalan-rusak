import { NextRequest } from "next/server";
import { uploadCapturedImage, isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { RateLimitExceededError } from "@/lib/security/rate-limit";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return Response.json({ error: "Permintaan tidak valid." }, { status: 403 });
  try {
    return Response.json({ data: await uploadCapturedImage(request) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RateLimitExceededError) return Response.json({ error: "Terlalu banyak unggahan. Coba lagi nanti." }, { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } });
    if (error instanceof Error && error.message === "GUEST_SESSION_REQUIRED") return Response.json({ error: "Sesi pelapor tidak ditemukan. Muat ulang halaman." }, { status: 401 });
    if (error instanceof Error && error.message === "INVALID_IMAGE") return Response.json({ error: "Foto tidak valid. Gunakan JPEG, PNG, atau WebP maksimal 8 MB." }, { status: 400 });
    console.error("[public-image] Upload failed.");
    return Response.json({ error: "Penyimpanan foto belum tersedia atau unggahan gagal." }, { status: 503 });
  }
}
