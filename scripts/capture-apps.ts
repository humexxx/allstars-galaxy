/**
 * Takes the More apps covers: each app's public page, signed out, saved to
 * public/apps/<slug>.jpg. Run it when a landing changes: `pnpm apps:capture`,
 * or `pnpm apps:capture padel-galaxy` for one.
 */
import { chromium } from "@playwright/test";

const APPS: Record<string, string> = {
  "cv-galaxy": "https://cv-galaxy.vercel.app",
  "lending-galaxy": "https://lending-galaxy.web.app",
  "padel-galaxy": "https://padel-galaxy-1c7a2.web.app",
  "trim-success": "https://trim-success.web.app",
};
/** For entrance animations and fonts to settle after the page loads. */
const SETTLE_MS = 4000;

async function main(): Promise<void> {
  const only = process.argv.slice(2);
  const unknown = only.filter((slug) => !(slug in APPS));
  if (unknown.length > 0) throw new Error(`Unknown app: ${unknown.join(", ")}`);

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1120, height: 630 },
      deviceScaleFactor: 1.25,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await Promise.all(
      Object.entries(APPS)
        .filter(([slug]) => only.length === 0 || only.includes(slug))
        .map(async ([slug, url]) => {
          const page = await context.newPage();
          const response = await page.goto(url, { waitUntil: "load" });
          if (!response?.ok()) throw new Error(`${slug}: ${url} answered ${response?.status() ?? "nothing"}`);
          await page.waitForTimeout(SETTLE_MS);
          await page.screenshot({ path: `public/apps/${slug}.jpg`, type: "jpeg", quality: 85 });
          console.log(`public/apps/${slug}.jpg`);
        })
    );
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
