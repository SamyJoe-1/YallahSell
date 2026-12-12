"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withDeadlockRetry = withDeadlockRetry;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../errors/app.exception");
const logger = new common_1.Logger('RetryTransaction');
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 25;
function isTransientLockError(e) {
    const code = e?.code;
    if (code === 'P2034')
        return true;
    if (code === 1213 || code === 1205)
        return true;
    if (code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT') {
        return true;
    }
    const message = e instanceof Error ? e.message : String(e ?? '');
    return (/deadlock found/i.test(message) ||
        /lock wait timeout exceeded/i.test(message) ||
        /write conflict|deadlock/i.test(message));
}
function backoffMs(attempt) {
    const ceiling = BASE_DELAY_MS * 2 ** (attempt - 1);
    return Math.floor(Math.random() * ceiling) + 1;
}
async function withDeadlockRetry(fn, label) {
    let lastError;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            return await fn();
        }
        catch (e) {
            if (e instanceof app_exception_1.AppException)
                throw e;
            if (!isTransientLockError(e))
                throw e;
            lastError = e;
            if (attempt === MAX_ATTEMPTS)
                break;
            const wait = backoffMs(attempt);
            logger.warn(`${label}: lock conflict on attempt ${attempt}/${MAX_ATTEMPTS} — ` +
                `retrying in ${wait}ms (${e.message})`);
            await new Promise((r) => setTimeout(r, wait));
        }
    }
    logger.error(`${label}: gave up after ${MAX_ATTEMPTS} lock conflicts — ` +
        `${lastError?.message}`);
    throw app_exception_1.AppException.conflict('The system was busy with another change to the same records. Please try again.');
}
//# sourceMappingURL=retry-transaction.js.map