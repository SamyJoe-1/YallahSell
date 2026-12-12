export interface AppConfig {
    port: number;
    nodeEnv: string;
    frontendOrigins: string[];
    publicApiUrl: string;
    databaseUrl: string;
    jwt: {
        accessSecret: string;
        refreshSecret: string;
        accessTtl: string;
        refreshTtl: string;
    };
    otp: {
        ttlSeconds: number;
        length: number;
    };
    registrationMode: 1 | 2;
    redisUrl: string;
    kafkaBrokers: string;
    smtp: {
        host: string;
        port: number;
        user: string;
        password: string;
        from: string;
    };
    google: {
        clientId: string;
        clientSecret: string;
        callbackUrl: string;
        sheetsCallbackUrl: string;
        serviceAccountEmail: string;
        serviceAccountKey: string;
    };
    nextRevalidate: {
        url: string;
        secret: string;
    };
    legacyLink: {
        enabled: boolean;
        secret: string;
        laravelUrl: string;
        ttlSeconds: number;
    };
}
declare const _default: () => AppConfig;
export default _default;
