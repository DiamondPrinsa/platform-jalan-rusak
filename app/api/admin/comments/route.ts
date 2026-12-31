import { NextRequest, NextResponse } from "next/server";
import { moderationPageQuerySchema } from "@/features/comments/comment.schemas";
import { listCommentsForModeration } from "@/features/comments/comment.service";
import { withAdminRouteGuard } from "@/lib/authorization/guards";
import { InvalidCommentCursorError } from "@/features/comments/comment.types";

export const GET = withAdminRouteGuard(async (request: NextRequest, admin) => {
  const query = moderationPageQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return NextResponse.json({ error: "Parameter halaman tidak valid." }, { status: 400 });
  try {
    const data = await listCommentsForModeration(admin, query.data.cursor, query.data.pageSize, query.data.status);
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof InvalidCommentCursorError) return NextResponse.json({ error: "Kursor komentar tidak valid." }, { status: 400 });
    console.error("[comment-moderation] Listing failed.");
    return NextResponse.json({ error: "Daftar komentar belum dapat dimuat." }, { status: 503 });
  }
}, { permission: "comments.moderate" });
