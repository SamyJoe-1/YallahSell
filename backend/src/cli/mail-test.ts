/* eslint-disable no-console */
/**
 * Mail delivery test — proves the SMTP credentials in `.env` actually work and
 * lets you eyeball every branded template in a real inbox.
 *
 *   npm run mail:test -- you@example.com                # send every template
 *   npm run mail:test -- you@example.com otp            # just the OTP email
 *   npm run mail:test -- you@example.com access-link
 *   npm run mail:test -- --list                         # show template names
 *   npm run mail:test -- you@example.com --dry          # verify + render, send nothing
 *
 * It reads SMTP_* from `.env` (via dotenv) and uses the SAME transport builder
 * and the SAME template functions as the running backend — a pass here means
 * production mail works.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildTransport,
  smtpFromEnv,
} from '../mail/mail.transport';
import { MAIL_TEMPLATES } from '../mail/mail.templates';

function redact(pw: string): string {
  if (!pw) return '(empty)';
  return pw.length <= 4 ? '****' : `${pw.slice(0, 2)}****${pw.slice(-2)}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const names = Object.keys(MAIL_TEMPLATES);

  if (args.includes('--list')) {
    console.log('Templates:', names.join(', '));
    return;
  }

  const dry = args.includes('--dry');
  const positionals = args.filter((a) => !a.startsWith('--'));
  const to = positionals[0];
  const pick = positionals[1];

  if (!to) {
    console.error(
      'Usage: npm run mail:test -- <recipient@example.com> [templateName|all] [--dry] [--list]',
    );
    process.exit(1);
  }

  const smtp = smtpFromEnv();
  if (!smtp.host) {
    console.error(
      'SMTP_HOST is empty — nothing is configured in .env. Add SMTP_HOST/PORT/USER/PASSWORD and retry.',
    );
    process.exit(1);
  }

  const secure = smtp.port === 465;
  console.log('SMTP configuration');
  console.log(`  host    : ${smtp.host}`);
  console.log(`  port    : ${smtp.port} (${secure ? 'implicit TLS' : 'STARTTLS'})`);
  console.log(`  user    : ${smtp.user || '(none)'}`);
  console.log(`  password: ${redact(smtp.password)}`);
  console.log(`  from    : ${smtp.from}`);
  console.log(`  to      : ${to}`);
  console.log('');

  const selected =
    !pick || pick === 'all'
      ? names
      : names.filter((n) => n === pick);
  if (selected.length === 0) {
    console.error(
      `Unknown template "${pick}". Known: ${names.join(', ')}`,
    );
    process.exit(1);
  }

  const transporter = buildTransport(smtp);

  process.stdout.write('Verifying SMTP connection... ');
  try {
    await transporter.verify();
    console.log('OK\n');
  } catch (e) {
    console.log('FAILED');
    console.error(`  ${e instanceof Error ? e.message : String(e)}`);
    console.error(
      '\nCommon causes: wrong port/secure combo, bad password, sender not authorised for this mailbox, or the host blocks outbound 25/465/587.',
    );
    process.exit(1);
  }

  for (const name of selected) {
    const mail = MAIL_TEMPLATES[name]();

    if (dry) {
      const file = join(tmpdir(), `yallahsell-mail-${name}.html`);
      writeFileSync(file, mail.html, 'utf8');
      console.log(`[dry] ${name}: rendered -> ${file}`);
      continue;
    }

    process.stdout.write(`Sending "${name}" -> ${to} ... `);
    try {
      const info = await transporter.sendMail({
        from: smtp.from,
        to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
      console.log(`OK  id=${info.messageId}`);
      if (info.rejected?.length) {
        console.log(`   rejected: ${info.rejected.join(', ')}`);
      }
    } catch (e) {
      console.log('FAILED');
      console.error(`  ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  }

  console.log(
    dry
      ? '\nDry run complete — open the HTML files above in a browser.'
      : `\nDone. Check the ${to} inbox (and spam folder on first send).`,
  );
  process.exit(0);
}

void main();
