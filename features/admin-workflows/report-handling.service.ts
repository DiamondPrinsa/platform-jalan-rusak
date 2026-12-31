import "server-only";
import type { HandlingStatus } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { canAdminHandleReport } from "@/lib/authorization/authorization";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { WorkflowError } from "./workflow.errors";
import { recordReportStatusChange, workflowTransaction } from "./workflow.persistence";
import { handlingInputSchema, reportIdSchema } from "./workflow.schemas";

const transitions: Record<HandlingStatus, readonly HandlingStatus[]> = {
  NOT_STARTED: ["UNDER_REVIEW", "CANCELLED"],
  UNDER_REVIEW: ["PROPOSED", "CANCELLED"],
  PROPOSED: ["BUDGET_PROPOSED", "IN_PROGRESS", "CANCELLED"],
  BUDGET_PROPOSED: ["BUDGET_APPROVED", "IN_PROGRESS", "CANCELLED"],
  BUDGET_APPROVED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["IN_PROGRESS"],
  CANCELLED: [],
};

export function permittedHandlingStatuses(current: HandlingStatus, role: CurrentAdmin["role"]) {
  return current === "COMPLETED" && role !== "SUPER_ADMIN" ? [] : transitions[current];
}

export async function updateReportHandling(admin: CurrentAdmin, rawReportId: string, rawInput: unknown) {
  const reportId = reportIdSchema.parse(rawReportId);
  const input = handlingInputSchema.parse(rawInput);

  return workflowTransaction(async (tx) => {
    if (!(await canAdminHandleReport(admin, reportId, tx))) throw new ForbiddenAdminError();
    const report = await tx.report.findUnique({
      where: { id: reportId },
      select: { handlingStatus: true, verificationStatus: true },
    });
    if (!report) throw new WorkflowError("NOT_FOUND", "Report not found.");
    if (report.verificationStatus !== "VERIFIED") {
      throw new WorkflowError("CONFLICT", "Only verified reports are eligible for handling.");
    }
    if (report.handlingStatus !== input.expectedStatus) {
      throw new WorkflowError("CONFLICT", "The handling status changed. Refresh and try again.");
    }
    if (!transitions[report.handlingStatus].includes(input.status)) {
      throw new WorkflowError("CONFLICT", "This handling transition is not permitted.");
    }

    const reopening = report.handlingStatus === "COMPLETED";
    if (reopening) {
      if (admin.role !== "SUPER_ADMIN") throw new ForbiddenAdminError();
      if (!input.reason) throw new WorkflowError("INVALID_INPUT", "Reopening requires a reason.");
    }

    let completionImageId: string | undefined;
    if (input.status === "COMPLETED") {
      const image = await tx.reportImage.findFirst({
        where: {
          id: input.completionImageId,
          reportId,
          imageType: "COMPLETION",
          mimeType: { in: ["image/jpeg", "image/png", "image/webp"] },
        },
        select: { id: true },
      });
      if (!image) throw new WorkflowError("INVALID_INPUT", "Select a completion photo attached to this report.");
      completionImageId = image.id;
    }

    const updated = await tx.report.update({
      where: { id: reportId },
      data: { handlingStatus: input.status },
      select: { id: true, handlingStatus: true },
    });
    await recordReportStatusChange(tx, {
      reportId,
      adminId: admin.id,
      action: reopening ? "REPORT_HANDLING_REOPENED" : "REPORT_HANDLING_UPDATED",
      statusType: "HANDLING",
      oldStatus: report.handlingStatus,
      newStatus: input.status,
      notes: input.reason,
      metadata: completionImageId ? { completionImageId } : undefined,
    });
    return updated;
  });
}
