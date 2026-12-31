import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { reportIdSchema } from "@/features/admin-workflows/workflow.schemas";
import { workflowTransaction } from "@/features/admin-workflows/workflow.persistence";
import { inspectImage, MAX_IMAGE_BYTES } from "@/features/public-reporting/image-validation";
import { deleteImage, putImage, verifyImage } from "@/features/public-reporting/object-storage";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { assertPermission, canAdminHandleReport } from "@/lib/authorization/authorization";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export class ReportImageError extends Error {
  readonly status: 400 | 404 | 413 | 503;

  constructor(status: ReportImageError["status"], message: string) {
    super(message);
    this.status = status;
  }
}

async function readImageBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ReportImageError(400, "Pilih file foto.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) {
        void reader.cancel().catch(() => {});
        throw new ReportImageError(413, "Ukuran foto melebihi batas unggah.");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    reader.releaseLock();
  }
}

export async function uploadAdminReportImage(admin: CurrentAdmin, rawId: string, request: Request) {
  assertPermission(admin, "reports.upload_progress_image");
  const reportId = reportIdSchema.safeParse(rawId);
  const imageType = z.enum(["PROGRESS", "COMPLETION"]).safeParse(new URL(request.url).searchParams.get("type"));
  if (!reportId.success || !imageType.success) throw new ReportImageError(400, "Laporan atau jenis foto tidak valid.");
  if (!(await canAdminHandleReport(admin, reportId.data))) throw new ForbiddenAdminError();
  const report = await prisma.report.findUnique({ where: { id: reportId.data }, select: { id: true } });
  if (!report) throw new ReportImageError(404, "Laporan tidak ditemukan.");

  const mimeType = request.headers.get("content-type");
  if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
    throw new ReportImageError(400, "Gunakan foto JPEG, PNG, atau WebP.");
  }
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES) {
    throw new ReportImageError(413, "Ukuran foto melebihi batas unggah.");
  }
  await enforceRateLimit(`admin:report-image:${admin.id}`, { windowSeconds: 600, maxRequests: 20 });
  const bytes = await readImageBody(request);
  const metadata = inspectImage(bytes);
  if (!metadata || metadata.mimeType !== mimeType) throw new ReportImageError(400, "Isi atau dimensi foto tidak valid.");

  const storageKey = `admin-reports/${report.id}/${randomUUID()}`;
  try {
    await putImage(storageKey, bytes, metadata, admin.id);
    const stored = await verifyImage(storageKey, admin.id);
    if (!stored || stored.mimeType !== metadata.mimeType || stored.sizeBytes !== metadata.sizeBytes ||
        stored.width !== metadata.width || stored.height !== metadata.height) {
      throw new ReportImageError(503, "Foto belum tersedia di penyimpanan.");
    }

    return await workflowTransaction(async (tx) => {
      if (!(await canAdminHandleReport(admin, report.id, tx))) throw new ForbiddenAdminError();
      if (!(await tx.report.findUnique({ where: { id: report.id }, select: { id: true } }))) {
        throw new ReportImageError(404, "Laporan tidak ditemukan.");
      }
      const image = await tx.reportImage.create({
        data: { reportId: report.id, imageType: imageType.data, storageKey, ...metadata },
        select: { id: true, imageType: true, createdAt: true },
      });
      await tx.auditLog.create({
        data: {
          adminId: admin.id, action: "REPORT_IMAGE_UPLOADED", entityType: "ReportImage", entityId: image.id,
          metadata: { reportId: report.id, imageId: image.id, imageType: image.imageType },
        },
      });
      return image;
    });
  } catch (error) {
    // Keep the object if the database cannot confirm whether the write committed.
    try {
      const image = await prisma.reportImage.findUnique({ where: { storageKey }, select: { id: true } });
      if (!image) await deleteImage(storageKey);
    } catch {
      console.warn("[admin-report-image] Cleanup could not be confirmed.");
    }
    throw error;
  }
}
