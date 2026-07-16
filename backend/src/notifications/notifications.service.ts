import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Notifications. Today it writes straight to MySQL. When Kafka is provisioned,
 * `emit` becomes a producer call and a consumer performs the DB write + realtime
 * push — callers stay unchanged.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async emit(params: {
    userId: bigint;
    type: string;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        body: params.body ?? null,
        data: params.data ? (params.data as object) : undefined,
      },
    });
    this.logger.debug(`notification[${params.type}] -> user ${params.userId}`);
  }

  async newDeviceLogin(userId: bigint, ip?: string, userAgent?: string) {
    await this.emit({
      userId,
      type: 'security.new_device',
      title: 'New sign-in to your account',
      body: `A new device just signed in${ip ? ` from ${ip}` : ''}. If this wasn't you, secure your account.`,
      data: { ip, userAgent },
    });
  }
}
