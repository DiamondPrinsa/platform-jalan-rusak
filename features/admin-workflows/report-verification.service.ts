import "server-only";
import type { VerificationStatus } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import type { Permission } from "@/lib/authorization/authorization.types";
import { WorkflowError } from "./workflow.errors";
import { assertActiveWorkflowAdmin, recordReportStatusChange, workflowTransaction } from "./workflow.persistence";
import { reportIdSchema, verificationInputSchema } from "./workflow.schemas";

const decisions = {
  verify: { status: "VERIFIED", permission: "reports.verify", auditAction: "REPORT_VERIFIED" },
  reject: { status: "REJECTED", permission: "reports.reject", auditAction: "REPORT_REJECTED" },
  mark_duplicate: { status: "DUPLICATE", permission: "reports.mark_duplicate", auditAction: "REPORT_MARKED_DUPLICATE" },
} as const satisfies Record<string, { status: VerificationStatus; permission: Permission; auditAction: string }>;

export async function verifyReport(admin: CurrentAdmin, rawReportId: string, rawInput: unknown) {
  const reportId = reportIdSchema.parse(rawReportId);
  const input = verificationInputSchema.parse(rawInput);
  const decision = decisions[input.action];

  return workflowTransaction(async (tx) => {
    await assertActiveWorkflowAdmin(tx, admin, decision.permission);
    const report = await tx.report.findUnique({
      where: { id: reportId },
      select: { verificationStatus: true },
    });
    if (!report) throw new WorkflowError("NOT_FOUND", "Report not found.");
    if (report.verificationStatus !== "PENDING") {
      throw new WorkflowError("CONFLICT", "Only pending reports can be reviewed.");
    }

    let duplicateOfId: string | undefined;
    if (input.action === "mark_duplicate") {
      duplicateOfId = input.primaryReportId;
      if (duplicateOfId === reportId) throw new WorkflowError("INVALID_INPUT", "A report cannot duplicate itself.");
      const primary = await tx.report.findUnique({
        where: { id: duplicateOfId },
        select: { duplicateOfId: true, verificationStatus: true },
      });
      if (!primary) {
        throw new WorkflowError("INVALID_INPUT", "Select an existing primary report.");
      }
      if (primary.duplicateOfId || primary.verificationStatus === "DUPLICATE") {
        throw new WorkflowError("CONFLICT", "The selected report is already a duplicate.");
      }
      const dependent = await tx.report.findFirst({
        where: { duplicateOfId: reportId },
        select: { id: true },
      });
      if (dependent) {
        throw new WorkflowError("CONFLICT", "This report is already the primary for another report.");
      }
    }

    const updated = await tx.report.update({
      where: { id: reportId },
      data: { verificationStatus: decision.status, duplicateOfId },
      select: { id: true, verificationStatus: true, duplicateOfId: true },
    });
    await recordReportStatusChange(tx, {
      reportId,
      adminId: admin.id,
      action: decision.auditAction,
      statusType: "VERIFICATION",
      oldStatus: report.verificationStatus,
      newStatus: decision.status,
      notes: input.action === "reject" ? input.reason : undefined,
      metadata: duplicateOfId ? { primaryReportId: duplicateOfId } : undefined,
    });
    return updated;
  });
}
