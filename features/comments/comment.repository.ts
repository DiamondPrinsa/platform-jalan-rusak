import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CommentStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

const publicCommentSelect = {
  displayName: true,
  content: true,
  createdAt: true,
} satisfies Prisma.CommentSelect;

export interface CommentCursor {
  id: string;
  createdAt: Date;
}

export function encodeCommentCursor(cursor: CommentCursor): string {
  return Buffer.from(`${cursor.createdAt.toISOString()}|${cursor.id}`).toString("base64url");
}

export function decodeCommentCursor(value: string): CommentCursor | null {
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const separator = decoded.lastIndexOf("|");
    const createdAt = new Date(decoded.slice(0, separator));
    const id = decoded.slice(separator + 1);
    if (separator < 0 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || Number.isNaN(createdAt.getTime())) return null;
    return { id, createdAt };
  } catch {
    return null;
  }
}

export async function listApprovedComments(publicCode: string, cursor: CommentCursor | null, pageSize: number) {
  const report = await prisma.report.findFirst({
    where: { publicCode, publicationStatus: "PUBLISHED" },
    select: { id: true },
  });
  if (!report) return null;

  const rows = await prisma.comment.findMany({
    where: {
      reportId: report.id,
      status: "APPROVED",
      ...(cursor ? {
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
    select: { ...publicCommentSelect, id: true },
  });
  const hasMore = rows.length > pageSize;
  const items = rows.slice(0, pageSize);
  const last = items.at(-1);
  return {
    items: items.map(({ id: _id, ...comment }) => comment),
    nextCursor: hasMore && last ? encodeCommentCursor({ id: last.id, createdAt: last.createdAt }) : null,
  };
}

export async function createPendingComment(params: { reportId: string; guestId: string; displayName: string; content: string; duplicateWindowMs: number }) {
  const normalizedContent = params.content.normalize("NFKC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("id-ID");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${params.guestId}:${params.reportId}:${normalizedContent}`}, 0))::text AS locked`;
    const recentDuplicates = await tx.comment.findMany({
      where: {
        guestId: params.guestId,
        reportId: params.reportId,
        createdAt: { gte: new Date(Date.now() - params.duplicateWindowMs) },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, content: true },
    });
    const duplicate = recentDuplicates.some((row) => row.content.normalize("NFKC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("id-ID") === normalizedContent);
    if (duplicate) return { duplicate: true as const };

    const comment = await tx.comment.create({
      data: {
        reportId: params.reportId,
        guestId: params.guestId,
        displayName: params.displayName,
        content: params.content,
        status: "PENDING",
      },
      select: { id: true },
    });
    return { duplicate: false as const, id: comment.id };
  });
}

export async function listModerationComments(cursor: CommentCursor | null, pageSize: number, status: CommentStatus) {
  const rows = await prisma.comment.findMany({
    where: { status },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    ...(cursor ? { cursor: { id: cursor.id } } : {}),
    take: pageSize + (cursor ? 2 : 1),
    select: {
      id: true,
      report: { select: { id: true, publicCode: true, title: true } },
      displayName: true,
      content: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const nextRows = cursor ? rows.filter((row) => row.id !== cursor.id) : rows;
  const hasMore = nextRows.length > pageSize;
  const items = nextRows.slice(0, pageSize);
  const last = items.at(-1);
  return { items, nextCursor: hasMore && last ? encodeCommentCursor({ id: last.id, createdAt: last.createdAt }) : null };
}
