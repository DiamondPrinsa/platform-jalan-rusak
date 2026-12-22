import { z } from "zod";
import { HandlingStatus, LocationSource, VerificationStatus } from "@/generated/prisma/enums";
import { MAX_REPORT_IMAGES } from "./public-limits";

const optionalCode = z.string().trim().min(1).max(16).optional().or(z.literal(""));

export const reportQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  province: optionalCode,
  regency: optionalCode,
  category: z.string().uuid().optional().or(z.literal("")),
  verification: z.nativeEnum(VerificationStatus).optional(),
  handling: z.nativeEnum(HandlingStatus).optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(12),
});

export const reportSubmissionSchema = z.object({
  title: z.string().trim().min(8).max(200),
  requestId: z.string().uuid(),
  description: z.string().trim().min(5).max(10000),
  categoryId: z.string().uuid(),
  address: z.string().trim().min(5).max(2000),
  landmark: z.string().trim().max(255).optional().or(z.literal("")),
  provinceId: z.string().trim().min(1).max(16),
  regencyId: z.string().trim().min(1).max(16),
  districtId: optionalCode,
  villageId: optionalCode,
  latitude: z.number().finite().min(-90).max(90).nullable(),
  longitude: z.number().finite().min(-180).max(180).nullable(),
  locationSource: z.nativeEnum(LocationSource),
  accuracyMeters: z.number().finite().positive().max(100000).nullable(),
  images: z.array(z.object({ storageKey: z.string().min(1).max(512) })).min(1).max(MAX_REPORT_IMAGES),
}).superRefine((value, context) => {
  if ((value.latitude === null) !== (value.longitude === null)) context.addIssue({ code: "custom", path: ["latitude"], message: "Koordinat harus diisi berpasangan." });
  if ((value.locationSource === "GPS" || value.locationSource === "GPS_AND_MAP" || value.locationSource === "MAP") && value.latitude === null) context.addIssue({ code: "custom", path: ["latitude"], message: "Metode lokasi ini memerlukan koordinat." });
  if (value.accuracyMeters !== null && (value.latitude === null || (value.locationSource !== "GPS" && value.locationSource !== "GPS_AND_MAP"))) context.addIssue({ code: "custom", path: ["accuracyMeters"], message: "Akurasi hanya berlaku untuk koordinat GPS." });
  if (new Set(value.images.map((image) => image.storageKey)).size !== value.images.length) context.addIssue({ code: "custom", path: ["images"], message: "Foto tidak boleh berulang." });
});

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportSubmission = z.infer<typeof reportSubmissionSchema>;
