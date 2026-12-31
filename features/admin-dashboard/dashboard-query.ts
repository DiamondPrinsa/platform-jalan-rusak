import { z } from "zod";
import { AssignmentStatus, CommentStatus, HandlingStatus, PublicationStatus, VerificationStatus } from "@/generated/prisma/enums";

export type SearchParams = Record<string, string | string[] | undefined>;
export const PAGE_SIZE = 15;
const maxPage = 10_000;
const shortText = z.string().trim().max(120).refine((value) => value.isWellFormed() && !value.includes("\0"));
const regionCode = z.string().trim().min(1).max(16);

export function searchValue<T>(params: SearchParams, name: string, schema: z.ZodType<T>): T | undefined {
  const result = schema.safeParse(params[name]);
  return result.success ? result.data : undefined;
}

export function readReportFilters(params: SearchParams) {
  return {
    q: searchValue(params, "q", shortText),
    verification: searchValue(params, "verification", z.enum(VerificationStatus)),
    handling: searchValue(params, "handling", z.enum(HandlingStatus)),
    publication: searchValue(params, "publication", z.enum(PublicationStatus)),
    category: searchValue(params, "category", z.uuid()),
    province: searchValue(params, "province", regionCode),
    regency: searchValue(params, "regency", regionCode),
    operator: searchValue(params, "operator", z.uuid()),
    from: searchValue(params, "from", z.iso.date()),
    to: searchValue(params, "to", z.iso.date()),
  };
}

export function readAssignmentStatus(params: SearchParams) {
  return searchValue(params, "status", z.enum(AssignmentStatus));
}

export function readCommentStatus(params: SearchParams) {
  return searchValue(params, "status", z.enum(CommentStatus)) ?? "PENDING";
}

export function readAuditFilters(params: SearchParams) {
  return {
    admin: searchValue(params, "admin", z.uuid()),
    action: searchValue(params, "action", shortText),
    entity: searchValue(params, "entity", shortText),
    from: searchValue(params, "from", z.iso.date()),
    to: searchValue(params, "to", z.iso.date()),
  };
}

export function readPage(params: SearchParams, count: number) {
  const requested = searchValue(params, "page", z.string().regex(/^\d{1,5}$/).transform(Number)) ?? 1;
  const pages = Math.min(maxPage, Math.max(1, Math.ceil(count / PAGE_SIZE)));
  const page = Math.min(pages, Math.max(1, requested));
  return { page, pages, count, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE };
}

export function dateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  const end = to ? new Date(`${to}T00:00:00+07:00`) : undefined;
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  return { gte: from ? new Date(`${from}T00:00:00+07:00`) : undefined, lt: end };
}
