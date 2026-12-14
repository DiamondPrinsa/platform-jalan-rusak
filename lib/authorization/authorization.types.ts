import type { AdminRole } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";

export const PERMISSIONS = [
  "reports.read",
  "reports.verify",
  "reports.reject",
  "reports.mark_duplicate",
  "reports.update_handling",
  "reports.upload_progress_image",
  "reports.assign",
  "comments.moderate",
  "admins.read",
  "admins.create",
  "admins.update",
  "admins.deactivate",
  "audit_logs.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type AuthorizedAdmin = CurrentAdmin;

export class UnauthenticatedAdminError extends Error {
  public readonly statusCode = 401;

  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthenticatedAdminError";
  }
}

export class ForbiddenAdminError extends Error {
  public readonly statusCode = 403;

  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "ForbiddenAdminError";
  }
}

export type RolePermissionMap = Readonly<Record<AdminRole, readonly Permission[]>>;
