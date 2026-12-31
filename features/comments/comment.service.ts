import "server-only";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { resolveClientIp } from "@/lib/security/client-ip";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { assertPermission } from "@/lib/authorization/authorization";
import { ForbiddenCommentTransitionError, CommentNotFoundError, InvalidCommentCursorError, type ModerationAction } from "./comment.types";
import { createPendingComment, decodeCommentCursor, listApprovedComments, listModerationComments } from "./comment.repository";
import type { CommentStatus } from "@/generated/prisma/enums";

const WINDOW_SECONDS = readPositiveInt("COMMENT_RATE_WINDOW_SECONDS", 600);
const GUEST_LIMIT = readPositiveInt("COMMENT_RATE_GUEST_MAX", 5);
const REPORT_LIMIT = readPositiveInt("COMMENT_RATE_REPORT_MAX", 3);
const SOURCE_LIMIT = readPositiveInt("COMMENT_RATE_SOURCE_MAX", 20);
const DUPLICATE_WINDOW_MS = readPositiveInt("COMMENT_DUPLICATE_WINDOW_SECONDS", 600) * 1000;

function readPositiveInt(name: string, fallback: number): number {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`Invalid ${name} configuration.`);
  return parsed;
}

function sourceRateKey(ip: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be configured to derive private rate-limit keys.");
  return createHmac("sha256", secret).update(ip).digest("hex");
}

export class DuplicateCommentError extends Error {
  constructor() { super("DUPLICATE_COMMENT"); this.name = "DuplicateCommentError"; }
}

export class CommentReportNotFoundError extends Error {
  constructor() { super("REPORT_NOT_FOUND"); this.name = "CommentReportNotFoundError"; }
}

export async function getPublicComments(publicCode: string, cursorValue: string | undefined, pageSize: number) {
  const cursor = cursorValue ? decodeCommentCursor(cursorValue) : null;
  if (cursorValue && !cursor) throw new InvalidCommentCursorError();
  return listApprovedComments(publicCode, cursor, pageSize);
}

export async function submitPublicComment(params: {
  publicCode: string;
  guestId: string;
  displayName: string;
  content: string;
  honeypot?: string;
  headers: Headers;
}) {
  if (params.honeypot) throw new Error("COMMENT_HONEYPOT");
  const report = await prisma.report.findFirst({
    where: { publicCode: params.publicCode, publicationStatus: "PUBLISHED" },
    select: { id: true },
  });
  if (!report) throw new CommentReportNotFoundError();

  await enforceRateLimit(`comment:guest:${params.guestId}`, { windowSeconds: WINDOW_SECONDS, maxRequests: GUEST_LIMIT });
  await enforceRateLimit(`comment:report:${params.guestId}:${report.id}`, { windowSeconds: WINDOW_SECONDS, maxRequests: REPORT_LIMIT });
  const sourceIp = resolveClientIp(params.headers);
  if (sourceIp) await enforceRateLimit(`comment:source:${sourceRateKey(sourceIp)}`, { windowSeconds: WINDOW_SECONDS, maxRequests: SOURCE_LIMIT });

  const result = await createPendingComment({
    reportId: report.id,
    guestId: params.guestId,
    displayName: params.displayName,
    content: params.content,
    duplicateWindowMs: DUPLICATE_WINDOW_MS,
  });
  if (result.duplicate) throw new DuplicateCommentError();
  return { submitted: true };
}

export async function listCommentsForModeration(admin: CurrentAdmin, cursorValue: string | undefined, pageSize: number, status: CommentStatus = "PENDING") {
  assertPermission(admin, "comments.moderate");
  const cursor = cursorValue ? decodeCommentCursor(cursorValue) : null;
  if (cursorValue && !cursor) throw new InvalidCommentCursorError();
  return listModerationComments(cursor, Math.max(1, Math.min(30, pageSize)), status);
}

const moderationActions: Record<CommentStatus, readonly ModerationAction[]> = {
  PENDING: ["approve", "reject"],
  APPROVED: ["hide"],
  HIDDEN: ["approve"],
  REJECTED: ["approve"],
};

export function permittedModerationActions(status: CommentStatus) {
  return moderationActions[status];
}

export async function moderateComment(params: {
  admin: CurrentAdmin;
  commentId: string;
  action: ModerationAction;
  reason?: string;
  expectedStatus?: CommentStatus;
}) {
  assertPermission(params.admin, "comments.moderate");
  const targetStatus = params.action === "approve" ? "APPROVED" : params.action === "reject" ? "REJECTED" : "HIDDEN";
  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.findUnique({ where: { id: params.commentId }, select: { id: true, status: true } });
    if (!comment) throw new CommentNotFoundError();

    if ((params.expectedStatus && params.expectedStatus !== comment.status) ||
        !permittedModerationActions(comment.status).includes(params.action)) throw new ForbiddenCommentTransitionError();

    const changed = await tx.comment.updateMany({
      where: { id: comment.id, status: comment.status },
      data: { status: targetStatus },
    });
    if (changed.count !== 1) throw new ForbiddenCommentTransitionError();
    await tx.auditLog.create({
      data: {
        adminId: params.admin.id,
        action: `COMMENT_${params.action.toUpperCase()}`,
        entityType: "Comment",
        entityId: comment.id,
        metadata: {
          previousStatus: comment.status,
          newStatus: targetStatus,
          ...(params.reason ? { reason: params.reason } : {}),
        },
      },
    });
    return { id: comment.id, previousStatus: comment.status, status: targetStatus };
  });
}
