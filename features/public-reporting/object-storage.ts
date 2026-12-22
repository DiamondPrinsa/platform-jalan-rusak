import "server-only";
import { createHash, createHmac } from "node:crypto";

interface StorageConfig { endpoint: URL; bucket: string; region: string; accessKeyId: string; secretAccessKey: string }
function storageConfig(): StorageConfig {
  const { S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_REGION || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    throw new Error("OBJECT_STORAGE_NOT_CONFIGURED");
  }
  const endpoint = new URL(S3_ENDPOINT);
  if (endpoint.protocol !== "https:" && process.env.NODE_ENV === "production") throw new Error("OBJECT_STORAGE_ENDPOINT_REQUIRES_HTTPS");
  return { endpoint, bucket: S3_BUCKET, region: S3_REGION, accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY };
}

function hmac(key: Uint8Array | string, value: string): Buffer { return createHmac("sha256", key).update(value).digest(); }
function sha256(value: Uint8Array): string { return createHash("sha256").update(value).digest("hex"); }
function objectUrl(config: StorageConfig, key: string): URL {
  const url = new URL(config.endpoint);
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  url.pathname = `${url.pathname.replace(/\/$/, "")}/${encodeURIComponent(config.bucket)}/${encodedKey}`;
  return url;
}

async function signedRequest(method: "PUT" | "GET" | "HEAD" | "DELETE", key: string, body?: Uint8Array, mimeType?: string, ownerId?: string, dimensions?: { width: number; height: number }): Promise<Response> {
  const config = storageConfig();
  const url = objectUrl(config, key);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body ?? new Uint8Array());
  const headers: Record<string, string> = { host: url.host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
  if (mimeType) headers["content-type"] = mimeType;
  if (ownerId) headers["x-amz-meta-owner"] = ownerId;
  if (dimensions) {
    headers["x-amz-meta-width"] = String(dimensions.width);
    headers["x-amz-meta-height"] = String(dimensions.height);
  }
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map((name) => `${name}:${headers[name]?.trim()}\n`).join("");
  const canonicalRequest = [method, url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${config.region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${createHash("sha256").update(canonicalRequest).digest("hex")}`;
  const dateKey = hmac(`AWS4${config.secretAccessKey}`, date);
  const regionKey = hmac(dateKey, config.region);
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return fetch(url, { method, headers, ...(body ? { body: Buffer.from(body) } : {}), cache: "no-store" });
}

export async function putImage(key: string, bytes: Uint8Array, facts: { mimeType: string; width: number; height: number }, ownerId: string): Promise<void> {
  const response = await signedRequest("PUT", key, bytes, facts.mimeType, ownerId, facts);
  if (!response.ok) throw new Error("OBJECT_STORAGE_UPLOAD_FAILED");
}

export async function verifyImage(key: string, ownerId: string): Promise<{ mimeType: string; sizeBytes: number; width: number; height: number } | null> {
  const response = await signedRequest("HEAD", key);
  const width = Number(response.headers.get("x-amz-meta-width"));
  const height = Number(response.headers.get("x-amz-meta-height"));
  const sizeBytes = Number(response.headers.get("content-length"));
  const mimeType = response.headers.get("content-type") ?? "";
  if (!response.ok || response.headers.get("x-amz-meta-owner") !== ownerId || !["image/jpeg", "image/png", "image/webp"].includes(mimeType) || !width || !height || !sizeBytes) return null;
  return { mimeType, sizeBytes, width, height };
}

export async function getImage(key: string): Promise<Response> { return signedRequest("GET", key); }
export async function deleteImage(key: string): Promise<void> { await signedRequest("DELETE", key); }
