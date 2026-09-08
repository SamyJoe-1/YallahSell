/* eslint-disable no-console */
/** Renders every mail template to an HTML file for visual review. No SMTP. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAIL_TEMPLATES } from '../mail/mail.templates';

const dir = join(tmpdir(), 'yallahsell-mail');
mkdirSync(dir, { recursive: true });

for (const [name, build] of Object.entries(MAIL_TEMPLATES)) {
  const mail = build();
  const file = join(dir, `${name}.html`);
  writeFileSync(file, mail.html, 'utf8');
  console.log(`${name.padEnd(20)} ${mail.subject}\n${' '.repeat(21)}${file}`);
}
console.log(`\ndir: ${dir}`);
