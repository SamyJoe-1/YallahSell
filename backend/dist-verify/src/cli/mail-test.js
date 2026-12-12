"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const mail_transport_1 = require("../mail/mail.transport");
const mail_templates_1 = require("../mail/mail.templates");
function redact(pw) {
    if (!pw)
        return '(empty)';
    return pw.length <= 4 ? '****' : `${pw.slice(0, 2)}****${pw.slice(-2)}`;
}
async function main() {
    const args = process.argv.slice(2);
    const names = Object.keys(mail_templates_1.MAIL_TEMPLATES);
    if (args.includes('--list')) {
        console.log('Templates:', names.join(', '));
        return;
    }
    const dry = args.includes('--dry');
    const positionals = args.filter((a) => !a.startsWith('--'));
    const to = positionals[0];
    const pick = positionals[1];
    if (!to) {
        console.error('Usage: npm run mail:test -- <recipient@example.com> [templateName|all] [--dry] [--list]');
        process.exit(1);
    }
    const smtp = (0, mail_transport_1.smtpFromEnv)();
    if (!smtp.host) {
        console.error('SMTP_HOST is empty — nothing is configured in .env. Add SMTP_HOST/PORT/USER/PASSWORD and retry.');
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
    const selected = !pick || pick === 'all'
        ? names
        : names.filter((n) => n === pick);
    if (selected.length === 0) {
        console.error(`Unknown template "${pick}". Known: ${names.join(', ')}`);
        process.exit(1);
    }
    const transporter = (0, mail_transport_1.buildTransport)(smtp);
    process.stdout.write('Verifying SMTP connection... ');
    try {
        await transporter.verify();
        console.log('OK\n');
    }
    catch (e) {
        console.log('FAILED');
        console.error(`  ${e instanceof Error ? e.message : String(e)}`);
        console.error('\nCommon causes: wrong port/secure combo, bad password, sender not authorised for this mailbox, or the host blocks outbound 25/465/587.');
        process.exit(1);
    }
    for (const name of selected) {
        const mail = mail_templates_1.MAIL_TEMPLATES[name]();
        if (dry) {
            const file = (0, node_path_1.join)((0, node_os_1.tmpdir)(), `yallahsell-mail-${name}.html`);
            (0, node_fs_1.writeFileSync)(file, mail.html, 'utf8');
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
        }
        catch (e) {
            console.log('FAILED');
            console.error(`  ${e instanceof Error ? e.message : String(e)}`);
            process.exit(1);
        }
    }
    console.log(dry
        ? '\nDry run complete — open the HTML files above in a browser.'
        : `\nDone. Check the ${to} inbox (and spam folder on first send).`);
    process.exit(0);
}
void main();
//# sourceMappingURL=mail-test.js.map