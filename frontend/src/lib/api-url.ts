/**
 * Where GraphQL requests go — resolved per execution context, never baked.
 *
 * THE PROBLEM THIS SOLVES
 * -----------------------
 * `NEXT_PUBLIC_*` variables are INLINED INTO THE CLIENT BUNDLE at `next build`.
 * They are not read at runtime. In a Docker deployment that means
 * `docker run -e NEXT_PUBLIC_GRAPHQL_URL=https://api.prod/...` changes nothing:
 * the string compiled into the JavaScript the browser downloads is whatever was
 * set on the build machine. The classic symptom is a production frontend
 * quietly calling `http://localhost:4000`.
 *
 * THE RESOLUTION
 * --------------
 *  - In the browser → a same-origin relative path. There is no host to
 *    configure, so there is nothing to bake, so ONE image is correct in every
 *    environment. The reverse proxy (Caddy in prod, Next `rewrites` in dev)
 *    forwards `/graphql` to the API. Bonus: same-origin means no CORS preflight
 *    on every request and auth cookies are first-party.
 *
 *  - On the server (Server Components, route handlers, metadata) → an absolute
 *    URL, because there is no origin to be relative to. It is read from
 *    `INTERNAL_GRAPHQL_URL`, which is deliberately NOT `NEXT_PUBLIC_`-prefixed:
 *    unprefixed variables are read from the real environment at runtime, so
 *    this one IS settable with `docker run -e`. It points straight at the API
 *    container, skipping the proxy hop entirely.
 *
 * Read on every call rather than captured in a module-level const: a const is
 * evaluated once at import time, which on the server is process start — before
 * anything can be certain the environment is populated.
 */
export function graphqlUrl(): string {
  if (typeof window !== "undefined") return "/graphql";
  return process.env.INTERNAL_GRAPHQL_URL ?? "http://localhost:4000/graphql";
}
