import { createHash, randomBytes } from "node:crypto";

export const GUEST_TOKEN_BYTE_LENGTH = 32;
const GUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,256}$/;

/**
 * Generates a cryptographically secure random guest session token (>= 256 bits)
 * encoded in URL-safe base64url.
 */
export function generateGuestToken(): string {
  return randomBytes(GUEST_TOKEN_BYTE_LENGTH).toString("base64url");
}

/**
 * Validates that an incoming guest token matches expected URL-safe entropy format.
 */
export function isValidGuestTokenFormat(token: string | undefined | null): token is string {
  if (!token || typeof token !== "string") {
    return false;
  }
  return GUEST_TOKEN_PATTERN.test(token);
}

/**
 * Computes the SHA-256 hex digest of a raw guest token for database lookup/storage.
 * Raw tokens must never be stored in PostgreSQL or logged.
 */
export function hashGuestToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}
