import { verifyReport } from "@/features/admin-workflows/report-verification.service";
import { adminWorkflowRoute } from "@/features/admin-workflows/workflow.route";

export const PATCH = adminWorkflowRoute(verifyReport);
