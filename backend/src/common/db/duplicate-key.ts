/**
 * The name of the UNIQUE index a write broke ("users_email_key"), or null when
 * the error is not a duplicate key (P2002).
 *
 * With Prisma 7's driver adapters `meta.target` is never set; the name is in
 * `meta.driverAdapterError.cause.constraint.index`. Only the index name is
 * returned, never the message: that one quotes the value the user typed.
 */
export function duplicateKeyIndex(e: unknown): string | null {
  const err = e as {
    code?: unknown;
    meta?: {
      target?: unknown;
      driverAdapterError?: { cause?: { constraint?: { index?: unknown } } };
    };
  } | null;
  if (err?.code !== 'P2002') return null;
  return String(
    err.meta?.driverAdapterError?.cause?.constraint?.index ??
      err.meta?.target ??
      '',
  );
}
