/**
 * Run a "generate" request and silently copy its result to the clipboard.
 *
 * The write is started BEFORE awaiting the request, with a promised value:
 * Safari (and any browser after a slow request) refuses a clipboard write that
 * is no longer tied to the click. Copying is best effort — a blocked clipboard
 * never fails the generate; the field's own Copy button stays the fallback.
 * The request's own errors still reach the caller.
 */
export async function generateAndCopy<T>(
  job: Promise<T>,
  pick: (result: T) => string | null | undefined,
): Promise<T> {
  let early: Promise<boolean> | null = null;
  try {
    const blob = job.then((r) => {
      const text = pick(r);
      if (!text) throw new Error("nothing to copy");
      return new Blob([text], { type: "text/plain" });
    });
    blob.catch(() => undefined);
    early = navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).then(
      () => true,
      () => false,
    );
  } catch {
    // No ClipboardItem / clipboard (old browser, plain http): try below.
  }

  const result = await job;
  const text = pick(result);
  if (text && !(await early)) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Silent by design.
    }
  }
  return result;
}
