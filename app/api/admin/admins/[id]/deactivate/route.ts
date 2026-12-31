import { NextResponse, type NextRequest } from "next/server";
import {
  AdminDeactivationConflictError,
  AdminProvisioningValidationError,
  deactivateAdminBySuperAdmin,
} from "@/lib/auth/admin-provisioning";
import { withAdminRouteGuard } from "@/lib/authorization/guards";
import { z } from "zod";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";

/**
 * Deactivates an administrator and revokes all active Better Auth sessions (SUPER_ADMIN only).
 */
export const POST = withAdminRouteGuard<{ params: Promise<{ id: string }> }>(
  async (request: NextRequest, _admin, context) => {
    if (!request.headers.get("origin") || !isSameOrigin(request)) throw new ForbiddenAdminError();
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) {
      return NextResponse.json(
        { error: "Administrator ID is required." },
        { status: 400 }
      );
    }

    try {
      await deactivateAdminBySuperAdmin({
        requestHeaders: request.headers,
        targetAdminId: id,
      });

      return NextResponse.json(
        { deactivated: true },
        {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    } catch (error) {
      if (error instanceof ForbiddenAdminError) throw error;
      if (error instanceof AdminDeactivationConflictError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      if (error instanceof AdminProvisioningValidationError) {
        return NextResponse.json(
          { error: error.message },
          { status: 400 }
        );
      }

      return NextResponse.json(
        { error: "Unable to deactivate administrator." },
        { status: 500 }
      );
    }
  },
  { permission: "admins.deactivate" }
);
