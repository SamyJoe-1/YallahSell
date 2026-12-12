export interface BuiltEmail {
    subject: string;
    html: string;
    text: string;
}
export declare function otpEmail(code: string, purpose: string): BuiltEmail;
export declare function accessLinkEmail(actorName: string, ip?: string): BuiltEmail;
export declare const MAIL_TEMPLATES: Record<string, () => BuiltEmail>;
