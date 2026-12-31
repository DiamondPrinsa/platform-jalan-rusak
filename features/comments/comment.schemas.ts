import { z } from "zod";
import { CommentStatus } from "@/generated/prisma/enums";

const hasValidTextCharacters = (value: string) => {
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u.test(value)) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
};

export const publicCommentInputSchema = z.object({
  displayName: z.string().trim().min(2).max(80).refine(hasValidTextCharacters, "Nama mengandung karakter yang tidak valid."),
  content: z.string().trim().min(3).max(2000).refine(hasValidTextCharacters, "Komentar mengandung karakter yang tidak valid."),
  website: z.string().max(200).optional(),
}).strict();

export const commentPageQuerySchema = z.object({
  cursor: z.string().max(300).optional(),
  pageSize: z.coerce.number().int().min(1).max(30).default(10),
});

export const moderationPageQuerySchema = commentPageQuerySchema.extend({
  status: z.enum(CommentStatus).default("PENDING"),
});

export const moderateCommentSchema = z.object({
  action: z.enum(["approve", "reject", "hide"]),
  reason: z.string().trim().max(500).optional(),
  expectedStatus: z.enum(CommentStatus).optional(),
}).strict();

export type PublicCommentInput = z.infer<typeof publicCommentInputSchema>;
export type ModerationAction = z.infer<typeof moderateCommentSchema>["action"];
