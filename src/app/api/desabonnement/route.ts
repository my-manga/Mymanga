import { unsubscribe } from "@/lib/unsubscribe";

/** Désabonnement en un clic envoyé par les messageries (RFC 8058). */
export async function POST(request: Request) {
  const ok = await unsubscribe(new URL(request.url).searchParams.get("jeton"));
  return new Response(null, { status: ok ? 200 : 400 });
}
