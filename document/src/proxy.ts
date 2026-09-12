import { NextResponse, type NextRequest } from "next/server";

/**
 * Sends `/` to a language.
 *
 * Named `proxy`, not `middleware`: Next 16 renamed the convention, and the old
 * filename still works but logs a deprecation on every build.
 *
 * This is middleware rather than a static redirect in next.config because the
 * choice depends on the reader: `cs-locale` is the same cookie the dashboard
 * and the catalog write, so a merchant who set the platform to Arabic and then
 * opened the docs link lands on Arabic, not on English. A config redirect is
 * evaluated before any request state exists and could only ever guess.
 */
export function proxy(request: NextRequest) {
  const preferred = request.cookies.get("cs-locale")?.value === "ar" ? "ar" : "en";
  return NextResponse.redirect(new URL(`/${preferred}`, request.url));
}

export const config = {
  // Only the bare root. Everything else already carries its locale, and running
  // this on every asset request would tax every page load to serve one
  // redirect.
  matcher: "/",
};
