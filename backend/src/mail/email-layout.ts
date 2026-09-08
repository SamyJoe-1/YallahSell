/**
 * Branded HTML shell for every transactional email YallahSell sends.
 *
 * Constraints that shaped this file:
 *  - Email clients (Gmail, Outlook desktop, Apple Mail) strip <style> blocks,
 *    external CSS, flexbox and grid. Everything visual here is a table with
 *    INLINE styles — the only layout primitive that renders everywhere.
 *  - No remote images. Many clients block them by default, so a logo <img>
 *    would render as a broken box on first open. The wordmark is live text.
 *  - Every HTML mail ships with a plaintext alternative (deliverability +
 *    accessibility). `renderEmail` returns both from one call so a caller can
 *    never send HTML without its text twin.
 */

const BRAND = {
  name: 'YallahSell',
  cobalt: '#2563FF',
  cobaltDark: '#1d4fd6',
  amber: '#FFB642',
  ink: '#0f172a',
  body: '#334155',
  muted: '#64748b',
  hairline: '#e2e8f0',
  canvas: '#f7f9fb',
  card: '#ffffff',
};

export interface EmailBlock {
  /** Large heading at the top of the card. */
  heading: string;
  /** One or two sentences of lead-in copy under the heading. */
  intro: string;
  /**
   * Optional emphasis panel — used for the OTP code. Rendered big, spaced and
   * monospace so it can be read aloud or copied without ambiguity.
   */
  code?: string;
  /** Optional paragraphs after the intro / code. Plain strings, no HTML. */
  paragraphs?: string[];
  /** Small print under the divider (e.g. "didn't request this?"). */
  footnote?: string;
  /** Text direction. Arabic templates pass 'rtl'; default 'ltr'. */
  dir?: 'ltr' | 'rtl';
}

export interface RenderedEmail {
  html: string;
  text: string;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });

const year = new Date().getFullYear();

export function renderEmail(block: EmailBlock): RenderedEmail {
  const dir = block.dir ?? 'ltr';
  const align = dir === 'rtl' ? 'right' : 'left';
  const paras = block.paragraphs ?? [];

  const codePanel = block.code
    ? `
      <tr>
        <td style="padding:8px 0 4px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td align="center" style="background:${BRAND.canvas};border:1px solid ${BRAND.hairline};border-radius:12px;padding:20px 12px;">
                <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:${BRAND.ink};">${esc(
                  block.code,
                )}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    : '';

  const paraRows = paras
    .map(
      (p) => `
      <tr>
        <td style="padding:6px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:${BRAND.body};text-align:${align};">${esc(
          p,
        )}</td>
      </tr>`,
    )
    .join('');

  const footnoteRow = block.footnote
    ? `
      <tr>
        <td style="padding:20px 0 0;">
          <div style="border-top:1px solid ${BRAND.hairline};margin-bottom:16px;"></div>
          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:20px;color:${BRAND.muted};text-align:${align};">${esc(
            block.footnote,
          )}</div>
        </td>
      </tr>`
    : '';

  const html = `<!doctype html>
<html lang="en" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(block.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(
    block.intro,
  )}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.canvas};">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;">
        <!-- header -->
        <tr>
          <td style="padding:4px 4px 18px;text-align:${align};">
            <span style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:22px;font-weight:800;letter-spacing:-0.3px;color:${BRAND.cobalt};">Yallah<span style="color:${BRAND.ink};">Sell</span></span>
          </td>
        </tr>
        <!-- card -->
        <tr>
          <td style="background:${BRAND.card};border:1px solid ${BRAND.hairline};border-radius:16px;padding:0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr><td style="height:4px;background:${BRAND.amber};border-radius:16px 16px 0 0;font-size:0;line-height:0;">&nbsp;</td></tr>
              <tr>
                <td style="padding:32px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding:0 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:20px;font-weight:700;color:${BRAND.ink};text-align:${align};">${esc(
                        block.heading,
                      )}</td>
                    </tr>
                    <tr>
                      <td style="padding:0 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:${BRAND.body};text-align:${align};">${esc(
                        block.intro,
                      )}</td>
                    </tr>
                    ${codePanel}
                    ${paraRows}
                    ${footnoteRow}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <!-- footer -->
        <tr>
          <td style="padding:20px 4px 0;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:${BRAND.muted};">
            &copy; ${year} ${esc(BRAND.name)}. This is an automated message — please do not reply.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  const textLines = [
    BRAND.name.toUpperCase(),
    '',
    block.heading,
    '',
    block.intro,
  ];
  if (block.code) textLines.push('', `    ${block.code}`, '');
  for (const p of paras) textLines.push('', p);
  if (block.footnote) textLines.push('', '—', block.footnote);
  textLines.push(
    '',
    '—',
    `© ${year} ${BRAND.name}. Automated message — please do not reply.`,
  );

  return { html, text: textLines.join('\n') };
}
