import { NextResponse } from "next/server";
import { withAdminRouteGuard } from "@/lib/authorization/guards";

/**
 * Returns the authenticated active administrator profile derived strictly from
 * Better Auth session + PostgreSQL Admin record.
 */
export const GET = withAdminRouteGuard(async (_request, admin) => {
  return NextResponse.json(
    {
      admin: {
        id: admin.id,
        userId: admin.userId,
        name: admin.name,
        email: admin.email,
        role: admin.role,
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
});
