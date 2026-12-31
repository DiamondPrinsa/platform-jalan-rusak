import { AdminRole } from "@/generated/prisma/enums";
import {
  PERMISSIONS,
  type Permission,
  type RolePermissionMap,
} from "@/lib/authorization/authorization.types";

export const ROLE_PERMISSIONS: RolePermissionMap = {
  [AdminRole.SUPER_ADMIN]: PERMISSIONS,
  [AdminRole.VERIFIER]: [
    "reports.read",
    "reports.verify",
    "reports.reject",
    "reports.mark_duplicate",
    "comments.moderate",
  ],
  [AdminRole.OPERATOR]: [
    "reports.read",
    "reports.update_handling",
    "reports.upload_progress_image",
  ],
} as const;

const ROLE_PERMISSION_SETS: Record<AdminRole, ReadonlySet<Permission>> = {
  [AdminRole.SUPER_ADMIN]: new Set(ROLE_PERMISSIONS[AdminRole.SUPER_ADMIN]),
  [AdminRole.VERIFIER]: new Set(ROLE_PERMISSIONS[AdminRole.VERIFIER]),
  [AdminRole.OPERATOR]: new Set(ROLE_PERMISSIONS[AdminRole.OPERATOR]),
};

export function getPermissionsForRole(role: AdminRole): ReadonlySet<Permission> {
  return ROLE_PERMISSION_SETS[role];
}
