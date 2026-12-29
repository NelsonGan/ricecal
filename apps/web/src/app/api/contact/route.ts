import { env } from "cloudflare:workers";

import { clientNetwork } from "@/lib/client-network";
import { isJson, readBody, readMessage, supportEmail, trapped } from "@/lib/contact";
import { CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-dynamic";

const answer = (status: number) =>
  new Response(null, { headers: { "cache-control": "no-store" }, status });

/** Emails a message from the contact form to support, and keeps no copy. */
export async function POST(request: Request) {
  // Another site cannot send JSON here without asking first, and nothing says
  // yes to it.
  if (!isJson(request)) return answer(415);

  const key = clientNetwork(request.headers.get("cf-connecting-ip") ?? "unknown");
  if (!(await env.CONTACT_LIMITER.limit({ key })).success) return answer(429);
  const raw = await readBody(request);
  if (raw === null) return answer(413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return answer(400);
  }

  // A program is told that it worked.
  if (trapped(body)) return answer(204);

  const message = readMessage(body);
  if (!message) return answer(400);

  try {
    await env.EMAIL.send(supportEmail(message, CONTACT_EMAIL));
  } catch (error) {
    // The reason only: what was written is not for the logs.
    console.error(
      "[ricecal-web] contact form",
      (error as { code?: string })?.code ?? "failed",
    );
    return answer(502);
  }
  return answer(204);
}
