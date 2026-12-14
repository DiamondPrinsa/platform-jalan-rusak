import { isIP } from "node:net";

export interface TrustedProxyConfig {
  trustedProxies: string[];
  ipAddressHeaders: string[];
}

interface ParsedCidr {
  bytes: Uint8Array;
  prefix: number;
}

const IPV6_SUBNET_BITS = 64;

function parseEnvList(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function ipToBytes(ip: string): Uint8Array | null {
  const normalized = ip.trim().toLowerCase();
  const family = isIP(normalized);
  if (family === 4) {
    return Uint8Array.from(normalized.split(".").map((octet) => Number(octet)));
  }

  if (family !== 6) {
    return null;
  }

  // Handle IPv4-mapped IPv6 such as ::ffff:192.0.2.1
  if (normalized.startsWith("::ffff:") && isIP(normalized.slice(7)) === 4) {
    return Uint8Array.from(
      normalized
        .slice(7)
        .split(".")
        .map((octet) => Number(octet))
    );
  }

  const sides = normalized.split("::");
  if (sides.length > 2) {
    return null;
  }

  const left = sides[0] ? sides[0].split(":").filter(Boolean) : [];
  const right = sides[1] ? sides[1].split(":").filter(Boolean) : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0) {
    return null;
  }

  const groups = [
    ...left,
    ...Array.from({ length: missing }, () => "0"),
    ...right,
  ];
  if (groups.length !== 8) {
    return null;
  }

  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i += 1) {
    const val = Number.parseInt(groups[i] ?? "0", 16);
    if (!Number.isInteger(val) || val < 0 || val > 0xffff) {
      return null;
    }
    bytes[i * 2] = (val >> 8) & 0xff;
    bytes[i * 2 + 1] = val & 0xff;
  }
  return bytes;
}

function parseCidr(entry: string): ParsedCidr | null {
  const slashIndex = entry.lastIndexOf("/");
  const ipPart = slashIndex === -1 ? entry : entry.slice(0, slashIndex);
  const bytes = ipToBytes(ipPart);
  if (!bytes) {
    return null;
  }

  const maxBits = bytes.length * 8;
  if (slashIndex === -1) {
    return { bytes, prefix: maxBits };
  }

  const prefixText = entry.slice(slashIndex + 1);
  if (!/^\d+$/.test(prefixText)) {
    return null;
  }

  const prefix = Number(prefixText);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxBits) {
    return null;
  }

  return { bytes, prefix };
}

function matchesCidr(ipBytes: Uint8Array, cidr: ParsedCidr): boolean {
  if (ipBytes.length !== cidr.bytes.length) {
    return false;
  }

  let remaining = cidr.prefix;
  for (let i = 0; i < ipBytes.length && remaining > 0; i += 1) {
    const bits = remaining >= 8 ? 8 : remaining;
    const mask = bits === 8 ? 0xff : ((0xff << (8 - bits)) & 0xff);
    if (((ipBytes[i] ?? 0) & mask) !== ((cidr.bytes[i] ?? 0) & mask)) {
      return false;
    }
    remaining -= 8;
  }
  return true;
}

function normalizeIpKey(ip: string): string {
  const bytes = ipToBytes(ip);
  if (!bytes) {
    return ip.trim().toLowerCase();
  }

  if (bytes.length === 4) {
    return Array.from(bytes).join(".");
  }

  // Collapse IPv6 addresses to /64 prefix for rate-limit fairness
  const masked = new Uint8Array(16);
  const prefixBytes = Math.floor(IPV6_SUBNET_BITS / 8);
  for (let i = 0; i < prefixBytes; i += 1) {
    masked[i] = bytes[i] ?? 0;
  }

  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) {
    const val = ((masked[i] ?? 0) << 8) | (masked[i + 1] ?? 0);
    groups.push(val.toString(16).padStart(4, "0"));
  }
  return groups.join(":");
}

/**
 * Resolves trusted proxy settings from environment variables.
 * Never trusts client-supplied X-Forwarded-For unless TRUSTED_PROXY_IPS or TRUSTED_IP_HEADER is configured.
 */
export function getTrustedProxyConfig(): TrustedProxyConfig {
  const trustedProxies = parseEnvList(process.env.TRUSTED_PROXY_IPS).filter(
    (entry) => parseCidr(entry) !== null
  );
  const explicitHeader = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();

  const ipAddressHeaders: string[] = [];
  if (explicitHeader) {
    ipAddressHeaders.push(explicitHeader);
  }
  if (trustedProxies.length > 0 && !ipAddressHeaders.includes("x-forwarded-for")) {
    ipAddressHeaders.push("x-forwarded-for");
  }

  return {
    trustedProxies,
    ipAddressHeaders,
  };
}

/**
 * Extracts a trustworthy client IP from request headers using configured trusted proxies.
 * Arbitrary X-Forwarded-For headers from untrusted clients are ignored.
 */
export function resolveClientIp(headers: Headers): string | null {
  const { trustedProxies, ipAddressHeaders } = getTrustedProxyConfig();
  const parsedProxies = trustedProxies
    .map(parseCidr)
    .filter((cidr): cidr is ParsedCidr => cidr !== null);

  for (const headerName of ipAddressHeaders) {
    const rawValue = headers.get(headerName);
    if (!rawValue) {
      continue;
    }

    const parts = rawValue
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      continue;
    }

    if (parsedProxies.length > 0) {
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const candidate = parts[i];
        const candidateBytes = candidate ? ipToBytes(candidate) : null;
        if (!candidate || !candidateBytes) {
          break;
        }
        if (parsedProxies.some((proxy) => matchesCidr(candidateBytes, proxy))) {
          continue;
        }
        return normalizeIpKey(candidate);
      }
      continue;
    }

    // Without trustedProxies, only a single-value explicit TRUSTED_IP_HEADER is accepted
    if (headerName !== "x-forwarded-for" && parts.length === 1) {
      const candidate = parts[0];
      if (candidate && ipToBytes(candidate)) {
        return normalizeIpKey(candidate);
      }
    }
  }

  if (process.env.NODE_ENV !== "production") {
    return "127.0.0.1";
  }

  return null;
}

export function getRateLimitClientIdentifier(headers: Headers): string {
  return resolveClientIp(headers) ?? "no-trusted-ip";
}
