import { GraphQLError } from 'graphql';
import { ErrorCode } from './error-codes';
export declare class AppException extends Error {
    readonly code: ErrorCode;
    readonly details?: Record<string, unknown>;
    constructor(code: ErrorCode, message: string, details?: Record<string, unknown>);
    static validation(message: string, details?: Record<string, unknown>): AppException;
    static unauthenticated(message?: string): AppException;
    static forbidden(message?: string): AppException;
    static notFound(message?: string): AppException;
    static conflict(message: string, details?: Record<string, unknown>): AppException;
}
export declare function toGraphQLError(error: unknown): GraphQLError;
