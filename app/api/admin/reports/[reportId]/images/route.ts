import { NextResponse } from "next/server";
import { WorkflowError } from "@/features/admin-workflows/workflow.errors";
import { ReportImageError, uploadAdminReportImage } from "@/features/admin-dashboard/report-images.service";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { withAdminRouteGuard } from "@/lib/authorization/guards";
import { RateLimitExceededError } from "@/lib/security/rate-limit";

export const POST = withAdminRouteGuard<{ params: Promise<{ reportId: string }> }>(async (request, admin, { params }) => {
  if (!request.headers.get("origin") || !isSameOrigin(request)) throw new ForbiddenAdminError();
  try {
    const { reportId } = await params;
    const data = await uploadAdminReportImage(admin, reportId, request);
    return NextResponse.json({ data }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ForbiddenAdminError) throw error;
    if (error instanceof ReportImageError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof RateLimitExceededError) {
      return NextResponse.json({ error: "Terlalu banyak unggahan." }, { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } });
    }
    if (error instanceof WorkflowError && error.code === "CONFLICT") {
      return NextResponse.json({ error: "Penugasan berubah. Muat ulang laporan." }, { status: 409 });
    }
    return NextResponse.json({ error: "Penyimpanan foto belum tersedia atau unggahan gagal." }, { status: 503 });
  }
}, { permission: "reports.upload_progress_image" });
