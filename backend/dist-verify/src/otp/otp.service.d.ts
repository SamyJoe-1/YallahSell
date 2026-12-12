import { ConfigService } from '@nestjs/config';
import { OtpPurpose } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
export declare class OtpService {
    private readonly prisma;
    private readonly mail;
    private readonly config;
    constructor(prisma: PrismaService, mail: MailService, config: ConfigService);
    private hash;
    private generateCode;
    issue(target: string, purpose: OtpPurpose, userId?: bigint): Promise<void>;
    verify(target: string, purpose: OtpPurpose, code: string): Promise<bigint | null>;
}
