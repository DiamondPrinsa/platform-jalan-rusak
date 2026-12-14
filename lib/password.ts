import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

export const ARGON2ID_MEMORY_KIB = 65536; // 64 MiB
export const ARGON2ID_PASSES = 3;
export const ARGON2ID_PARALLELISM = 1;
export const ARGON2ID_TAG_LENGTH = 32;
export const ARGON2ID_SALT_LENGTH = 16;

function toBase64NoPad(buffer: Buffer): string {
  return buffer.toString("base64").replace(/=+$/g, "");
}

function fromBase64NoPad(value: string): Buffer {
  const paddingNeeded = (4 - (value.length % 4)) % 4;
  return Buffer.from(value + "=".repeat(paddingNeeded), "base64");
}

function deriveArgon2idKey(params: {
  password: string;
  salt: Buffer;
  memory: number;
  passes: number;
  parallelism: number;
  tagLength: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: params.password,
        nonce: params.salt,
        memory: params.memory,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

/**
 * Hashes a plaintext password using Argon2id (64 MiB, 3 passes, parallelism 1)
 * and returns a PHC-formatted string. Used by Better Auth's credential provider.
 */
export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0) {
    throw new Error("Password must not be empty.");
  }

  const salt = randomBytes(ARGON2ID_SALT_LENGTH);
  const derivedKey = await deriveArgon2idKey({
    password,
    salt,
    memory: ARGON2ID_MEMORY_KIB,
    passes: ARGON2ID_PASSES,
    parallelism: ARGON2ID_PARALLELISM,
    tagLength: ARGON2ID_TAG_LENGTH,
  });

  return `$argon2id$v=19$m=${ARGON2ID_MEMORY_KIB},t=${ARGON2ID_PASSES},p=${ARGON2ID_PARALLELISM}$${toBase64NoPad(salt)}$${toBase64NoPad(derivedKey)}`;
}

/**
 * Verifies a plaintext password against a PHC-formatted Argon2id hash string.
 * Used by Better Auth's credential provider.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (password.length === 0) {
    return false;
  }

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

  const derivedKey = await deriveArgon2idKey({
    password,
    salt,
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
