"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { EVENTS, track } from "@/lib/analytics";
import { LIMITS, TOPICS, TRAP } from "@/lib/contact";
import { CONTACT_EMAIL } from "@/lib/site";

const written = (form: HTMLFormElement) =>
  Boolean(String(new FormData(form).get("message") ?? "").trim());

export function ContactForm() {
  /*
   * The browser owns what is in the fields, and they are read when the button
   * is pressed. On a slow phone somebody can start writing before the scripts
   * arrive, and controlled fields would empty themselves when they do. The
   * button starts disabled so that until then it cannot submit anything
   * anywhere.
   */
  const form = useRef<HTMLFormElement>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const check = useCallback(() => {
    if (form.current) setReady(written(form.current));
  }, []);
  useEffect(check, [check]);

  async function send(from: HTMLFormElement) {
    const fields = Object.fromEntries(new FormData(from));
    // The fields are read-only meanwhile: anything typed now would be cleared
    // without being sent.
    setState("sending");
    try {
      const reply = await fetch("/api/contact", {
        body: JSON.stringify(fields),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      if (!reply.ok) throw new Error(String(reply.status));
    } catch {
      // What was typed stays, to send again.
      setState("failed");
      return;
    }

    from.reset();
    setReady(false);
    setState("sent");

    /*
     * The topic and nothing else, one of six fixed strings. The name, address
     * and message go to support and to no analytics provider. Last, so nothing
     * that goes wrong in it can leave the form saying it is still sending.
     */
    track(EVENTS.contactSubmitted, { topic: String(fields.topic) });
  }

  return (
    <form
      className="grid gap-7"
      onInput={() => {
        check();
        // Another message has been started, and that one is not sent.
        if (state === "sent") setState("idle");
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (state !== "sending") void send(event.currentTarget);
      }}
      ref={form}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="grid gap-1.5 font-[550]">
          Your name
          <input
            autoComplete="name"
            className="field font-[450]"
            maxLength={LIMITS.name}
            name="name"
            readOnly={state === "sending"}
            type="text"
          />
        </label>

        <label className="grid gap-1.5 font-[550]">
          Email we should reply to
          <input
            autoComplete="email"
            className="field font-[450]"
            maxLength={LIMITS.email}
            name="email"
            pattern=".+@.+[.].+"
            readOnly={state === "sending"}
            required
            title="name@example.com"
            type="email"
          />
        </label>
      </div>

      <fieldset disabled={state === "sending"}>
        <legend className="font-[550]">What is it about</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {TOPICS.map((option) => (
            <label
              className="relative cursor-pointer rounded-full bg-panel px-4 py-2.5 leading-none shadow-[0_0_0_1px_var(--rule)] has-checked:bg-fore has-checked:text-page has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
              key={option}
            >
              <input
                className="absolute inset-0 cursor-pointer opacity-0"
                name="topic"
                defaultChecked={option === TOPICS[0]}
                type="radio"
                value={option}
              />
              {option}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="grid gap-1.5 font-[550]">
        Your message
        <textarea
          className="field min-h-[180px] resize-y font-[450]"
          maxLength={LIMITS.message}
          name="message"
          readOnly={state === "sending"}
          placeholder="Tell us what happened, and what you expected instead."
        />
      </label>

      {/* Nobody sees this, so only a program fills it in. */}
      <label aria-hidden="true" className="absolute left-[-9999px]">
        {TRAP.label}
        <input autoComplete="off" name={TRAP.name} tabIndex={-1} type="text" />
      </label>

      <div>
        <button className="btn" disabled={!ready || state === "sending"} type="submit">
          Send message
        </button>
        <p className="mt-4" role="status">
          {state === "sending" && "Sending"}
          {state === "sent" && "Sent. We will answer by email."}
          {state === "failed" && (
            <>
              It did not send. Try again in a minute, or write to{" "}
              <a className="link" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              .
            </>
          )}
        </p>
      </div>
    </form>
  );
}
