import "server-only";
import { forbidden, redirect } from "next/navigation";
import type { AdminRole } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import {
  assertPermission,
  assertRole,
} from "@/lib/authorization/authorization";
import {
  ForbiddenAdminError,
  UnauthenticatedAdminError,
  type Permission,
} from "@/lib/authorization/authorization.types";
import { requireCurrentAdmin } from "@/lib/authorization/guards";

/**
 * Server Component guard: requires an authenticated, active administrator
 * or redirects to `/admin/login`.
 */
export async function requireAdminPage(): Promise<CurrentAdmin> {
  try {
    return await requireCurrentAdmin();
  } catch (error) {
    if (error instanceof UnauthenticatedAdminError) {
      redirect("/admin/login");
    }
    throw error;
  }
}

/**
 * Server Component guard: requires authentication (redirects to `/admin/login`)
 * AND the specified permission (triggers Next.js `forbidden()` 403 boundary).
 */
export async function requireAdminPagePermission(
  permission: Permission
): Promise<CurrentAdmin> {
  const admin = await requireAdminPage();
  try {
    assertPermission(admin, permission);
  } catch (error) {
    if (error instanceof ForbiddenAdminError) {
      forbidden();
    }
    throw error;
  }
  return admin;
}

/**
 * Server Component guard: requires authentication AND one of the allowed roles.
 */
export async function requireAdminPageRole(
  allowedRoles: readonly AdminRole[]
): Promise<CurrentAdmin> {
  const admin = await requireAdminPage();
  try {
    assertRole(admin, allowedRoles);
  } catch (error) {
    if (error instanceof ForbiddenAdminError) {
      forbidden();
    }
    throw error;
  }
  return admin;
}
