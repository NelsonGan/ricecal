/**
 * What the contact form sends and what becomes of it. The form and the route
 * (`src/app/api/contact/route.ts`) both read it, so they cannot disagree. No
 * imports, so `scripts/contact.test.mjs` can load it as it is.
 */

export const TOPICS = [
  "Something is broken",
  "Trouble logging a meal",
  "A calorie figure looks wrong",
  "Billing or subscription",
  "Delete my account",
  "Something else",
] as const;

export const LIMITS = { email: 160, message: 3000, name: 80 } as const;

/**
 * The field nobody sees. Browsers fill in a hidden field too, whatever its
 * `autocomplete` says, when its name or label is one they know. It was
 * "Company", and Chrome could put a visitor's company in it: their message was
 * then dropped and they were told it was sent. So neither may name anything a
 * person has.
 */
export const TRAP = { label: "Leave this empty", name: "leave_blank" } as const;

/** Whether a program filled the form in. */
export function trapped(body: unknown): boolean {
  return Boolean((body as Record<string, unknown> | null)?.[TRAP.name]);
}

export type ContactMessage = {
  email: string;
  message: string;
  name: string;
  topic: (typeof TOPICS)[number];
};

function text(value: unknown, limit: number): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length <= limit ? trimmed : null;
}

/** More than the longest message there can be, in the characters that take the most room. */
const LONGEST = 40_000;

/** The body as text, or null once there is too much of it, whatever its header says. */
export async function readBody(request: Request): Promise<string | null> {
  const decoder = new TextDecoder();
  let read = 0;
  let body = "";
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.byteLength;
    if (read > LONGEST) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  return body + decoder.decode();
}

export function isJson(request: Request): boolean {
  const type = request.headers.get("content-type")?.split(";")[0];
  return type?.trim().toLowerCase() === "application/json";
}

const ADDRESS =
  /^[^\s\p{Cc}@<>,;:"()]+@[^\s\p{Cc}@<>,;:"()]+\.[^\s\p{Cc}@<>,;:"()]+$/u;

/** Null when the message, the topic or an address we can answer is not there. */
export function readMessage(body: unknown): ContactMessage | null {
  const from = (body ?? {}) as Record<string, unknown>;
  const name = text(from.name, LIMITS.name);
  const email = text(from.email, LIMITS.email);
  const message = text(from.message, LIMITS.message);
  const topic = TOPICS.find((known) => known === from.topic);
  if (name === null || !email || !message || !topic) return null;
  if (!ADDRESS.test(email)) return null;
  // The name is optional, and one line whatever was sent.
  return { email, message, name: name.replace(/[\s\p{Cc}]+/gu, " "), topic };
}

/**
 * From our own address, because that is the only one we can prove is ours: an
 * email claiming to be from the visitor would fail DMARC. Reply goes to them.
 */
export function supportEmail(
  { email, message, name, topic }: ContactMessage,
  support: string,
) {
  return {
    from: { email: support, name: "RiceCal contact form" },
    replyTo: email,
    subject: `RiceCal: ${topic}`,
    text: [message, "", ...(name ? [name] : []), email].join("\n"),
    to: support,
  };
}
