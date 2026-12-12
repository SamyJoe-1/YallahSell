import { ConfigService } from '@nestjs/config';
export interface MailMessage {
    to: string;
    subject: string;
    text: string;
    html?: string;
}
export declare class MailService {
    private readonly config;
    private readonly logger;
    private readonly settings;
    private readonly enabled;
    private transporter?;
    constructor(config: ConfigService);
    private tx;
    verifyConnection(): Promise<void>;
    send(msg: MailMessage): Promise<void>;
    sendOtp(to: string, code: string, purpose: string): Promise<void>;
    sendAccessLinkUsed(to: string, actorName: string, ip?: string): Promise<void>;
}
