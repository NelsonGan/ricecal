import { env } from "cloudflare:workers";

import { readMessage, supportEmail } from "@/lib/contact";
import { CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-dynamic";

/** More than the longest message there can be, in the characters that take the most room. */
const LONGEST = 40_000;

const answer = (status: number) =>
  new Response(null, { headers: { "cache-control": "no-store" }, status });

/** Emails a message from the contact form to support, and keeps no copy. */
export async function POST(request: Request) {
  // Another site cannot send JSON here without asking first, and nothing says
  // yes to it.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return answer(415);
  }

  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await env.CONTACT_LIMITER.limit({ key })).success) return answer(429);
  if (Number(request.headers.get("content-length") ?? 0) > LONGEST) {
    return answer(413);
  }

  let body: Record<string, unknown> | null;
  try {
    body = await request.json();
  } catch {
    return answer(400);
  }

  // Nobody sees this field, so only a program fills it in. It is told that it
  // worked.
  if (body?.company) return answer(204);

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
