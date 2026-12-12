import { Transporter } from 'nodemailer';
export interface SmtpSettings {
    host: string;
    port: number;
    user: string;
    password: string;
    from: string;
}
export declare function smtpFromEnv(): SmtpSettings;
export declare function resolveFrom(explicit: string | undefined, smtpUser: string): string;
export declare function buildTransport(s: SmtpSettings): Transporter;
