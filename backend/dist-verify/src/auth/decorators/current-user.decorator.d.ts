export declare const CurrentUser: (...dataOrPipes: unknown[]) => ParameterDecorator;
export declare function requestMeta(req: {
    ip?: string;
    headers: Record<string, unknown>;
    socket?: {
        remoteAddress?: string;
    };
}): {
    ip?: string;
    userAgent?: string;
    country: string | null;
};
