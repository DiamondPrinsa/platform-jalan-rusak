import { NextResponse } from "next/server";
import {
  AdminEmailConflictError,
  AdminProvisioningValidationError,
  listAdminsForSuperAdmin,
  provisionAdminBySuperAdmin,
} from "@/lib/auth/admin-provisioning";
import { createAdminSchema } from "@/lib/auth/admin-auth.schemas";
import { withAdminRouteGuard } from "@/lib/authorization/guards";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { readLimitedJson } from "@/lib/security/limited-json";

/**
 * Lists administrator accounts (SUPER_ADMIN only).
 */
export const GET = withAdminRouteGuard(
  async (_request, admin) => {
    const admins = await listAdminsForSuperAdmin(admin);
    return NextResponse.json(
      { admins },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  },
  { permission: "admins.read" }
);

/**
 * Provisions a new administrator account (SUPER_ADMIN only).
 */
export const POST = withAdminRouteGuard(
  async (request) => {
    if (!request.headers.get("origin") || !isSameOrigin(request)) throw new ForbiddenAdminError();
    const body = await readLimitedJson(request, 16 * 1024);
    if (!body.ok) {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: body.reason === "too-large" ? 413 : 400 }
      );
    }

    const parsed = createAdminSchema.safeParse(body.value);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 }
      );
    }

    try {
      const created = await provisionAdminBySuperAdmin({
        requestHeaders: request.headers,
        input: parsed.data,
      });

      return NextResponse.json(
        { admin: created },
        {
          status: 201,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    } catch (error) {
      if (error instanceof AdminEmailConflictError) {
        return NextResponse.json(
          { error: error.message },
          { status: 409 }
        );
      }

      if (error instanceof AdminProvisioningValidationError) {
        return NextResponse.json(
          { error: error.message },
          { status: 400 }
        );
      }

      return NextResponse.json(
        { error: "Unable to create administrator account." },
        { status: 500 }
      );
    }
  },
  { permission: "admins.create" }
);
