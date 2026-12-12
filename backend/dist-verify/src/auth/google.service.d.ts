import { ConfigService } from '@nestjs/config';
export interface GoogleProfile {
    providerUserId: string;
    email: string;
    firstName: string;
    lastName: string;
    emailVerified: boolean;
}
export declare class GoogleService {
    private readonly config;
    private readonly logger;
    private client;
    constructor(config: ConfigService);
    verify(idToken: string): Promise<GoogleProfile>;
    private decodeUnverified;
}
