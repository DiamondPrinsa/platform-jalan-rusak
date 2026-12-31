import { updateReportHandling } from "@/features/admin-workflows/report-handling.service";
import { adminWorkflowRoute } from "@/features/admin-workflows/workflow.route";

export const PATCH = adminWorkflowRoute(updateReportHandling);
