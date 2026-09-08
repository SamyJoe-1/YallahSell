/* eslint-disable no-console */
/**
 * SMTP credential diagnostic. Does NOT print secrets — only shape:
 * length, whitespace, stray quotes, and a 465-vs-587 auth probe.
 *
 *   npm run mail:diagnose
 */
import 'dotenv/config';
import nodemailer from 'nodemailer';

function shape(label: string, v: string | undefined): void {
  if (v === undefined) {
    console.log(`  ${label.padEnd(14)}: <unset>`);
    return;
  }
  const flags: string[] = [];
  if (v !== v.trim()) flags.push('HAS LEADING/TRAILING WHITESPACE');
  if (/^["'].*["']$/.test(v)) flags.push('WRAPPED IN QUOTES (quotes are part of the value!)');
  if (v.includes('#')) flags.push('contains #');
  if (v.includes(' ')) flags.push('contains space');
  if (/\\[nrt"]/.test(v)) flags.push('contains backslash-escape');
  console.log(
    `  ${label.padEnd(14)}: len=${v.length}` +
      (flags.length ? `  ⚠ ${flags.join(', ')}` : '  (looks clean)'),
  );
}

async function probe(port: number, secure: boolean): Promise<void> {
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
  });
  process.stdout.write(
    `  port ${port} secure=${secure} ... `,
  );
  try {
    await t.verify();
    console.log('AUTH OK ✅');
  } catch (e) {
    console.log(`FAIL — ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function main(): Promise<void> {
  console.log('Loaded values (shapes only, no secrets):');
  shape('SMTP_HOST', process.env.SMTP_HOST);
  shape('SMTP_PORT', process.env.SMTP_PORT);
  shape('SMTP_USER', process.env.SMTP_USER);
  shape('SMTP_PASSWORD', process.env.SMTP_PASSWORD);
  shape('SMTP_FROM', process.env.SMTP_FROM);
  console.log('');
  console.log('Auth probe (same user + password, both Hostinger ports):');
  await probe(587, false);
  await probe(465, true);
  console.log(
    '\nIf BOTH fail with 535, the user/password pair is wrong at Hostinger — ' +
      'reset the mailbox password in hPanel → Emails → Email Accounts, then put ' +
      'that exact value in .env (no surrounding quotes unless the password ' +
      'itself contains them).',
  );
}

void main();
