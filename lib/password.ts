import { argon2Sync, randomBytes, timingSafeEqual } from "node:crypto";

const ARGON2ID_MEMORY_KIB = 65536; // 64 MiB
const ARGON2ID_PASSES = 3;
const ARGON2ID_PARALLELISM = 1;
const ARGON2ID_TAG_LENGTH = 32;
const ARGON2ID_SALT_LENGTH = 16;

function toBase64NoPad(buffer: Buffer): string {
  return buffer.toString("base64").replace(/=+$/g, "");
}

function fromBase64NoPad(value: string): Buffer {
  const paddingNeeded = (4 - (value.length % 4)) % 4;
  return Buffer.from(value + "=".repeat(paddingNeeded), "base64");
}

/**
 * Hashes a plaintext password using Argon2id and returns a PHC-formatted string.
 */
export function hashPassword(password: string): string {
  if (password.length === 0) {
    throw new Error("Password must not be empty.");
  }

  const salt = randomBytes(ARGON2ID_SALT_LENGTH);
  const derivedKey = argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    memory: ARGON2ID_MEMORY_KIB,
    passes: ARGON2ID_PASSES,
    parallelism: ARGON2ID_PARALLELISM,
    tagLength: ARGON2ID_TAG_LENGTH,
  });

  return `$argon2id$v=19$m=${ARGON2ID_MEMORY_KIB},t=${ARGON2ID_PASSES},p=${ARGON2ID_PARALLELISM}$${toBase64NoPad(salt)}$${toBase64NoPad(derivedKey)}`;
}

/**
 * Verifies a plaintext password against a PHC-formatted Argon2id hash string.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[1] !== "argon2id" || parts[2] !== "v=19") {
    return false;
  }

  const paramEntries = parts[3].split(",");
  const params: Record<string, number> = {};
  for (const entry of paramEntries) {
    const [key, rawVal] = entry.split("=");
    const numVal = Number(rawVal);
    if (!key || !Number.isInteger(numVal) || numVal <= 0) {
      return false;
    }
    params[key] = numVal;
  }

  const memory = params.m;
  const passes = params.t;
  const parallelism = params.p;
  if (!memory || !passes || !parallelism) {
    return false;
  }

  const salt = fromBase64NoPad(parts[4]);
  const expectedHash = fromBase64NoPad(parts[5]);
  if (salt.length === 0 || expectedHash.length === 0) {
    return false;
  }

  const derivedKey = argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: expectedHash.length,
  });

  if (derivedKey.length !== expectedHash.length) {
    return false;
  }

  return timingSafeEqual(derivedKey, expectedHash);
}
