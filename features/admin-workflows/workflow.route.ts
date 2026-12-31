import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { withAdminRouteGuard } from "@/lib/authorization/guards";
import { readLimitedJson } from "@/lib/security/limited-json";
import { WorkflowError } from "./workflow.errors";

const errorStatus = { NOT_FOUND: 404, INVALID_INPUT: 400, CONFLICT: 409 } as const;
const noStore = { "Cache-Control": "no-store" };

export function adminWorkflowRoute(
  mutate: (admin: CurrentAdmin, reportId: string, input: unknown) => Promise<unknown>,
) {
  return withAdminRouteGuard<{ params: Promise<{ reportId: string }> }>(async (request, admin, context) => {
    if (!request.headers.get("origin") || !isSameOrigin(request)) {
      throw new ForbiddenAdminError("Same-origin requests are required.");
    }

    const body = await readLimitedJson(request, 16 * 1024);
    if (!body.ok) {
      const tooLarge = body.reason === "too-large";
      return NextResponse.json(
        { error: tooLarge ? "Request body is too large." : "Invalid JSON request body." },
        { status: tooLarge ? 413 : 400, headers: noStore },
      );
    }

    const { reportId } = await context.params;
    try {
      const data = await mutate(admin, reportId, body.value);
      return NextResponse.json({ data }, { headers: noStore });
    } catch (error) {
      if (error instanceof ForbiddenAdminError) throw error;
      if (error instanceof ZodError) {
        return NextResponse.json({ error: "Invalid workflow input." }, { status: 400, headers: noStore });
      }
      if (error instanceof WorkflowError) {
        return NextResponse.json({ error: error.message }, { status: errorStatus[error.code], headers: noStore });
      }
      console.error("[admin-workflow] Mutation failed.");
      return NextResponse.json({ error: "Unable to update report workflow." }, { status: 500, headers: noStore });
    }
  });
}
