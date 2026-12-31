import "server-only";
import { randomUUID } from "node:crypto";
import { getCurrentGuest } from "@/features/guest/guest-session";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getRateLimitClientIdentifier } from "@/lib/security/client-ip";
import { createPublishedReport } from "./public-reporting.repository";
import type { ReportSubmission } from "./public-reporting.schemas";
import { inspectImage, MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION } from "./image-validation";
import { putImage, verifyImage } from "./object-storage";

const SUBMISSION_LIMIT = { windowSeconds: 600, maxRequests: 5 };
const UPLOAD_LIMIT = { windowSeconds: 600, maxRequests: 12 };
const uploadPrefix = (guestId: string) => `public-reports/${guestId}/`;

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const target = new URL(request.url);
    const host = request.headers.get("host");
    // NextRequest normalizes loopback URLs to localhost even when the browser used an IP address.
    if (host) {
      if (/[\s,/@?#\\]/u.test(host)) return false;
      return origin === new URL(`${target.protocol}//${host}`).origin;
    }
    return origin === target.origin;
  } catch {
    return false;
  }
}

export async function uploadCapturedImage(request: Request): Promise<{ storageKey: string; mimeType: string; width: number; height: number; sizeBytes: number }> {
  const guest = await getCurrentGuest();
  if (!guest) throw new Error("GUEST_SESSION_REQUIRED");
  await enforceRateLimit(`public:image-upload|${guest.guest.id}|${getRateLimitClientIdentifier(request.headers)}`, UPLOAD_LIMIT);
  const formData = await request.formData();
  const file = formData.get("image");
  if (!(file instanceof File) || file.size > MAX_IMAGE_BYTES) throw new Error("INVALID_IMAGE");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const metadata = inspectImage(bytes);
  if (!metadata || file.type !== metadata.mimeType) throw new Error("INVALID_IMAGE");
  const storageKey = `${uploadPrefix(guest.guest.id)}${randomUUID()}`;
  await putImage(storageKey, bytes, metadata, guest.guest.id);
  return { storageKey, ...metadata };
}

export async function submitPublicReport(input: ReportSubmission, request: Request): Promise<{ publicCode: string }> {
  const guest = await getCurrentGuest();
  if (!guest) throw new Error("GUEST_SESSION_REQUIRED");
  await enforceRateLimit(`public:report-submit|${guest.guest.id}|${getRateLimitClientIdentifier(request.headers)}`, SUBMISSION_LIMIT);
  const imageFacts = new Map<string, { mimeType: string; sizeBytes: number; width: number; height: number }>();
  for (const { storageKey } of input.images) {
    if (!storageKey.startsWith(uploadPrefix(guest.guest.id))) {
      throw new Error("INVALID_IMAGE_REFERENCE");
    }
    const facts = await verifyImage(storageKey, guest.guest.id);
    if (!facts || facts.sizeBytes > MAX_IMAGE_BYTES || facts.width > MAX_IMAGE_DIMENSION || facts.height > MAX_IMAGE_DIMENSION) throw new Error("INVALID_IMAGE_REFERENCE");
    imageFacts.set(storageKey, facts);
  }
  const report = await createPublishedReport(guest.guest.id, input, imageFacts);
  return report;
}

