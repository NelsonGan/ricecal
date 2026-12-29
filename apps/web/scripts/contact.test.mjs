// What the contact form may send, and the email it becomes.

import assert from "node:assert/strict";
import { test } from "node:test";

import { isJson, readBody, readMessage, supportEmail, TOPICS } from "../src/lib/contact.ts";

const typed = {
  email: " mei+rice@example.test ",
  message: " 100% <b>wrong</b>\n叉烧饭 ",
  name: " Mei \r\nBcc: x ",
  topic: TOPICS[2],
};

test("a message becomes an email to support that answers the visitor", () => {
  assert.deepEqual(supportEmail(readMessage(typed), "support@example.test"), {
    from: { email: "support@example.test", name: "RiceCal contact form" },
    replyTo: "mei+rice@example.test",
    subject: "RiceCal: A calorie figure looks wrong",
    text: "100% <b>wrong</b>\n叉烧饭\n\nMei Bcc: x\nmei+rice@example.test",
    to: "support@example.test",
  });
});

test("the name is optional, and nothing else is", () => {
  assert.equal(readMessage({ ...typed, name: "" })?.name, "");
  for (const wrong of [
    null,
    "text",
    {},
    { ...typed, message: "  " },
    { ...typed, message: "a".repeat(3001) },
    { ...typed, name: "a".repeat(81) },
    { ...typed, topic: "Subject\r\nBcc: x" },
    { ...typed, email: "" },
    { ...typed, email: "a@b.test, c@d.test" },
    { ...typed, email: "a@b.test\r\nBcc: c@d.test" },
  ]) {
    assert.equal(readMessage(wrong), null, JSON.stringify(wrong)?.slice(0, 80));
  }
});

test("only JSON is read, and only so much of it", async () => {
  const post = (body, type) =>
    new Request("https://ricecal.app/api/contact", {
      // Streamed, so no header says how long it is.
      body: new Blob([body]).stream(),
      duplex: "half",
      headers: { "content-type": type },
      method: "POST",
    });
  assert.equal(isJson(post("{}", "application/json; charset=utf-8")), true);
  assert.equal(isJson(post("{}", "application/jsonp")), false);
  assert.equal(await readBody(post("叉烧饭", "application/json")), "叉烧饭");
  assert.equal(await readBody(post("a".repeat(48_000), "application/json")), null);
});
