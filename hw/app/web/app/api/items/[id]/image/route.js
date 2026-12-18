import { loadVisibleItem } from "@/lib/items.js";
import { imageInfo } from "@/lib/image.mjs";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const { id } = await params;
  const { row, response } = await loadVisibleItem(id, "image");
  if (response) return response;
  const info = imageInfo(row.image);
  return new Response(row.image, {
    headers: { "Content-Type": info?.type === "png" ? "image/png" : "image/jpeg", "Cache-Control": "private, max-age=3600" },
  });
}
