import { CustomScalar } from '@nestjs/graphql';
import { ValueNode } from 'graphql';
export declare class DateTimeScalar implements CustomScalar<string, Date | null> {
    description: string;
    parseValue(value: unknown): Date;
    serialize(value: unknown): string | null;
    parseLiteral(ast: ValueNode): Date | null;
}
