"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DateTimeScalar = void 0;
const graphql_1 = require("@nestjs/graphql");
const graphql_2 = require("graphql");
const log_context_1 = require("../../logging/log-context");
const zoned_time_1 = require("../datetime/zoned-time");
function parseInput(value) {
    if (typeof value === 'string') {
        try {
            const tz = log_context_1.logContext.get()?.tz;
            if (tz) {
                const zoned = (0, zoned_time_1.naiveWallClockToInstant)(value, tz);
                if (zoned && !isNaN(zoned.getTime()))
                    return zoned;
            }
        }
        catch {
        }
    }
    return new Date(value);
}
let DateTimeScalar = class DateTimeScalar {
    description = 'A date-time string at UTC, compliant with ISO-8601.';
    parseValue(value) {
        return parseInput(value);
    }
    serialize(value) {
        if (value instanceof Date) {
            return isNaN(value.getTime()) ? null : value.toISOString();
        }
        if (typeof value === 'string' || typeof value === 'number') {
            const d = new Date(value);
            return isNaN(d.getTime()) ? null : d.toISOString();
        }
        return null;
    }
    parseLiteral(ast) {
        if (ast.kind === graphql_2.Kind.STRING)
            return parseInput(ast.value);
        if (ast.kind === graphql_2.Kind.INT || ast.kind === graphql_2.Kind.FLOAT) {
            return new Date(Number(ast.value));
        }
        return null;
    }
};
exports.DateTimeScalar = DateTimeScalar;
exports.DateTimeScalar = DateTimeScalar = __decorate([
    (0, graphql_1.Scalar)('DateTime', () => Date)
], DateTimeScalar);
//# sourceMappingURL=date-time.scalar.js.map