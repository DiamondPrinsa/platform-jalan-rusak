import type { AdminRole } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";

export interface CurrentAdmin {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: AdminRole;
}

/**
 * Resolves the authenticated, active administrator from the given request headers.
 * Always verifies authoritative Admin status (`isActive`) and `role` from PostgreSQL.
 */
export async function getCurrentAdminFromHeaders(
  requestHeaders: Headers
): Promise<CurrentAdmin | null> {
  const sessionResult = await auth.api.getSession({
    headers: requestHeaders,
  });

  if (!sessionResult?.user?.id || !sessionResult?.session?.id) {
    return null;
  }

  const admin = await prisma.admin.findUnique({
    where: { userId: sessionResult.user.id },
    select: {
      id: true,
      userId: true,
      role: true,
      isActive: true,
      user: {
        select: {
          name: true,
          email: true,
        },
      },
    },
  });

  if (!admin || !admin.isActive) {
    return null;
  }

  return {
    id: admin.id,
    userId: admin.userId,
    name: admin.user.name,
    email: admin.user.email,
    role: admin.role,
  };
}

/**
 * Normalizes email addresses consistently across authentication and provisioning flows.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
