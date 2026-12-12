"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const config_1 = require("prisma/config");
function blogUrl() {
    if (process.env.BLOG_DATABASE_URL)
        return process.env.BLOG_DATABASE_URL;
    const u = new URL(process.env.DATABASE_URL ?? "mysql://root@127.0.0.1:3306/x");
    u.pathname = "/yallahsell_blog";
    return u.toString();
}
exports.default = (0, config_1.defineConfig)({
    schema: "prisma/blog/schema.prisma",
    datasource: {
        url: blogUrl(),
    },
});
//# sourceMappingURL=prisma.blog.config.js.map