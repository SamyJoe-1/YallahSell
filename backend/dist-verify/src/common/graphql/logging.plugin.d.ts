import type { ApolloServerPlugin } from '@apollo/server';
import type { Request } from 'express';
interface GqlContext {
    req?: Request & {
        user?: {
            id?: bigint;
        };
    };
}
export declare const loggingPlugin: ApolloServerPlugin<GqlContext>;
export {};
