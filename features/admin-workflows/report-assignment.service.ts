import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { ACTIVE_ASSIGNMENT_STATUSES } from "@/lib/authorization/authorization";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { WorkflowError } from "./workflow.errors";
import { assertActiveWorkflowAdmin, workflowTransaction } from "./workflow.persistence";
import { assignmentInputSchema, reportIdSchema } from "./workflow.schemas";

const transitions = {
  ASSIGNED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
} satisfies Record<(typeof ACTIVE_ASSIGNMENT_STATUSES)[number], readonly string[]>;

export function permittedAssignmentStatuses(status: keyof typeof transitions | "COMPLETED" | "CANCELLED") {
  return status === "ASSIGNED" || status === "IN_PROGRESS" ? transitions[status] : [];
}

const assignmentSelect = {
  id: true,
  reportId: true,
  adminId: true,
  status: true,
  assignedAt: true,
  completedAt: true,
} satisfies Prisma.ReportAssignmentSelect;

async function updateAssignmentStatus(
  tx: Prisma.TransactionClient,
  admin: CurrentAdmin,
  reportId: string,
  input: Extract<ReturnType<typeof assignmentInputSchema.parse>, { action: "update_status" }>,
) {
  const isOperator = admin.role === "OPERATOR";
  await assertActiveWorkflowAdmin(tx, admin, isOperator ? "reports.update_handling" : "reports.assign");
  const assignment = await tx.reportAssignment.findFirst({
    where: {
      id: input.assignmentId,
      reportId,
      ...(isOperator ? { adminId: admin.id } : {}),
    },
    select: { id: true, status: true },
  });
  if (!assignment) {
    if (isOperator) throw new ForbiddenAdminError();
    throw new WorkflowError("NOT_FOUND", "Assignment not found for this report.");
  }

  const allowedStatuses: readonly string[] = permittedAssignmentStatuses(input.expectedStatus);
  if (assignment.status !== input.expectedStatus || !allowedStatuses.includes(input.status)) {
    throw new WorkflowError("CONFLICT", "This assignment transition is not permitted.");
  }

  const updated = await tx.reportAssignment.update({
    where: { id: assignment.id },
    data: {
      status: input.status,
      ...(input.status === "COMPLETED" ? { completedAt: new Date() } : {}),
    },
    select: assignmentSelect,
  });
  await tx.auditLog.create({
    data: {
      adminId: admin.id,
      action: "REPORT_ASSIGNMENT_STATUS_UPDATED",
      entityType: "ReportAssignment",
      entityId: updated.id,
      metadata: { reportId, previousStatus: assignment.status, newStatus: updated.status },
    },
  });
  return updated;
}

export async function manageReportAssignment(admin: CurrentAdmin, rawReportId: string, rawInput: unknown) {
  const reportId = reportIdSchema.parse(rawReportId);
  const input = assignmentInputSchema.parse(rawInput);

  try {
    return await workflowTransaction(async (tx) => {
      if (input.action === "update_status") return updateAssignmentStatus(tx, admin, reportId, input);

      await assertActiveWorkflowAdmin(tx, admin, "reports.assign");
      const report = await tx.report.findUnique({ where: { id: reportId }, select: { id: true } });
      if (!report) throw new WorkflowError("NOT_FOUND", "Report not found.");

      const active = await tx.reportAssignment.findFirst({
        where: { reportId, status: { in: [...ACTIVE_ASSIGNMENT_STATUSES] } },
        select: { id: true, adminId: true, status: true },
      });
      if (input.action === "assign" && active) {
        throw new WorkflowError("CONFLICT", "This report already has an active assignment.");
      }
      if (input.action === "reassign" && active?.id !== input.assignmentId.toLowerCase()) {
        throw new WorkflowError("CONFLICT", "The active assignment changed. Refresh and try again.");
      }

      const operator = await tx.admin.findUnique({
        where: { id: input.operatorId },
        select: { id: true, role: true, isActive: true },
      });
      if (!operator?.isActive || operator.role !== "OPERATOR") {
        throw new WorkflowError("INVALID_INPUT", "Select an active operator.");
      }
      if (active?.adminId === operator.id) {
        throw new WorkflowError("CONFLICT", "This report is already assigned to that operator.");
      }

      if (active) {
        await tx.reportAssignment.update({ where: { id: active.id }, data: { status: "CANCELLED" } });
      }
      const assigned = await tx.reportAssignment.create({
        data: { reportId, adminId: operator.id },
        select: assignmentSelect,
      });
      await tx.auditLog.create({
        data: {
          adminId: admin.id,
          action: active ? "REPORT_REASSIGNED" : "REPORT_ASSIGNED",
          entityType: "ReportAssignment",
          entityId: assigned.id,
          metadata: {
            reportId,
            operatorId: operator.id,
            newStatus: assigned.status,
            ...(active ? {
              previousAssignmentId: active.id,
              previousOperatorId: active.adminId,
              previousStatus: active.status,
              previousAssignmentNewStatus: "CANCELLED",
            } : {}),
          },
        },
      });
      return assigned;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new WorkflowError("CONFLICT", "This report already has an active assignment.");
    }
    throw error;
  }
}
