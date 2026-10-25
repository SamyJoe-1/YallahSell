import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';

export interface ProvisionResult {
  ok: boolean;
  /** A sentence the seller can read; null when ok. */
  error: string | null;
}

/**
 * 090 — gets a seller's domain onto the HOST's nginx + a Let's Encrypt cert.
 *
 * The API runs in a container and cannot touch the host's nginx or certbot. So
 * it talks to the host through a bind-mounted folder (STORE_QUEUE_DIR):
 *
 *   write  tmp/<id>   "add <host>" | "remove <host>"
 *   rename → req/<id> (atomic: the host never sees a half-written request)
 *   a systemd .path unit on the host fires on req/ being non-empty, its worker
 *   runs provision-store-domain.sh and writes res/<id>:  `OK`  or  `ERROR: <sentence>`
 *   we poll res/<id> and hand the sentence to the seller.
 *
 * The container can only ASK; the host script validates the hostname, checks
 * that DNS really points at us, and is idempotent (cert exists ⇒ no-op), so a
 * repeated Check is cheap and doubles as a repair.
 *
 * STORE_QUEUE_DIR unset ⇒ `enabled` false ⇒ the domain flow is DNS-only.
 */
@Injectable()
export class StoreDomainProvisioner {
  private readonly logger = new Logger(StoreDomainProvisioner.name);
  private static readonly WAIT_MS = 150_000;
  private static readonly POLL_MS = 500;

  private get dir(): string {
    return (process.env.STORE_QUEUE_DIR ?? '').trim().replace(/\/+$/, '');
  }

  get enabled(): boolean {
    return this.dir !== '';
  }

  provision(host: string): Promise<ProvisionResult> {
    return this.ask('add', host);
  }

  /** Best effort: a leftover nginx block for a removed domain is harmless. */
  async deprovision(host: string): Promise<void> {
    if (!this.enabled) return;
    const r = await this.ask('remove', host);
    if (!r.ok) this.logger.warn(`deprovision ${host}: ${r.error}`);
  }

  private async ask(op: 'add' | 'remove', host: string): Promise<ProvisionResult> {
    const id = randomBytes(12).toString('hex');
    const tmp = `${this.dir}/tmp/${id}`;
    const req = `${this.dir}/req/${id}`;
    const res = `${this.dir}/res/${id}`;
    try {
      await writeFile(tmp, `${op} ${host}\n`, { mode: 0o644 });
      await rename(tmp, req);
    } catch (e) {
      this.logger.error(`provision queue not writable (${this.dir}): ${(e as Error).message}`);
      return { ok: false, error: 'Secure setup is not available right now. Please contact support.' };
    }

    const deadline = Date.now() + StoreDomainProvisioner.WAIT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, StoreDomainProvisioner.POLL_MS));
      let body: string;
      try {
        body = await readFile(res, 'utf8');
      } catch {
        continue; // not written yet
      }
      const first = body.split('\n', 1)[0].trim();
      if (first === 'OK') return { ok: true, error: null };
      return {
        ok: false,
        error: first.startsWith('ERROR: ')
          ? first.slice(7)
          : 'Could not set up the secure certificate yet. Try Check again in a minute.',
      };
    }
    await unlink(req).catch(() => undefined); // never ran: do not leave it for later
    this.logger.warn(`provision ${op} ${host}: no answer from the host worker (is store-domains.path active?)`);
    return { ok: false, error: 'Secure setup is taking longer than usual. Try Check again in a minute.' };
  }
}
