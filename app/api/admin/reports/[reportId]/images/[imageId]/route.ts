import { NextResponse } from "next/server";
import { reportIdSchema } from "@/features/admin-workflows/workflow.schemas";
import { getAdminImage } from "@/features/admin-dashboard/report-read.repository";
import { getImage } from "@/features/public-reporting/object-storage";
import { withAdminRouteGuard } from "@/lib/authorization/guards";

export const GET = withAdminRouteGuard<{ params: Promise<{ reportId: string; imageId: string }> }>(async (_request, admin, { params }) => {
  const { reportId, imageId } = await params;
  const report = reportIdSchema.safeParse(reportId);
  const image = reportIdSchema.safeParse(imageId);
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!report.success || !image.success) return new NextResponse(null, { status: 404, headers });
  const record = await getAdminImage(admin, report.data, image.data);
  if (!record || !["image/jpeg", "image/png", "image/webp"].includes(record.mimeType)) {
    return new NextResponse(null, { status: 404, headers });
  }
  try {
    const object = await getImage(record.storageKey);
    if (!object.ok || !object.body) return new NextResponse(null, { status: object.status === 404 ? 404 : 503, headers });
    return new NextResponse(object.body, { headers: { ...headers, "Content-Type": record.mimeType } });
  } catch {
    return new NextResponse(null, { status: 503, headers });
  }
}, { permission: "reports.read" });
