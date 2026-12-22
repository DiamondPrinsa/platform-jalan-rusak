const configuredCount = Number(process.env.NEXT_PUBLIC_REPORT_MAX_IMAGES ?? "4");
const configuredBytes = Number(process.env.NEXT_PUBLIC_REPORT_MAX_IMAGE_BYTES ?? String(8 * 1024 * 1024));
export const MAX_REPORT_IMAGES = Number.isInteger(configuredCount) ? Math.max(1, Math.min(8, configuredCount)) : 4;
export const MAX_IMAGE_BYTES = Number.isInteger(configuredBytes) ? Math.max(256 * 1024, Math.min(20 * 1024 * 1024, configuredBytes)) : 8 * 1024 * 1024;
