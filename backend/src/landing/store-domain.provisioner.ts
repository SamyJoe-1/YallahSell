import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';

export interface ProvisionResult {
  ok: boolean;
  /** A sentence the seller can read; null when ok. */
  error: string | null;
}

/**
 * 090 — gets a seller's domain onto nginx + a Let's Encrypt certificate.
 *
 * The API runs as an unprivileged user and cannot touch nginx or certbot, so it
 * calls ONE root-owned script through a sudoers rule that allows exactly that
 * script and nothing else (docs/store-domains-090/DEPLOY.md):
 *
 *   STORE_PROVISION_CMD=/usr/local/bin/provision-store-domain.sh
 *
 * Unset ⇒ `enabled` is false and the domain flow behaves as before (DNS-only).
 * The script is idempotent (cert already there ⇒ no-op), so calling it again on
 * every Check is cheap and doubles as a repair.
 *
 * `execFile`, never a shell: the hostname is passed as an argv entry and has
 * already been through `assertCustomHost` (labels of [a-z0-9-], so it can never
 * start with `-`); the script validates it again.
 */
@Injectable()
export class StoreDomainProvisioner {
  private readonly logger = new Logger(StoreDomainProvisioner.name);
  private static readonly TIMEOUT_MS = 150_000;

  private get cmd(): string {
    return (process.env.STORE_PROVISION_CMD ?? '').trim();
  }

  get enabled(): boolean {
    return this.cmd !== '';
  }

  provision(host: string): Promise<ProvisionResult> {
    return this.run([host]);
  }

  /** Best effort: a leftover nginx block for a removed domain is harmless. */
  async deprovision(host: string): Promise<void> {
    if (!this.enabled) return;
    const r = await this.run(['--remove', host]);
    if (!r.ok) this.logger.warn(`deprovision ${host}: ${r.error}`);
  }

  private run(args: string[]): Promise<ProvisionResult> {
    return new Promise((resolve) => {
      execFile(
        'sudo',
        ['-n', this.cmd, ...args],
        { timeout: StoreDomainProvisioner.TIMEOUT_MS, maxBuffer: 64 * 1024 },
        (err, stdout, stderr) => {
          if (!err) return resolve({ ok: true, error: null });
          // The script prints `ERROR: <sentence>` on stdout for expected failures.
          const line = String(stdout).split('\n').reverse().find((l) => l.startsWith('ERROR: '));
          this.logger.warn(`provision ${args.join(' ')} failed: ${String(stderr || err.message).slice(0, 300)}`);
          resolve({
            ok: false,
            error: line ? line.slice(7) : 'Could not set up the secure certificate yet. Try Check again in a minute.',
          });
        },
      );
    });
  }
}
