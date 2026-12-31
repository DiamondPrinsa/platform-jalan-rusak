import type { AdminRole } from "@/generated/prisma/enums";
import {
  getCurrentAdminFromHeaders,
  type CurrentAdmin,
} from "@/lib/auth/admin-session";
import {
  ForbiddenAdminError,
  UnauthenticatedAdminError,
  type Permission,
} from "@/lib/authorization/authorization.types";
import { getPermissionsForRole } from "@/lib/authorization/permissions";
import { prisma } from "@/lib/prisma";

export const ACTIVE_ASSIGNMENT_STATUSES = ["ASSIGNED", "IN_PROGRESS"] as const;

/**
 * Checks whether an authenticated, active administrator has a specific permission.
 * Returns false if admin is null or does not hold the permission.
 */
export function hasPermission(
  admin: CurrentAdmin | null | undefined,
  permission: Permission
): boolean {
  if (!admin) {
    return false;
  }

  return getPermissionsForRole(admin.role).has(permission);
}

/**
 * Checks whether an authenticated administrator holds one of the allowed roles.
 */
export function hasRole(
  admin: CurrentAdmin | null | undefined,
  allowedRoles: readonly AdminRole[]
): boolean {
  if (!admin) {
    return false;
  }

  return allowedRoles.includes(admin.role);
}

/**
 * Asserts that the provided headers belong to an authenticated, active administrator.
 */
export async function requireCurrentAdminFromHeaders(
  requestHeaders: Headers
): Promise<CurrentAdmin> {
  const admin = await getCurrentAdminFromHeaders(requestHeaders);
  if (!admin) {
    throw new UnauthenticatedAdminError();
  }
  return admin;
}

export function assertPermission(
  admin: CurrentAdmin | null | undefined,
  permission: Permission
): asserts admin is CurrentAdmin {
  if (!admin) {
    throw new UnauthenticatedAdminError();
  }
  if (!hasPermission(admin, permission)) {
    throw new ForbiddenAdminError();
  }
}

export function assertRole(
  admin: CurrentAdmin | null | undefined,
  allowedRoles: readonly AdminRole[]
): asserts admin is CurrentAdmin {
  if (!admin) {
    throw new UnauthenticatedAdminError();
  }
  if (!hasRole(admin, allowedRoles)) {
    throw new ForbiddenAdminError();
  }
}

export async function requirePermissionFromHeaders(
  requestHeaders: Headers,
  permission: Permission
): Promise<CurrentAdmin> {
  const admin = await requireCurrentAdminFromHeaders(requestHeaders);
  assertPermission(admin, permission);
  return admin;
}

export async function requireRoleFromHeaders(
  requestHeaders: Headers,
  allowedRoles: readonly AdminRole[]
): Promise<CurrentAdmin> {
  const admin = await requireCurrentAdminFromHeaders(requestHeaders);
  assertRole(admin, allowedRoles);
  return admin;
}

/**
 * Resource-level authorization check for report handling operations.
 * SUPER_ADMIN has unrestricted handling access; OPERATOR must hold an active
 * assignment (`ASSIGNED` or `IN_PROGRESS`) in PostgreSQL for `reportId`.
 */
export async function canAdminHandleReport(
  admin: CurrentAdmin | null | undefined,
  reportId: string,
  database: Pick<typeof prisma, "admin" | "reportAssignment"> = prisma
): Promise<boolean> {
  if (!admin || !hasPermission(admin, "reports.update_handling")) {
    return false;
  }

  const dbAdmin = await database.admin.findUnique({
    where: { id: admin.id },
    select: { id: true, userId: true, role: true, isActive: true },
  });

  if (!dbAdmin?.isActive || dbAdmin.role !== admin.role || dbAdmin.userId !== admin.userId) {
    return false;
  }

  if (dbAdmin.role === "SUPER_ADMIN") {
    return true;
  }

  if (dbAdmin.role !== "OPERATOR") {
    return false;
  }

  if (!reportId || typeof reportId !== "string") {
    return false;
  }

  const activeAssignment = await database.reportAssignment.findFirst({
    where: {
      reportId,
      adminId: dbAdmin.id,
      status: {
        in: [...ACTIVE_ASSIGNMENT_STATUSES],
      },
    },
    select: { id: true },
  });

  return activeAssignment !== null;
}

export async function requireReportHandlingAccessFromHeaders(
  requestHeaders: Headers,
  reportId: string
): Promise<CurrentAdmin> {
  const admin = await requirePermissionFromHeaders(
    requestHeaders,
    "reports.update_handling"
  );
  const allowed = await canAdminHandleReport(admin, reportId);
  if (!allowed) {
    throw new ForbiddenAdminError(
      "You are not actively assigned to handle this report."
    );
  }
  return admin;
}
