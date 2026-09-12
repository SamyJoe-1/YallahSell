/**
 * Screenshot capture for the documentation site.
 *
 * WHY THIS IS A SCRIPT AND NOT A FOLDER OF PNGs SOMEONE PASTED IN:
 * eighty screenshots of a product that ships every week are eighty things that
 * go stale. Captured by hand they are never all re-taken, so the site slowly
 * fills with screens that no longer exist and readers stop trusting it. Here
 * the whole set is one command, and a screen that changed is re-shot by
 * re-running it.
 *
 *   node scripts/capture.mjs                  every target
 *   node scripts/capture.mjs products         only targets whose id starts so
 *
 * Requires the platform running locally (dashboard :3000, storefront :3001,
 * API :4000) and the seeded merchant from backend/prisma/seed.mjs.
 *
 * Uses the Chrome already installed on the machine (`channel: "chrome"`), so
 * nothing downloads a second browser.
 */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "shots");

const APP = process.env.DOCS_APP_URL ?? "http://localhost:3000";
const SHOP = process.env.DOCS_SHOP_URL ?? "http://localhost:3001";

const MERCHANT_EMAIL = process.env.DOCS_MERCHANT_EMAIL ?? "seller@clickshare.store";
const MERCHANT_PASSWORD = process.env.DOCS_MERCHANT_PASSWORD ?? "Seller@12345";

/**
 * 1440x900 at 1.5x. The width is the narrowest common laptop that still shows
 * the dashboard's full table, so the screenshots show what most merchants
 * actually see; the scale keeps 11px column labels readable after the doc page
 * scales the image down into a half-width column.
 */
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

/**
 * Injected before every capture.
 *
 * The dev overlays (Next's indicator, any React profiler) are the developer's
 * furniture, not the product's — a merchant never sees them, so a screenshot
 * that includes them is a screenshot of the wrong thing. Animations are frozen
 * for the same reason a long exposure is wrong here: a chart caught halfway
 * through its entrance reads as a broken chart.
 */
const PREP_CSS = `
  nextjs-portal, #__next-build-watcher, [data-nextjs-toast],
  #react-scan-root, [id^="react-scan"], .nextjs-toast { display: none !important; }
  *, *::before, *::after {
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    transition-duration: 0s !important;
    transition-delay: 0s !important;
  }
  /* The caret blinking in a focused field is the one pixel that differs
     between two otherwise identical runs, which would make every capture a
     changed file in git. */
  * { caret-color: transparent !important; }
`;

/* ── Targets ──────────────────────────────────────────────────────────────
 * id      file written to public/shots/<id>.png
 * url     absolute, or a path on the dashboard
 * wait    optional selector that must appear before the shot
 * clip    optional selector — captures just that element (default: `main`)
 * whole   capture the entire window, furniture included
 * full    capture the entire scrollable page instead of the viewport
 * act     optional async (page) => {} run before the shot: open a dialog,
 *         advance a wizard step, expand a panel
 */
const TARGETS = [
  /* ── Auth ── */
  { id: "start/login", whole: true, url: `${APP}/login`, wait: 'input[type="password"]', auth: false },
  { id: "start/register", whole: true, url: `${APP}/register`, auth: false },
  { id: "start/forgot-password", whole: true, url: `${APP}/forgot-password`, auth: false },

  /* ── Shell & home ── */
  { id: "start/get-started", url: `${APP}/dashboard/get-started`, whole: true },
  { id: "start/dropshipping", url: `${APP}/dashboard/drop-shipping`, whole: true },
  { id: "start/yallahship", url: `${APP}/dashboard/yallaship`, whole: true },
  { id: "start/yallahcare", url: `${APP}/dashboard/yallacare`, whole: true },

  /* ── Products (dashboard) ── */
  { id: "products/list", url: `${APP}/products?date=all` },
  { id: "products/create", url: `${APP}/products/create` },

  /* ── Orders ── */
  /*
    `date=all` on every list that has a date control.

    The Orders table defaults to THIS MONTH (`ORDERS_DATE_PRESET`), which is the
    right default for a working merchant and the wrong one for a screenshot: a
    capture taken in a quiet month documents the empty state. `date` is the URL
    key the shared table state reads (see useTableState), so widening the window
    needs no change to any data.
  */
  { id: "orders/list", url: `${APP}/orders?date=all` },
  { id: "orders/pending", url: `${APP}/orders?view=pending&date=all` },
  { id: "orders/shipping", url: `${APP}/orders?view=shipping&date=all` },
  { id: "orders/delivered", url: `${APP}/orders?view=delivered&date=all` },
  { id: "orders/returned", url: `${APP}/orders?view=returned&date=all` },
  { id: "orders/create", url: `${APP}/orders/create` },
  { id: "orders/import", url: `${APP}/orders/import` },

  /* ── Reports ── */
  { id: "reports/overview", url: `${APP}/reports?date=all` },
  { id: "reports/stock-management", url: `${APP}/stock-management?date=all` },

  /* ── Stores ── */
  { id: "stores/integrations", url: `${APP}/integrations` },
  { id: "stores/integration-create", url: `${APP}/integrations/create` },
  {
    // Step 2 — Products. Pick the first platform card so Next unlocks, then
    // advance; deliberately does NOT pick a country, so the shot shows the
    // picker's own "pick a country first" prompt rather than depending on
    // whatever the seed happens to stock.
    id: "stores/wizard-2-products",
    url: `${APP}/integrations/create`,
    act: async (page) => {
      await page.locator("button", { hasText: "Shopify" }).first().click();
      await page.locator("button", { hasText: "Next" }).click();
    },
  },
  {
    // Step 3 — Setup, Google Sheet branch. A country IS required to reach
    // step 3 at all, so this one picks whatever the combobox's first option
    // is — content-agnostic on purpose, this shot is about the FIELDS, not
    // which country got chosen.
    id: "stores/wizard-3-sheet",
    url: `${APP}/integrations/create`,
    act: async (page) => {
      await page.locator("button", { hasText: "Google Sheet" }).first().click();
      await page.locator("button", { hasText: "Next" }).click();
      await page.locator('label[data-field="countryId"]').click();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      await page.locator("button", { hasText: "Next" }).click();
      await page.waitForTimeout(600);
    },
  },
  {
    // Step 3 — Setup, webhook branch (Shopify/EasyOrder/Custom share one
    // layout). Custom, because "a generic webhook" is the one a merchant is
    // most likely to actually read this page to understand.
    id: "stores/wizard-3-webhook",
    url: `${APP}/integrations/create`,
    act: async (page) => {
      await page.locator("button", { hasText: "Custom platform" }).first().click();
      await page.locator("button", { hasText: "Next" }).click();
      await page.locator('label[data-field="countryId"]').click();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      await page.locator("button", { hasText: "Next" }).click();
      await page.waitForTimeout(600);
    },
  },
  { id: "stores/landing-pages", url: `${APP}/landing-pages` },
  { id: "stores/landing-create", url: `${APP}/landing-pages/create` },
  {
    // Step 2 — Product. A market chip must be picked to unlock Continue;
    // deliberately does not pick a product card, so the shot is the search
    // grid itself rather than one seed product that may not exist tomorrow.
    id: "stores/lp-wizard-2-product",
    url: `${APP}/landing-pages/create`,
    act: async (page) => {
      await page.locator('[role="radio"]', { hasText: "Marketplace" }).first().click();
      await page.locator("button", { hasText: "Continue" }).click();
    },
  },
  {
    // Step 3 — Template. Needs a real product selected to advance, so this
    // one DOES click the first result card — whatever the seed's catalogue
    // happens to have.
    id: "stores/lp-wizard-3-template",
    url: `${APP}/landing-pages/create`,
    act: async (page) => {
      await page.locator('[role="radio"]', { hasText: "Marketplace" }).first().click();
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(600);
      await page.locator("button:has(img)").first().click();
      await page.locator("button", { hasText: "Continue" }).click();
    },
  },
  {
    // Step 4 — Your offer. Picks the first template card to advance.
    id: "stores/lp-wizard-4-offer",
    url: `${APP}/landing-pages/create`,
    act: async (page) => {
      await page.locator('[role="radio"]', { hasText: "Marketplace" }).first().click();
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(700);
      await page.locator("button:has(img)").first().click();
      await page.waitForTimeout(300);
      await page.locator("button", { hasText: "Continue" }).click();
      // Template → Details runs an async fetch (`goToDetails`) before the
      // step actually advances — a fixed click-click-click sequence raced it.
      await page.waitForTimeout(700);
      await page.locator("button[aria-pressed]").first().click();
      await page.waitForTimeout(300);
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(900);
    },
  },
  {
    // Step 5 — Tracking & launch. Fills the required step-4 fields (title,
    // slug follows automatically, brand name) so Continue unlocks.
    id: "stores/lp-wizard-5-launch",
    url: `${APP}/landing-pages/create`,
    act: async (page) => {
      await page.locator('[role="radio"]', { hasText: "Marketplace" }).first().click();
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(700);
      await page.locator("button:has(img)").first().click();
      await page.waitForTimeout(300);
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(700);
      await page.locator("button[aria-pressed]").first().click();
      await page.waitForTimeout(300);
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(700);
      await page.locator('label[data-field="title"] input').fill("Sample offer");
      await page.locator('label[data-field="merchantName"] input').fill("My store");
      await page.waitForTimeout(300);
      await page.locator("button", { hasText: "Continue" }).click();
      await page.waitForTimeout(900);
    },
  },

  /* ── Money ── */
  { id: "money/wallet", url: `${APP}/wallet` },
  { id: "money/invoices", url: `${APP}/my-invoices?date=all` },
  { id: "money/bank-accounts", url: `${APP}/my-bank-accounts` },

  /* ── Account ── */
  { id: "account/profile", url: `${APP}/account` },

  /* ── Marketplace (the storefront) ── */
  { id: "marketplace/home", url: `${SHOP}/`, auth: false, whole: true },
  { id: "marketplace/all-products", url: `${SHOP}/all-products`, auth: false, whole: true },
];

/* ── Runner ──────────────────────────────────────────────────────────────── */

async function signIn(page) {
  await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
  await page.waitForSelector('input[type="password"]', { timeout: 30_000 });
  // The markup is server-rendered, so the fields exist before React has
  // attached to them. Clicking Sign in during that window fills the inputs and
  // submits nothing — the first attempt at this script failed here, silently,
  // twenty-eight times in a row.
  await page.waitForTimeout(1500);
  // Matched on autocomplete, not on type: the field accepts an email OR a
  // phone number, so it is a plain text input and `input[type=email]` finds
  // nothing. `autocomplete="username"` is the one attribute it is required to
  // carry for a password manager to work, so it is the stable handle.
  await page
    .locator('input[autocomplete="username"], input[type="email"]')
    .first()
    .fill(MERCHANT_EMAIL);
  await page.locator('input[type="password"]').first().fill(MERCHANT_PASSWORD);
  // Anchored, because "Continue with Google" also matches a loose /sign in/i
  // once the button's accessible name includes its Arabic sibling label.
  await page.getByRole("button", { name: /^sign in$/i }).click();
  // The dashboard is the proof of a successful login; a failed one stays on
  // /login and would otherwise be captured twenty-eight times.
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 45_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
}

async function settle(page) {
  await page.addStyleTag({ content: PREP_CSS }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  /*
    Network silence is NOT the same as "the table has rows".
    Every list in the dashboard renders skeleton bars while its query is in
    flight, and the first run of this script captured the Products page as six
    grey placeholder rows — a screenshot of a loading state, published as
    documentation of a feature. `.animate-pulse` is the class every one of
    those placeholders carries, so its absence is the real ready signal.
  */
  await page
    .waitForFunction(() => document.querySelector(".animate-pulse") === null, null, {
      timeout: 25_000,
      polling: 250,
    })
    .catch(() => {});
  await page.waitForTimeout(900);
}

async function capture(page, target) {
  const file = join(OUT, `${target.id}.png`);
  await mkdir(dirname(file), { recursive: true });

  await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (target.wait) {
    await page.waitForSelector(target.wait, { timeout: 30_000 }).catch(() => {});
  }
  await settle(page);
  if (target.act) {
    await target.act(page);
    await settle(page);
  }

  // `whole` opts out of the crop for the pages that document the shell itself.
  const selector = target.whole ? null : (target.clip ?? CONTENT_CLIP);
  const region = selector ? page.locator(selector).first() : null;

  const shot =
    region && (await region.count())
      ? await region.screenshot({ type: "png" })
      : await page.screenshot({ type: "png", fullPage: Boolean(target.full) });

  await writeFile(file, shot);

  // The real rendered size goes back into index.json, and from there into the
  // content files: `next/image` needs both numbers to reserve the box, and a
  // guessed pair makes the page jump as each screenshot decodes.
  const box = region && (await region.count()) ? await region.boundingBox() : null;
  return {
    id: target.id,
    width: Math.round((box?.width ?? VIEWPORT.width) * SCALE),
    height: Math.round((box?.height ?? VIEWPORT.height) * SCALE),
  };
}

async function main() {
  const filter = process.argv[2];
  const targets = filter ? TARGETS.filter((t) => t.id.startsWith(filter)) : TARGETS;
  if (targets.length === 0) {
    console.error(`No target starts with "${filter}".`);
    process.exit(1);
  }

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    locale: "en-US",
  });

  // Light theme for every capture. The docs render in both themes, the
  // screenshots cannot, and light is the platform's default — a dark
  // screenshot on a light page reads as a hole punched in the article.
  await context.addCookies(
    ["localhost"].flatMap((domain) =>
      [
        { name: "cs-theme", value: "light" },
        { name: "cs-locale", value: "en" },
      ].map((c) => ({ ...c, domain, path: "/" })),
    ),
  );

  const page = await context.newPage();
  const results = [];
  let failed = 0;

  const needsAuth = targets.some((t) => t.auth !== false);
  if (needsAuth) {
    process.stdout.write("signing in… ");
    await signIn(page);
    console.log("ok");
  }

  for (const target of targets) {
    try {
      const meta = await capture(page, target);
      results.push(meta);
      console.log(`  ✓ ${target.id}`);
    } catch (error) {
      failed += 1;
      console.log(`  ✗ ${target.id} — ${error.message.split("\n")[0]}`);
    }
  }

  await writeFile(join(OUT, "index.json"), JSON.stringify(results, null, 2) + "\n");
  await browser.close();

  console.log(`\n${results.length} captured, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main();
