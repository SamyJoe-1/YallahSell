"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
function originOf(raw) {
    if (!raw)
        return undefined;
    try {
        return new URL(raw).origin;
    }
    catch {
        return undefined;
    }
}
function loadServiceAccount() {
    const blank = { email: '', key: '' };
    const file = process.env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim();
    const inline = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
    if (!file && !inline)
        return blank;
    try {
        let text;
        if (file) {
            text = (0, node_fs_1.readFileSync)(file, 'utf8');
        }
        else {
            const raw = inline;
            text = raw.startsWith('{')
                ? raw
                : Buffer.from(raw, 'base64').toString('utf8');
        }
        const parsed = JSON.parse(text);
        const email = (parsed.client_email ?? '').trim();
        const key = (parsed.private_key ?? '').replace(/\\n/g, '\n').trim();
        if (!email || !key)
            return blank;
        return { email, key };
    }
    catch (e) {
        console.warn(`[config] GOOGLE_SERVICE_ACCOUNT could not be loaded: ${e instanceof Error ? e.message : String(e)} — sheet write-back will fall back to merchant grants only.`);
        return blank;
    }
}
const DEV_ACCESS_SECRET = 'dev_access_secret_change_me';
const DEV_REFRESH_SECRET = 'dev_refresh_secret_change_me';
function resolveJwtSecret(envVar, devFallback, isProd) {
    const raw = process.env[envVar];
    if (isProd) {
        if (!raw || raw === devFallback) {
            throw new Error(`${envVar} must be set to a strong, unique value in production ` +
                `(the dev default is public). Generate one with: openssl rand -base64 48`);
        }
        return raw;
    }
    return raw ?? devFallback;
}
exports.default = () => {
    const port = parseInt(process.env.PORT ?? '4000', 10);
    const isProd = (process.env.NODE_ENV ?? 'development') === 'production';
    const publicApiUrl = (process.env.PUBLIC_API_URL ??
        originOf(process.env.GOOGLE_SHEETS_CALLBACK_URL) ??
        originOf(process.env.GOOGLE_CALLBACK_URL) ??
        `http://localhost:${port}`).replace(/\/+$/, '');
    return {
        port,
        nodeEnv: process.env.NODE_ENV ?? 'development',
        publicApiUrl,
        frontendOrigins: [
            ...(process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000').split(','),
            ...(process.env.PRODUCTS_ORIGIN ?? 'http://localhost:3001').split(','),
        ]
            .map((o) => o.trim())
            .filter(Boolean)
            .filter((o, i, all) => all.indexOf(o) === i),
        databaseUrl: process.env.DATABASE_URL ?? '',
        jwt: {
            accessSecret: resolveJwtSecret('JWT_ACCESS_SECRET', DEV_ACCESS_SECRET, isProd),
            refreshSecret: resolveJwtSecret('JWT_REFRESH_SECRET', DEV_REFRESH_SECRET, isProd),
            accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
            refreshTtl: process.env.JWT_REFRESH_TTL ?? '30d',
        },
        otp: {
            ttlSeconds: parseInt(process.env.OTP_TTL_SECONDS ?? '300', 10),
            length: parseInt(process.env.OTP_LENGTH ?? '6', 10),
        },
        registrationMode: process.env.REGISTRATION_MODE?.trim() === '2' ? 2 : 1,
        redisUrl: process.env.REDIS_URL ?? '',
        kafkaBrokers: process.env.KAFKA_BROKERS ?? '',
        smtp: {
            host: process.env.SMTP_HOST ?? '',
            port: parseInt(process.env.SMTP_PORT ?? '465', 10),
            user: process.env.SMTP_USER ?? '',
            password: process.env.SMTP_PASSWORD ?? '',
            from: process.env.SMTP_FROM ??
                (process.env.SMTP_USER
                    ? `YallahSell <${process.env.SMTP_USER}>`
                    : 'YallahSell <no-reply@yallahsell.com>'),
        },
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID ?? '',
            clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
            callbackUrl: process.env.GOOGLE_CALLBACK_URL ?? '',
            sheetsCallbackUrl: process.env.GOOGLE_SHEETS_CALLBACK_URL ??
                `http://localhost:${parseInt(process.env.PORT ?? '4000', 10)}/integrations/google/callback`,
            ...(() => {
                const sa = loadServiceAccount();
                return {
                    serviceAccountEmail: sa.email,
                    serviceAccountKey: sa.key,
                };
            })(),
        },
        nextRevalidate: {
            url: process.env.NEXT_REVALIDATE_URL ?? '',
            secret: process.env.NEXT_REVALIDATE_SECRET ?? '',
        },
        legacyLink: {
            enabled: process.env.LEGACY_V1_ENABLED === 'true',
            secret: process.env.LEGACY_LINK_SECRET ?? '',
            laravelUrl: process.env.LEGACY_LARAVEL_URL ?? 'http://127.0.0.1:8000',
            ttlSeconds: parseInt(process.env.LEGACY_LINK_TTL_SECONDS ?? '30', 10),
        },
    };
};
//# sourceMappingURL=configuration.js.map