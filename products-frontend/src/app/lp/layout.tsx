import "./lp.css";

/**
 * Landing-page segment.
 *
 * Its only job is to pull in `lp.css`, which Next then code-splits to this
 * route: the storefront never downloads the landing recipes, and the landing
 * page never downloads the storefront's. That matters more here than anywhere
 * else in the app — this is the page a merchant pays per click to put in front
 * of someone on a phone on 3G.
 *
 * The storefront's navbar, ticker, footer and floating docks are suppressed on
 * this route by `ShellGate` in the root layout. A conversion page with a
 * "browse the catalogue" header in it is a page with two exits, and the whole
 * design here rests on there being exactly one.
 *
 * The cleaner mechanism would be a second ROOT layout via route groups, which
 * would also keep the shell's client components out of this route's JS
 * entirely. That means moving every existing route into a group — a
 * restructure, so it waits for a decision rather than being smuggled in here.
 */
export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
