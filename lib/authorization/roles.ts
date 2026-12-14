import { AdminRole } from "@/generated/prisma/enums";

export const ADMIN_ROLES: readonly AdminRole[] = [
  AdminRole.SUPER_ADMIN,
  AdminRole.VERIFIER,
  AdminRole.OPERATOR,
] as const;

export function isAdminRole(value: unknown): value is AdminRole {
  return (
    typeof value === "string" &&
    (ADMIN_ROLES as readonly string[]).includes(value)
  );
}
