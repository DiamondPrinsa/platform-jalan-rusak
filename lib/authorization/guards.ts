import "server-only";
import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { AdminRole } from "@/generated/prisma/enums";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import {
  assertPermission,
  assertRole,
  requireCurrentAdminFromHeaders,
  requirePermissionFromHeaders,
  requireReportHandlingAccessFromHeaders,
  requireRoleFromHeaders,
} from "@/lib/authorization/authorization";
import {
  ForbiddenAdminError,
  UnauthenticatedAdminError,
  type Permission,
} from "@/lib/authorization/authorization.types";

/**
 * Server guard using active Next.js request headers.
 */
export async function requireCurrentAdmin(): Promise<CurrentAdmin> {
  const requestHeaders = await headers();
  return requireCurrentAdminFromHeaders(requestHeaders);
}

/**
 * Server guard enforcing a specific RBAC permission using active Next.js request headers.
 */
export async function requirePermission(
  permission: Permission
): Promise<CurrentAdmin> {
  const requestHeaders = await headers();
  return requirePermissionFromHeaders(requestHeaders, permission);
}

/**
 * Server guard enforcing one of the allowed roles using active Next.js request headers.
 */
export async function requireRole(
  allowedRoles: readonly AdminRole[]
): Promise<CurrentAdmin> {
  const requestHeaders = await headers();
  return requireRoleFromHeaders(requestHeaders, allowedRoles);
}

/**
 * Server guard enforcing both handling permission and operator report assignment.
 */
export async function requireReportHandlingAccess(
  reportId: string
): Promise<CurrentAdmin> {
  const requestHeaders = await headers();
  return requireReportHandlingAccessFromHeaders(requestHeaders, reportId);
}

export interface RouteGuardOptions {
  permission?: Permission;
  roles?: readonly AdminRole[];
}

/**
 * Route Handler wrapper that enforces server-side administrator authentication
 * and optional permission/role checks before invoking the handler.
 */
export function withAdminRouteGuard<TContext = unknown>(
  handler: (
    request: NextRequest,
    admin: CurrentAdmin,
    context: TContext
  ) => Promise<NextResponse>,
  options: RouteGuardOptions = {}
) {
  return async (request: NextRequest, context: TContext): Promise<NextResponse> => {
    try {
      const admin = await requireCurrentAdminFromHeaders(request.headers);

      if (options.permission) {
        assertPermission(admin, options.permission);
      }

      if (options.roles) {
        assertRole(admin, options.roles);
      }

      return await handler(request, admin, context);
    } catch (error) {
      if (error instanceof UnauthenticatedAdminError) {
        return NextResponse.json(
          { error: "Authentication required." },
          { status: 401 }
        );
      }

      if (error instanceof ForbiddenAdminError) {
        return NextResponse.json(
          { error: error.message },
          { status: 403 }
        );
      }

      throw error;
    }
  };
}
