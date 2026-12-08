/** Icon for a website (404 when the site has none, so the image can fall back). */
export function siteIcon(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
    return `https://icons.duckduckgo.com/ip3/${host}.ico`;
  } catch {
    return null;
  }
}

/** A signed-in user's photo from Google or GitHub, if any (https only). */
export function profilePhoto(meta: Record<string, unknown> | null | undefined): string | null {
  for (const key of ["avatar_url", "picture"]) {
    const v = meta?.[key];
    if (typeof v === "string" && v.startsWith("https://") && v.length <= 2048) return v;
  }
  return null;
}
