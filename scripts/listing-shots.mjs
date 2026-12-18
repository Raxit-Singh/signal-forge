// Makes the pictures for directory listings (directory/listing): two screens from src/app/prototypes/listing-shots and
// the best Docs screenshots, all as 1600 px PNGs with sample data.
// Needs the dev server on http://localhost:3000:  node scripts/listing-shots.mjs
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = process.env.SHOTS_URL ?? "http://localhost:3000";
const OUT = "directory/listing";
const save = (input, file) => sharp(input).resize(1600).png({ palette: true, quality: 90 }).toFile(`${OUT}/${file}.png`);

const browser = await chromium.launch();
const ctx = await browser.newContext({ deviceScaleFactor: 2, colorScheme: "dark", viewport: { width: 1440, height: 950 } });
await ctx.addCookies([{ name: "hx_consent", value: "essential", url: BASE }]);
for (const [shot, file] of [["issues", "1-issues"], ["competitors", "4-competitors"]]) {
  const page = await ctx.newPage();
  const res = await page.goto(`${BASE}/prototypes/listing-shots/${shot}`, { waitUntil: "networkidle" });
  if (!res?.ok()) throw new Error(`${shot}: HTTP ${res?.status()}`);
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "nextjs-portal, [data-nextjs-toast] { display: none !important; }" });
  await page.waitForTimeout(2500); // the chart draws itself in
  await save(await page.screenshot({ clip: { x: 0, y: 0, width: 1440, height: 950 } }), file);
  await page.close();
}
await browser.close();
for (const [shot, file] of [["overview", "2-overview"], ["mentions", "3-mentions"], ["trends", "5-trends"]]) await save(`public/docs/app-${shot}.webp`, file);
