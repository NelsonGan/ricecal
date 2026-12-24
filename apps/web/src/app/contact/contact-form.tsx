"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { EVENTS, trackLeaving } from "@/lib/analytics";
import { CONTACT_EMAIL } from "@/lib/site";

const TOPICS = [
  "Something is broken",
  "Trouble logging a meal",
  "A calorie figure looks wrong",
  "Billing or subscription",
  "Delete my account",
  "Something else",
] as const;

/** The email the form writes, for the reader's own mail app to send. */
function mailtoFor(form: FormData): string {
  const value = (field: string) => String(form.get(field) ?? "").trim();
  const topic = value("topic");
  const body = [
    `Name: ${value("name") || "not given"}`,
    `Reply to: ${value("email") || "not given"}`,
    `Topic: ${topic}`,
    "",
    value("message"),
  ].join("\n");

  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    `RiceCal: ${topic}`,
  )}&body=${encodeURIComponent(body)}`;
}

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
  const check = useCallback(() => {
    if (form.current) setReady(written(form.current));
  }, []);
  useEffect(check, [check]);

  return (
    <form
      className="grid gap-7"
      onInput={check}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);

        /*
         * The topic and nothing else — one of six fixed strings. The paragraph
         * under this button promises nothing typed here is submitted to a
         * server, and an analytics call is a server, so the name, address and
         * message stay in the `mailto:`.
         *
         * `trackLeaving` because a `mailto:` hands off without unloading the
         * page, so the batch flush on `pagehide` may never come.
         */
        trackLeaving(EVENTS.contactSubmitted, { topic: String(fields.get("topic")) });

        window.location.href = mailtoFor(fields);
      }}
      ref={form}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="grid gap-1.5 font-[550]">
          Your name
          <input
            autoComplete="name"
            className="field font-[450]"
            name="name"
            type="text"
          />
        </label>

        <label className="grid gap-1.5 font-[550]">
          Email we should reply to
          <input
            autoComplete="email"
            className="field font-[450]"
            name="email"
            type="email"
          />
        </label>
      </div>

      <fieldset>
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
          name="message"
          placeholder="Tell us what happened, and what you expected instead."
        />
      </label>

      <div>
        <button className="btn" disabled={!ready} type="submit">
          Open in your mail app
        </button>
        <p className="mt-4 max-w-[34em] text-[15px] text-soft">
          This fills in an email for you to send. Nothing is submitted to a
          server from this page, so nothing you type here is stored by us.
        </p>
      </div>
    </form>
  );
}
