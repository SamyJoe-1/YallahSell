"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const mail_templates_1 = require("../mail/mail.templates");
const dir = (0, node_path_1.join)((0, node_os_1.tmpdir)(), 'yallahsell-mail');
(0, node_fs_1.mkdirSync)(dir, { recursive: true });
for (const [name, build] of Object.entries(mail_templates_1.MAIL_TEMPLATES)) {
    const mail = build();
    const file = (0, node_path_1.join)(dir, `${name}.html`);
    (0, node_fs_1.writeFileSync)(file, mail.html, 'utf8');
    console.log(`${name.padEnd(20)} ${mail.subject}\n${' '.repeat(21)}${file}`);
}
console.log(`\ndir: ${dir}`);
//# sourceMappingURL=mail-render.js.map