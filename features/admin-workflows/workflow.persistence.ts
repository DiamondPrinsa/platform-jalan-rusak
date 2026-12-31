import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { HandlingStatus, VerificationStatus } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { assertPermission } from "@/lib/authorization/authorization";
import { ForbiddenAdminError, type Permission } from "@/lib/authorization/authorization.types";
import { prisma } from "@/lib/prisma";
import { WorkflowError } from "./workflow.errors";

export async function workflowTransaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await prisma.$transaction(run, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    // Prisma can propagate the PostgreSQL adapter error directly when COMMIT fails.
    const cause = error instanceof Error ? error.cause : undefined;
    const adapterConflict = typeof cause === "object" && cause !== null &&
      "kind" in cause && cause.kind === "TransactionWriteConflict";
    if ((error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") || adapterConflict) {
      throw new WorkflowError("CONFLICT", "The workflow changed concurrently. Refresh and try again.");
    }
    throw error;
  }
}

export async function assertActiveWorkflowAdmin(
  tx: Prisma.TransactionClient,
  admin: CurrentAdmin,
  permission: Permission,
) {
  assertPermission(admin, permission);
  const current = await tx.admin.findUnique({
    where: { id: admin.id },
    select: { isActive: true, role: true, userId: true },
  });
  if (!current?.isActive || current.role !== admin.role || current.userId !== admin.userId) {
    throw new ForbiddenAdminError();
  }
}

type ReportStatusChange =
  | { statusType: "VERIFICATION"; oldStatus: VerificationStatus; newStatus: VerificationStatus }
  | { statusType: "HANDLING"; oldStatus: HandlingStatus; newStatus: HandlingStatus };

export async function recordReportStatusChange(
  tx: Prisma.TransactionClient,
  change: ReportStatusChange & {
    reportId: string;
    adminId: string;
    action: string;
    notes?: string;
    metadata?: Prisma.InputJsonObject;
  },
) {
  const { reportId, adminId, action, statusType, oldStatus, newStatus, notes, metadata } = change;
  await tx.reportStatusHistory.create({
    data: { reportId, adminId, statusType, oldStatus, newStatus, notes },
  });
  await tx.auditLog.create({
    data: {
      adminId,
      action,
      entityType: "Report",
      entityId: reportId,
      metadata: { ...metadata, previousStatus: oldStatus, newStatus },
    },
  });
}
