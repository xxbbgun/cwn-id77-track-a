import { stamp } from "@/lib/stamp.js";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(stamp());
}
