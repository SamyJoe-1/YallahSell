import { Injectable, Logger } from '@nestjs/common';

/**
 * 090 — Cloudflare for SaaS ("Custom Hostnames"), the three calls we need.
 *
 * Why Cloudflare and not our own TLS: the seller's CNAME points at a Cloudflare
 * name, Cloudflare issues + renews the certificate for HIS domain at its edge,
 * and forwards to our fallback origin. The VPS IP is never in anybody's DNS.
 *
 * Configured by CLOUDFLARE_API_TOKEN (scope: Zone → SSL and Certificates →
 * Edit, on the store zone) + CLOUDFLARE_ZONE_ID. Unset ⇒ `enabled` is false and
 * the domain service falls back to a DNS-only check (dev, or a self-terminated
 * TLS deployment).
 *
 * Resilience (§6): 10s timeout per call, no retries here — every caller is
 * either a seller's button (he can press it again) or the re-check cron (it
 * comes back in minutes). Errors are thrown as `CloudflareError` with a
 * message safe to log; the service turns them into a friendly sentence.
 */
export interface CfHostname {
  id: string;
  hostname: string;
  /** `pending` | `active` | `moved` | `deleted` | `blocked` … */
  status: string;
  ssl?: { status?: string; validation_errors?: Array<{ message?: string }> };
  verification_errors?: string[];
}

export class CloudflareError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly cfCodes: number[] = [],
  ) {
    super(message);
  }
}

@Injectable()
export class StoreDomainCloudflare {
  private readonly logger = new Logger(StoreDomainCloudflare.name);
  private readonly token = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
  private readonly zone = (process.env.CLOUDFLARE_ZONE_ID ?? '').trim();
  private static readonly TIMEOUT_MS = 10_000;

  get enabled(): boolean {
    return Boolean(this.token && this.zone);
  }

  async create(hostname: string): Promise<CfHostname> {
    return this.call<CfHostname>('POST', '', {
      hostname,
      ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
    });
  }

  async get(id: string): Promise<CfHostname | null> {
    try {
      return await this.call<CfHostname>('GET', `/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof CloudflareError && e.httpStatus === 404) return null;
      throw e;
    }
  }

  /** Find an existing custom hostname (e.g. created before a crash). */
  async find(hostname: string): Promise<CfHostname | null> {
    const list = await this.call<CfHostname[]>('GET', `?hostname=${encodeURIComponent(hostname)}`);
    return list.find((h) => h.hostname === hostname) ?? null;
  }

  async remove(id: string): Promise<void> {
    try {
      await this.call('DELETE', `/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof CloudflareError && e.httpStatus === 404) return;
      throw e;
    }
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `https://api.cloudflare.com/client/v4/zones/${this.zone}/custom_hostnames${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(StoreDomainCloudflare.TIMEOUT_MS),
      });
    } catch (e) {
      this.logger.warn(`cloudflare ${method} custom_hostnames failed: ${(e as Error).message}`);
      throw new CloudflareError(`Cloudflare unreachable: ${(e as Error).message}`);
    }
    const json = (await res.json().catch(() => null)) as {
      success?: boolean;
      result?: T;
      errors?: Array<{ code: number; message: string }>;
    } | null;
    if (!res.ok || !json?.success) {
      const errs = json?.errors ?? [];
      const msg = errs.map((x) => `${x.code} ${x.message}`).join('; ') || `HTTP ${res.status}`;
      this.logger.warn(`cloudflare ${method} custom_hostnames → ${msg}`);
      throw new CloudflareError(msg, res.status, errs.map((x) => x.code));
    }
    return json.result as T;
  }
}
