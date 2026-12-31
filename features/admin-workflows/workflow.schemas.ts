import { z } from "zod";
import { HandlingStatus } from "@/generated/prisma/enums";

export const reportIdSchema = z.uuid().toLowerCase();
const reason = z.string().trim().min(1).max(2000)
  .refine((value) => value.isWellFormed() && !value.includes("\0"), "Reason must contain valid text.");

export const verificationInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("verify") }),
  z.strictObject({ action: z.literal("reject"), reason }),
  z.strictObject({ action: z.literal("mark_duplicate"), primaryReportId: reportIdSchema }),
]);

const expectedStatus = z.enum(HandlingStatus);
export const handlingInputSchema = z.discriminatedUnion("status", [
  z.strictObject({
    expectedStatus,
    status: z.enum(["UNDER_REVIEW", "PROPOSED", "BUDGET_PROPOSED", "BUDGET_APPROVED"]),
    reason: reason.optional(),
  }),
  z.strictObject({ expectedStatus, status: z.literal("IN_PROGRESS"), reason: reason.optional() }),
  z.strictObject({ expectedStatus, status: z.literal("CANCELLED"), reason }),
  z.strictObject({
    expectedStatus,
    status: z.literal("COMPLETED"),
    completionImageId: z.uuid(),
    reason: reason.optional(),
  }),
]);

export const assignmentInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("assign"), operatorId: z.uuid() }),
  z.strictObject({
    action: z.literal("reassign"),
    assignmentId: z.uuid(),
    operatorId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("update_status"),
    assignmentId: z.uuid(),
    expectedStatus: z.enum(["ASSIGNED", "IN_PROGRESS"]),
    status: z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  }),
]);
