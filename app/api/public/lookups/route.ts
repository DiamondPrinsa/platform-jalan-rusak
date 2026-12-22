import { NextRequest } from "next/server";
import { getPublicLookups, getRegions } from "@/features/public-reporting/public-reporting.repository";

export async function GET(request: NextRequest) {
  const type = request.nextUrl.searchParams.get("type");
  if (!type) return Response.json(await getPublicLookups(), { headers: { "Cache-Control": "public, max-age=3600" } });
  const parentId = request.nextUrl.searchParams.get("parent") ?? "";
  if (!parentId || parentId.length > 16 || !["regencies", "districts", "villages"].includes(type)) return Response.json({ error: "Pilihan wilayah tidak valid." }, { status: 400 });
  return Response.json({ data: await getRegions(type as "regencies" | "districts" | "villages", parentId) }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
