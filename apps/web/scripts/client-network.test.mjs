// Who the contact form's limit is charged to. The same cases as the catalogue
// Worker's copy, which this checkout may not have.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { clientNetwork } from "../src/lib/client-network.ts";

test("an IPv4 address is its own network", () => {
  assert.equal(clientNetwork("203.0.113.7"), "203.0.113.7");
  assert.equal(clientNetwork("::ffff:203.0.113.7"), "203.0.113.7");
});

test("every address in one IPv6 /64 is one network, however it is written", () => {
  for (const ip of [
    "2001:db8:0:1::1",
    "2001:db8:0:1:ffff:ffff:ffff:ffff",
    "2001:0DB8:0000:0001:0:0:0:2",
    "2001:db8::1:0:0:0:3",
  ]) {
    assert.equal(clientNetwork(ip), "2001:db8:0:1::/64", ip);
  }
  assert.notEqual(clientNetwork("2001:db8:0:1::1"), clientNetwork("2001:db8:0:2::1"));
});

test("what is not an address is kept as it is", () => {
  for (const ip of ["", "unknown", "a::b::c", "1:2:3", "zzzz::1"]) {
    assert.equal(clientNetwork(ip), ip);
  }
});

// web.yml checks out `apps/web` alone, so an import that climbs out of it only
// fails there.
test("nothing in src imports from outside the website", () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.(ts|tsx|css)$/.test(file)) continue;
    const depth = file.split("/").length - 1;
    for (const [, path] of readFileSync(src + file, "utf8").matchAll(
      /(?:from|import|import\()\s*["']((?:\.\.\/)+)/g,
    )) {
      assert.ok(path.length / 3 <= depth, `${file} imports from outside src`);
    }
  }
});
