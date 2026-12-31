import { NextRequest, NextResponse } from "next/server";
import { moderateCommentSchema } from "@/features/comments/comment.schemas";
import { CommentNotFoundError, ForbiddenCommentTransitionError } from "@/features/comments/comment.types";
import { moderateComment } from "@/features/comments/comment.service";
import { withAdminRouteGuard } from "@/lib/authorization/guards";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { readLimitedJson } from "@/lib/security/limited-json";

export const PATCH = withAdminRouteGuard(async (request: NextRequest, admin, context: { params: Promise<{ commentId: string }> }) => {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 403 });
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 4 * 1024) return NextResponse.json({ error: "Permintaan terlalu besar." }, { status: 413 });
  const body = await readLimitedJson(request, 4 * 1024);
  if (!body.ok && body.reason === "too-large") return NextResponse.json({ error: "Permintaan terlalu besar." }, { status: 413 });
  if (!body.ok) return NextResponse.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  const parsed = moderateCommentSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Aksi moderasi tidak valid." }, { status: 400 });
  const { commentId } = await context.params;
  try {
    const data = await moderateComment({ admin, commentId, ...parsed.data });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof CommentNotFoundError) return NextResponse.json({ error: "Komentar tidak ditemukan." }, { status: 404 });
    if (error instanceof ForbiddenCommentTransitionError) return NextResponse.json({ error: "Aksi tidak sesuai dengan status komentar saat ini." }, { status: 409 });
    return NextResponse.json({ error: "Komentar belum dapat dimoderasi." }, { status: 500 });
  }
}, { permission: "comments.moderate" });
