import { test } from "node:test";
import assert from "node:assert/strict";
import { profilePhoto, siteIcon } from "./site-icon.ts";

test("site icon: from a website's host, nothing for junk", () => {
  assert.equal(siteIcon("https://www.ghostty.org/docs"), "https://icons.duckduckgo.com/ip3/ghostty.org.ico");
  assert.equal(siteIcon("wezterm.org"), "https://icons.duckduckgo.com/ip3/wezterm.org.ico");
  assert.equal(siteIcon(null), null);
  assert.equal(siteIcon("javascript:alert(1)"), null);
  assert.equal(siteIcon("http://localhost:3000"), null);
  assert.equal(siteIcon("not a url"), null);
});

test("profile photo: Google or GitHub picture, https only", () => {
  assert.equal(profilePhoto({ avatar_url: "https://avatars.githubusercontent.com/u/1" }), "https://avatars.githubusercontent.com/u/1");
  assert.equal(profilePhoto({ picture: "https://lh3.googleusercontent.com/a/x" }), "https://lh3.googleusercontent.com/a/x");
  assert.equal(profilePhoto({ avatar_url: "http://insecure.example/a.png" }), null);
  assert.equal(profilePhoto({}), null);
  assert.equal(profilePhoto(undefined), null);
});
