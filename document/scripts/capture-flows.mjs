/**
 * Multi-step capture: one page, several screenshots, with an interaction
 * between each.
 *
 * Kept apart from capture.mjs because the two answer different questions.
 * capture.mjs asks "what does this URL look like" and can shoot its targets in
 * any order. A flow asks "what does this WIZARD look like at step three",
 * which only has an answer if steps one and two already happened on the same
 * page — so a flow is a sequence, it is stateful, and one broken click
 * invalidates every shot after it rather than just its own.
 *
 *   node scripts/capture-flows.mjs                  every flow
 *   node scripts/capture-flows.mjs product-wizard   one flow
 */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "shots");

const APP = process.env.DOCS_APP_URL ?? "http://localhost:3000";
const MERCHANT_EMAIL = process.env.DOCS_MERCHANT_EMAIL ?? "seller@clickshare.store";
const MERCHANT_PASSWORD = process.env.DOCS_MERCHANT_PASSWORD ?? "Seller@12345";

const VIEWPORT = { width: 1440, height: 900 };
const SCALE = 1.5;

/**
 * What actually gets photographed.
 *
 * The dashboard's own sidebar and top bar are IDENTICAL on all thirty-odd
 * screens. Including them spends a quarter of every image's width on furniture
 * the reader has already seen, and the part that carries the information — the
 * table, the form, the card — ends up too small to read once the doc page sets
 * the image beside its explanation. So every capture is clipped to `main`, the
 * dashboard's content region.
 *
 * The two pages that document the shell itself (the tour, Get Started) ask for
 * the whole window with `whole: true`, because there the furniture IS the
 * subject.
 */
const CONTENT_CLIP = "main";

const PREP_CSS = `
  nextjs-portal, #__next-build-watcher, [data-nextjs-toast],
  #react-scan-root, [id^="react-scan"], .nextjs-toast { display: none !important; }
  *, *::before, *::after {
    animation-duration: 0s !important; animation-delay: 0s !important;
    transition-duration: 0s !important; transition-delay: 0s !important;
  }
  * { caret-color: transparent !important; }
`;

/* ── Flows ───────────────────────────────────────────────────────────────── */

/** Click the wizard's forward control and let the step swap in. */
async function next(page) {
  await page.getByRole("button", { name: /Next/i }).first().click();
  await page.waitForTimeout(500);
}

const FLOWS = {
  /**
   * The four steps a MERCHANT sees when adding a product.
   *
   * Captured with the fields EMPTY on purpose. A filled form is a screenshot of
   * somebody else's product — the reader's eye goes to the sample values and
   * not to the labels, and the labels are the thing being documented. The one
   * exception is the Markets step, where an empty state is a single "Add a SKU"
   * button and hides every field the page has to explain, so one row is opened
   * first.
   */
  "product-wizard": {
    url: `${APP}/products/create`,
    // The stepper is the proof the form itself has mounted, not just the shell.
    wait: 'button[aria-label*="Go to step"], text=Basic Info',
    steps: [
      { id: "products/wizard-1-basic" },
      { id: "products/wizard-2-media", before: next },
      {
        id: "products/wizard-3-markets",
        before: async (page) => {
          await next(page);
          const add = page.getByRole("button", { name: /Add a SKU|Add market/i }).first();
          if (await add.count()) {
            await add.click();
            await page.waitForTimeout(500);
          }
        },
      },
      { id: "products/wizard-4-review", before: next },
    ],
  },

  /**
   * The landing page builder. Same reasoning as the product wizard: the step
   * labels and the controls are the subject, so nothing is filled in.
   */
  "landing-wizard": {
    url: `${APP}/landing-pages/create`,
    wait: "text=/step|Step/",
    steps: [
      { id: "stores/landing-1" },
      { id: "stores/landing-2", before: next },
      { id: "stores/landing-3", before: next },
      { id: "stores/landing-4", before: next },
      { id: "stores/landing-5", before: next },
    ],
  },
};

/* ── Runner ──────────────────────────────────────────────────────────────── */

async function signIn(page) {
  await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
  await page.waitForSelector('input[type="password"]', { timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.locator('input[autocomplete="username"]').first().fill(MERCHANT_EMAIL);
  await page.locator('input[type="password"]').first().fill(MERCHANT_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 45_000 });
}

async function settle(page) {
  await page.addStyleTag({ content: PREP_CSS }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await page
    .waitForFunction(() => document.querySelector(".animate-pulse") === null, null, {
      timeout: 25_000,
      polling: 250,
    })
    .catch(() => {});
  await page.waitForTimeout(800);
}

async function runFlow(page, name, flow) {
  console.log(`\n${name}`);
  await page.goto(flow.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (flow.wait) await page.waitForSelector(flow.wait, { timeout: 30_000 }).catch(() => {});
  await settle(page);

  let ok = 0;
  for (const step of flow.steps) {
    try {
      if (step.before) {
        await step.before(page);
        await settle(page);
      }
      const file = join(OUT, `${step.id}.png`);
      await mkdir(dirname(file), { recursive: true });
      const region = page.locator(CONTENT_CLIP).first();
      await writeFile(
        file,
        (await region.count())
          ? await region.screenshot({ type: "png" })
          : await page.screenshot({ type: "png" }),
      );
      console.log(`  ✓ ${step.id}`);
      ok += 1;
    } catch (error) {
      // A failed step leaves the wizard on an unknown page, so everything after
      // it would be a screenshot of the wrong thing. Stop the flow, keep what
      // is already correct.
      console.log(`  ✗ ${step.id} — ${error.message.split("\n")[0]}`);
      console.log("    (flow aborted: later steps depend on this one)");
      break;
    }
  }
  return ok;
}

async function main() {
  const only = process.argv[2];
  const names = only ? [only] : Object.keys(FLOWS);
  for (const name of names) {
    if (!FLOWS[name]) {
      console.error(`Unknown flow "${name}". Known: ${Object.keys(FLOWS).join(", ")}`);
      process.exit(1);
    }
  }

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    locale: "en-US",
  });
  await context.addCookies([
    { name: "cs-theme", value: "light", domain: "localhost", path: "/" },
    { name: "cs-locale", value: "en", domain: "localhost", path: "/" },
  ]);

  const page = await context.newPage();
  process.stdout.write("signing in… ");
  await signIn(page);
  console.log("ok");

  let total = 0;
  for (const name of names) total += await runFlow(page, name, FLOWS[name]);

  await browser.close();
  console.log(`\n${total} captured.`);
}

main();
