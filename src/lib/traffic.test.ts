import assert from "node:assert/strict";
import { test } from "node:test";
import { countedPath, isBot, parseHit, sourceOf } from "./traffic.ts";

const from = (referrer: string, search = "") => sourceOf({ referrer, search, host: "www.heardex.com" });

test("source: the link's tag wins, then the referring site, then direct", () => {
  assert.equal(from("https://l.instagram.com/", "?ref=Reel 2"), "reel-2");
  assert.equal(from("", "?utm_source=newsletter"), "newsletter");
  assert.equal(from("https://l.instagram.com/?u=x"), "instagram");
  assert.equal(from("https://t.co/abc"), "x");
  assert.equal(from("https://www.google.co.in/"), "google");
  assert.equal(from("https://news.ycombinator.com/item?id=1"), "hackernews");
  assert.equal(from("https://www.someblog.dev/post"), "someblog.dev");
  assert.equal(from(""), "direct");
  assert.equal(from("not a url"), "direct");
});

test("source: a load from our own pages isn't a new visit; lookalike hosts are other sites", () => {
  assert.equal(from("https://www.heardex.com/pricing"), null);
  assert.equal(from("https://heardex.com/"), null);
  assert.equal(from("https://notreddit.com/"), "notreddit.com");
});

test("only public pages are counted", () => {
  assert.equal(countedPath("/"), "/");
  assert.equal(countedPath("/alternatives/octolens/"), "/alternatives/octolens");
  assert.equal(countedPath("/signup"), "/signup");
  for (const p of ["/overview", "/settings/billing", "/login", "/signup/check-email", "/auth/callback", "/nope", "/blog/<script>", "javascript:x"]) assert.equal(countedPath(p), null, p);
});

test("hits from the browser are checked again", () => {
  assert.deepEqual(parseHit({ event: "visit", path: "/", source: "Instagram" }), { event: "visit", path: "/", source: "instagram" });
  assert.equal(parseHit({ event: "other", path: "/", source: "x" }), null);
  assert.equal(parseHit({ event: "view", path: "/overview", source: "x" }), null);
  assert.equal(parseHit({ event: "view", path: "/", source: "" }), null);
  assert.equal(parseHit("x"), null);
  assert.equal(parseHit({ event: "view", path: "/", source: "a".repeat(500) })!.source.length, 60);
});

test("bots aren't counted", () => {
  assert.equal(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBot(null), true);
  assert.equal(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 400.0"), false);
});
