import { NextRequest } from "next/server";
import { getOrCreateGuest } from "@/features/guest/guest-session";
import { commentPageQuerySchema, publicCommentInputSchema } from "@/features/comments/comment.schemas";
import { CommentReportNotFoundError, DuplicateCommentError, getPublicComments, submitPublicComment } from "@/features/comments/comment.service";
import { InvalidCommentCursorError } from "@/features/comments/comment.types";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { RateLimitExceededError } from "@/lib/security/rate-limit";
import { readLimitedJson } from "@/lib/security/limited-json";

const MAX_BODY_BYTES = 16 * 1024;

export async function GET(request: NextRequest, context: { params: Promise<{ publicCode: string }> }) {
  const { publicCode } = await context.params;
  const query = commentPageQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success || publicCode.length > 32) return Response.json({ error: "Permintaan komentar tidak valid." }, { status: 400 });
  try {
    const data = await getPublicComments(publicCode, query.data.cursor, query.data.pageSize);
    if (!data) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    return Response.json({ data }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" } });
  } catch (error) {
    if (error instanceof InvalidCommentCursorError) return Response.json({ error: "Kursor komentar tidak valid." }, { status: 400 });
    console.error("[public-comment] Listing failed.");
    return Response.json({ error: "Komentar belum dapat dimuat." }, { status: 503 });
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ publicCode: string }> }) {
  if (!isSameOrigin(request)) return Response.json({ error: "Permintaan tidak valid." }, { status: 403 });
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_BODY_BYTES) return Response.json({ error: "Komentar terlalu besar." }, { status: 413 });
  const body = await readLimitedJson(request, MAX_BODY_BYTES);
  if (!body.ok && body.reason === "too-large") return Response.json({ error: "Komentar terlalu besar." }, { status: 413 });
  if (!body.ok) return Response.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  const parsed = publicCommentInputSchema.safeParse(body.value);
  if (!parsed.success) return Response.json({ error: "Nama atau komentar belum lengkap atau tidak valid." }, { status: 400 });
  try {
    const { publicCode } = await context.params;
    if (publicCode.length > 32) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    const guest = await getOrCreateGuest();
    await submitPublicComment({ ...parsed.data, publicCode, guestId: guest.guest.id, headers: request.headers });
    return Response.json({ message: "Komentar berhasil dikirim dan sedang menunggu moderasi." }, { status: 201 });
  } catch (error) {
    if (error instanceof RateLimitExceededError) return Response.json({ error: "Terlalu banyak permintaan. Coba lagi nanti." }, { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } });
    if (error instanceof DuplicateCommentError) return Response.json({ error: "Komentar yang sama baru saja dikirim. Silakan tunggu sebelum mengirim ulang." }, { status: 409 });
    if (error instanceof CommentReportNotFoundError) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    if (error instanceof Error && error.message === "COMMENT_HONEYPOT") return Response.json({ error: "Komentar tidak dapat dikirim." }, { status: 400 });
    console.error("[public-comment] Submission failed.");
    return Response.json({ error: "Komentar belum dapat dikirim. Silakan coba lagi." }, { status: 503 });
  }
}
