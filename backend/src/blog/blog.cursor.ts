/**
 * Keyset cursor over (published_at DESC, post_id DESC). Opaque base64url so
 * clients cannot depend on its shape; decode failures are a plain "first page".
 */
export interface FeedCursor {
  at: Date;
  id: bigint;
}

export function encodeCursor(at: Date, id: bigint): string {
  return Buffer.from(`${at.getTime()}:${id.toString()}`).toString('base64url');
}

export function decodeCursor(raw: string | null | undefined): FeedCursor | null {
  if (!raw || raw.length > 64) return null;
  try {
    const [ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split(':');
    if (!/^\d{1,15}$/.test(ms) || !/^\d{1,19}$/.test(id)) return null;
    return { at: new Date(Number(ms)), id: BigInt(id) };
  } catch {
    return null;
  }
}
