import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { NotificationsBus } from './notifications.bus';
import { NotificationsService } from './notifications.service';

/**
 * The live notification stream — Server-Sent Events.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY SSE AND NOT WEBSOCKETS
 * ─────────────────────────────────────────────────────────────────────────────
 * The traffic here is one-directional: the server tells the browser something
 * happened. Nothing is ever sent the other way — marking a notification read is
 * an ordinary GraphQL mutation. A WebSocket buys a channel back that this
 * feature does not use, and costs a second protocol, its own auth handshake,
 * its own reconnect logic, and a proxy configuration that does not come for
 * free anywhere.
 *
 * SSE is plain HTTP. It reconnects by itself (that behaviour is in the browser,
 * not in our code), it rides the existing cookie auth and the existing guard,
 * and a proxy that can stream a file can stream this.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE SECOND REST EXCEPTION IN A GRAPHQL API
 * ─────────────────────────────────────────────────────────────────────────────
 * Same justification as AdminExportController: this is a response that never
 * ends. GraphQL subscriptions would mean adding a WebSocket transport to the
 * Apollo server for one feature — see above for why that trade is bad.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT MAKES THIS SAFE AT SCALE
 * ─────────────────────────────────────────────────────────────────────────────
 * A held connection per open dashboard tab is the cost, so every unbounded
 * thing is bounded: streams per user (NotificationsBus.MAX_STREAMS_PER_USER),
 * stream lifetime (MAX_STREAM_MS, which also re-resolves permissions), and one
 * shared heartbeat timer for the whole instance rather than one per socket.
 *
 * The audience set is resolved ONCE here, at connect. That is a deliberate
 * trade — it makes delivery a memory lookup instead of a Redis call per
 * connected user per event — and its staleness is capped by the stream
 * lifetime. It is not the security boundary: the feed query re-resolves
 * permissions on every read, so the worst case is a live toast for something
 * the user can no longer open, for at most half an hour.
 */
@Controller('notifications')
@UseGuards(HttpAuthGuard)
export class NotificationsController {
  constructor(
    private readonly bus: NotificationsBus,
    private readonly notifications: NotificationsService,
    private readonly authz: AuthzService,
  ) {}

  @Get('stream')
  async stream(@Req() req: AuthedRequest, @Res() res: Response): Promise<void> {
    const userId = req.user.id;

    const [perms, prefs] = await Promise.all([
      this.authz.getEffectivePermissions(userId),
      this.notifications.prefs(userId),
    ]);
    const audienceKeys = new Set(
      NotificationsBus.audienceKeyVocabulary().filter((k) => perms.has(k)),
    );

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // A stream that a proxy caches is a stream that never arrives.
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // nginx buffers proxied responses by default, which holds every event
      // until the buffer fills — i.e. forever, for a low-volume stream. This
      // header is the documented opt-out and its absence is the single most
      // common reason SSE "works locally and not in production".
      'X-Accel-Buffering': 'no',
    });
    // Flush the headers immediately so the browser's EventSource fires `open`
    // rather than sitting in `connecting` until the first event.
    res.write(': connected\n\n');

    const unsubscribe = this.bus.subscribe({
      id: randomUUID(),
      userId,
      audienceKeys,
      muted: new Set(prefs.muted),
      openedAt: Date.now(),
      send: (event, payload) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      },
      close: () => res.end(),
    });

    // Both directions matter: `close` is the tab going away, `error` is the
    // socket dying under us. Leaking a subscriber for either one is a slow
    // memory climb that only shows up after a week of uptime.
    req.on('close', unsubscribe);
    req.on('error', unsubscribe);
  }
}
