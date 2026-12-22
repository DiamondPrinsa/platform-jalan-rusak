import { getPublicImage } from "@/features/public-reporting/public-reporting.repository";
import { getImage } from "@/features/public-reporting/object-storage";

export async function GET(_request: Request, context: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await context.params;
  const image = await getPublicImage(imageId);
  if (!image) return new Response(null, { status: 404 });
  try {
    const object = await getImage(image.storageKey);
    if (!object.ok || !object.body) return new Response(null, { status: 404 });
    return new Response(object.body, { headers: { "Content-Type": image.mimeType, "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
