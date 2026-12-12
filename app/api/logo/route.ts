import { database } from "../../store";

export const dynamic = "force-dynamic";

export function GET() {
  const logo = database().prepare("SELECT logo FROM site").get()?.logo;
  if (!(logo instanceof Uint8Array)) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(logo), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
