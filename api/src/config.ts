/**
 * Environment, validated ONCE at boot. A gateway that starts with a missing or
 * weak secret would silently authenticate nothing (or everything), so it
 * refuses to start instead.
 */
import { join } from 'node:path';

const int = (name: string, def: number, min: number, max: number): number => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be an integer in [${min}, ${max}] (got "${raw}")`);
  }
  return n;
};

const secret = (name: string): string => {
  const v = process.env[name] ?? '';
  if (v.length < 32) throw new Error(`${name} must be set and at least 32 characters`);
  return v;
};

export interface AppConfig {
  port: number;
  trustProxyHops: number;
  trustCloudflare: boolean;
  keySecret: string;
  internalSecret: string;
  backendUrl: string;
  redisUrl: string;
  ipFailLimit: number;
  ipFailWindowSec: number;
  ipBanSec: number;
  ipFloodPerMin: number;
  keyOverBlock: number;
}

export function loadConfig(): AppConfig {
  // Node's built-in .env loader (no dependency). Real environment variables win;
  // a missing file is fine (production injects env another way).
  try {
    process.loadEnvFile(join(__dirname, '..', '.env'));
  } catch {
    /* no .env file */
  }
  const backendUrl = (process.env.BACKEND_INTERNAL_URL ?? '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(backendUrl)) throw new Error('BACKEND_INTERNAL_URL must be an http(s) URL');
  return {
    port: int('PORT', 4100, 1, 65535),
    trustProxyHops: int('TRUST_PROXY_HOPS', 1, 0, 5),
    trustCloudflare: process.env.TRUST_CLOUDFLARE === 'true',
    keySecret: secret('API_KEY_SECRET'),
    internalSecret: secret('API_INTERNAL_SECRET'),
    backendUrl,
    redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
    ipFailLimit: int('IP_FAIL_LIMIT', 15, 3, 1000),
    ipFailWindowSec: int('IP_FAIL_WINDOW_SEC', 600, 30, 86400),
    ipBanSec: int('IP_BAN_SEC', 3600, 60, 604800),
    ipFloodPerMin: int('IP_FLOOD_PER_MIN', 240, 10, 100000),
    keyOverBlock: int('KEY_OVER_BLOCK', 50, 5, 10000),
  };
}

export const CONFIG = Symbol('CONFIG');
