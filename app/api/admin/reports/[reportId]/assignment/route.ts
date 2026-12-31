import { manageReportAssignment } from "@/features/admin-workflows/report-assignment.service";
import { adminWorkflowRoute } from "@/features/admin-workflows/workflow.route";

export const PATCH = adminWorkflowRoute(manageReportAssignment);
