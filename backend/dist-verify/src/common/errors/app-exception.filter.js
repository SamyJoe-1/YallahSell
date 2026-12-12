"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const app_exception_1 = require("./app.exception");
const error_codes_1 = require("./error-codes");
const EXPECTED_CODES = new Set([
    error_codes_1.ErrorCode.TOKEN_EXPIRED,
    error_codes_1.ErrorCode.UNAUTHENTICATED,
    error_codes_1.ErrorCode.FORBIDDEN,
    error_codes_1.ErrorCode.VALIDATION_ERROR,
    error_codes_1.ErrorCode.NOT_FOUND,
    error_codes_1.ErrorCode.CONFLICT,
    error_codes_1.ErrorCode.SESSION_INVALID,
    error_codes_1.ErrorCode.INVALID_CREDENTIALS,
    error_codes_1.ErrorCode.OTP_INVALID,
    error_codes_1.ErrorCode.OTP_EXPIRED,
    error_codes_1.ErrorCode.OTP_THROTTLED,
    error_codes_1.ErrorCode.EMAIL_NOT_VERIFIED,
    error_codes_1.ErrorCode.ACCOUNT_DISABLED,
    error_codes_1.ErrorCode.RATE_LIMITED,
]);
const STATUS_BY_CODE = {
    [error_codes_1.ErrorCode.VALIDATION_ERROR]: common_1.HttpStatus.UNPROCESSABLE_ENTITY,
    [error_codes_1.ErrorCode.UNAUTHENTICATED]: common_1.HttpStatus.UNAUTHORIZED,
    [error_codes_1.ErrorCode.TOKEN_EXPIRED]: common_1.HttpStatus.UNAUTHORIZED,
    [error_codes_1.ErrorCode.SESSION_INVALID]: common_1.HttpStatus.UNAUTHORIZED,
    [error_codes_1.ErrorCode.INVALID_CREDENTIALS]: common_1.HttpStatus.UNAUTHORIZED,
    [error_codes_1.ErrorCode.FORBIDDEN]: common_1.HttpStatus.FORBIDDEN,
    [error_codes_1.ErrorCode.ACCOUNT_DISABLED]: common_1.HttpStatus.FORBIDDEN,
    [error_codes_1.ErrorCode.EMAIL_NOT_VERIFIED]: common_1.HttpStatus.FORBIDDEN,
    [error_codes_1.ErrorCode.NOT_FOUND]: common_1.HttpStatus.NOT_FOUND,
    [error_codes_1.ErrorCode.CONFLICT]: common_1.HttpStatus.CONFLICT,
    [error_codes_1.ErrorCode.OTP_INVALID]: common_1.HttpStatus.BAD_REQUEST,
    [error_codes_1.ErrorCode.OTP_EXPIRED]: common_1.HttpStatus.BAD_REQUEST,
    [error_codes_1.ErrorCode.OTP_THROTTLED]: common_1.HttpStatus.TOO_MANY_REQUESTS,
    [error_codes_1.ErrorCode.RATE_LIMITED]: common_1.HttpStatus.TOO_MANY_REQUESTS,
    [error_codes_1.ErrorCode.INTERNAL]: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
};
let AppExceptionFilter = class AppExceptionFilter {
    logger = new common_1.Logger('AppException');
    catch(exception, host) {
        if (host.getType() === 'graphql') {
            if (exception instanceof app_exception_1.AppException &&
                !EXPECTED_CODES.has(exception.code)) {
                this.logger.warn(`${exception.code}: ${exception.message}`);
            }
            throw exception;
        }
        if (host.getType() !== 'http')
            throw exception;
        const res = host.switchToHttp().getResponse();
        const traceId = (0, node_crypto_1.randomUUID)();
        const envelope = this.toEnvelope(exception, traceId);
        const status = this.statusFor(exception);
        if (res.headersSent) {
            res.end();
            return;
        }
        res.status(status).json(envelope);
    }
    statusFor(exception) {
        if (exception instanceof app_exception_1.AppException) {
            return STATUS_BY_CODE[exception.code] ?? common_1.HttpStatus.INTERNAL_SERVER_ERROR;
        }
        if (exception instanceof common_1.HttpException)
            return exception.getStatus();
        return common_1.HttpStatus.INTERNAL_SERVER_ERROR;
    }
    toEnvelope(exception, traceId) {
        if (exception instanceof app_exception_1.AppException) {
            if (!EXPECTED_CODES.has(exception.code)) {
                this.logger.warn(`${exception.code}: ${exception.message}`);
            }
            return { code: exception.code, message: exception.message, traceId };
        }
        if (exception instanceof common_1.HttpException) {
            const body = exception.getResponse();
            const message = typeof body === 'string'
                ? body
                : (body.message ??
                    exception.message);
            return {
                code: this.codeForStatus(exception.getStatus()),
                message: Array.isArray(message) ? message.join(', ') : message,
                traceId,
            };
        }
        this.logger.error(`[${traceId}] Unhandled REST error: ${exception instanceof Error ? exception.stack : String(exception)}`);
        return {
            code: error_codes_1.ErrorCode.INTERNAL,
            message: 'Something went wrong. Please try again.',
            traceId,
        };
    }
    codeForStatus(status) {
        switch (status) {
            case common_1.HttpStatus.BAD_REQUEST:
            case common_1.HttpStatus.UNPROCESSABLE_ENTITY:
                return error_codes_1.ErrorCode.VALIDATION_ERROR;
            case common_1.HttpStatus.UNAUTHORIZED:
                return error_codes_1.ErrorCode.UNAUTHENTICATED;
            case common_1.HttpStatus.FORBIDDEN:
                return error_codes_1.ErrorCode.FORBIDDEN;
            case common_1.HttpStatus.NOT_FOUND:
                return error_codes_1.ErrorCode.NOT_FOUND;
            case common_1.HttpStatus.CONFLICT:
                return error_codes_1.ErrorCode.CONFLICT;
            case common_1.HttpStatus.TOO_MANY_REQUESTS:
                return error_codes_1.ErrorCode.RATE_LIMITED;
            default:
                return error_codes_1.ErrorCode.INTERNAL;
        }
    }
};
exports.AppExceptionFilter = AppExceptionFilter;
exports.AppExceptionFilter = AppExceptionFilter = __decorate([
    (0, common_1.Catch)()
], AppExceptionFilter);
//# sourceMappingURL=app-exception.filter.js.map