/**
 * Partner API docs page — served by Next.js so it lives on the main domain
 * (yallahsell.com/partner/docs). The OpenAPI spec is fetched from the backend
 * at /partner/openapi.json (proxied by next.config.ts).
 *
 * No npm packages needed: Swagger UI is loaded from the jsDelivr CDN.
 * The page carries noindex so it stays off search engines — share the URL
 * directly with integration partners.
 */
export function GET() {
  const html = /* html */`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>YallahSell Partner API</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui.css">
  <style>
    body { margin: 0; background: #fafafa; }
    .swagger-ui .topbar { background: #1a1a2e; }
    .swagger-ui .topbar .topbar-wrapper .link { visibility: hidden; }
    .swagger-ui .topbar .topbar-wrapper::before {
      content: 'YallahSell Partner API';
      color: #fff;
      font-size: 1.1rem;
      font-weight: 600;
      font-family: sans-serif;
      visibility: visible;
    }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui-standalone-preset.js"></script>
  <script>
    SwaggerUIBundle({
      url: '/partner/openapi.json',
      dom_id: '#swagger-ui',
      presets: [
        SwaggerUIBundle.presets.apis,
        SwaggerUIStandalonePreset,
      ],
      layout: 'BaseLayout',
      persistAuthorization: true,
      docExpansion: 'list',
      filter: true,
      tryItOutEnabled: true,
      deepLinking: true,
    });
  </script>
</body>
</html>`;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
