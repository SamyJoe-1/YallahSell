"use client";

import * as React from "react";
import { FieldShell, controlClass } from "./Field";
import { notify } from "@/lib/notify";
import { uploadMedia, uploadMediaWithProgress } from "@/lib/api/media";

/**
 * One media field, two ways to fill it — drag/drop OR paste a URL — swapped by
 * a single small icon button, in BOTH directions.
 *
 * WHY THE TOGGLE IS A TOGGLE AND NOT TWO FIELDS
 * A dropzone and a URL box stacked together asks the user which one wins when
 * both are filled, and every answer to that is surprising. One field with two
 * input modes has one value, so there is nothing to reconcile: switching to URL
 * mode shows the current value as text (whether it was uploaded or pasted), and
 * switching back to drop mode previews whatever the value points at.
 *
 * The value is ALWAYS a URL string — that is what the column stores. Uploading
 * is just a way of producing one.
 */

export interface MediaInputProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  error?: string | null;
  hint?: string;
  required?: boolean;
  /** Flag the dropzone red. Comes from `form.field(key)`. */
  invalid?: boolean;
  /** Schema key — the anchor `useEntityForm` scrolls to. */
  name?: string;
  wide?: boolean;
  disabled?: boolean;
  /** `image` shows a thumbnail preview; `video` shows a filename chip. */
  kind?: "image" | "video";
  /** Sub-folder on the server, e.g. "products", "banners". */
  folder?: string;
  /** Overrides the file-picker filter, e.g. "image/*,video/*" for a gallery. */
  accept?: string;
}

const VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v|avi|mkv)(\?|#|$)/i;

/** A URL with no MIME type attached — the extension is all we have to go on. */
export function isVideoUrl(url: string): boolean {
  return VIDEO_EXT.test(url);
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5" />
    </svg>
  );
}
function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 16V4m0 0L8 8m4-4 4 4" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

/**
 * The empty dropzone's marker. Big on purpose: the zone used to be centred
 * text only, which reads as a caption rather than as a target you can throw a
 * file at.
 */
function DropzoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-12 w-12 text-[var(--text-muted)]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="14" rx="2.5" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m4 16 4.5-4.5L13 16" />
      <path d="M17 21v-7m0 0-2.5 2.5M17 14l2.5 2.5" />
    </svg>
  );
}

export function MediaInput({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  invalid,
  name,
  wide,
  disabled,
  kind = "image",
  folder = "misc",
  accept: acceptProp,
}: MediaInputProps) {
  const [mode, setMode] = React.useState<"drop" | "url">("drop");
  const [dragging, setDragging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  /** True while the CURRENT upload is the cancellable, progress-reporting one. */
  const [withProgress, setWithProgress] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  const accept = acceptProp ?? (kind === "video" ? "video/*" : "image/*");
  // A URL is all this field stores, so what it PREVIEWS has to be read off the
  // value when the caller allows both kinds (the gallery does).
  const shown = kind === "video" || isVideoUrl(value) ? "video" : "image";

  /**
   * A failed upload is announced, not just recorded.
   *
   * The message is kept in state for the sr-only slot and the red outline, but
   * the visible explanation is the toast — since the inline error text was
   * removed everywhere, a silent `setUploadError` would leave the user looking
   * at an unchanged dropzone with no idea the upload died.
   */
  const failed = React.useCallback((e: unknown): void => {
    const message = e instanceof Error ? e.message : "Upload failed";
    setUploadError(message);
    notify.error(message, { title: "Upload failed" });
  }, []);

  const send = React.useCallback(
    async (file: File): Promise<void> => {
      setBusy(true);
      setUploadError(null);
      setProgress(0);

      // Only images get real progress + cancel — video keeps using the plain,
      // fire-and-forget upload.
      const progressive = !file.type.startsWith("video/");
      setWithProgress(progressive);

      if (progressive) {
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const url = await uploadMediaWithProgress(file, folder, {
            onProgress: setProgress,
            signal: controller.signal,
          });
          onChange(url);
        } catch (e) {
          // A user-initiated cancel leaves the field exactly as it was — no
          // error banner for a click they made on purpose.
          if (e instanceof DOMException && e.name === "AbortError") {
            return;
          }
          failed(e);
        } finally {
          abortRef.current = null;
          setBusy(false);
          setProgress(0);
        }
        return;
      }

      try {
        const url = await uploadMedia(file, folder);
        onChange(url);
      } catch (e) {
        // Local to the field. A failed upload must not clear a URL the user
        // already had — losing existing work to a network blip is worse than
        // the blip.
        setUploadError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setBusy(false);
      }
    },
    [folder, onChange],
  );

  const cancel = React.useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault();
    setDragging(false);
    if (disabled || busy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void send(file);
  };

  const toggle = (
    <button
      type="button"
      // The whole feature in one control: press it in either mode to get the
      // other. Labelled and titled because an unlabelled icon that changes the
      // input method is a guessing game.
      //
      // THE ONLY thing that switches input method. The shell is a `group`, not
      // a <label>, precisely so that no other click in this field can reach
      // here — see the `group` prop below.
      onClick={() => setMode((m) => (m === "drop" ? "url" : "drop"))}
      disabled={disabled}
      title={mode === "drop" ? "Paste a link instead" : "Upload a file instead"}
      aria-label={mode === "drop" ? "Paste a link instead" : "Upload a file instead"}
      className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-body)] transition hover:text-[var(--text-strong)] disabled:opacity-50"
    >
      {mode === "drop" ? <LinkIcon /> : <UploadIcon />}
    </button>
  );

  return (
    <FieldShell
      label={label}
      error={error ?? uploadError}
      hint={hint}
      required={required}
      // An upload that failed leaves the field empty, so it is flagged for the
      // same reason a missing value is — the user has to act either way.
      invalid={(invalid ?? Boolean(error)) || Boolean(uploadError)}
      name={name}
      wide={wide}
      /*
        THE CLICK TRAP, CLOSED WHERE IT LIVES.

        `group` makes the shell render a labelled <div> instead of a <label>.
        This field holds four clickable things — the mode toggle, the dropzone,
        Remove, Cancel — and a <label> with no `htmlFor` forwards every click
        inside it to the first labelable element, which here is the toggle
        button. That is why clicking the dropzone flipped the field into URL
        mode instead of opening the file picker.

        Guarding rows with `stopPropagation` (what this component used to do)
        never actually worked: React 17+ listens at the root container, so by the
        time a React handler runs the native click has already bubbled through
        the label and fired its activation behaviour. The wrapper had to stop
        being a label.

        Switching input method is now what the owner asked for: pressing the
        small link/upload icon, and nothing else.
      */
      group
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            {mode === "drop" ? "Drag & drop, or click to browse" : "Paste a direct link"}
          </span>
          {toggle}
        </div>

        {mode === "url" ? (
          <input
            className={controlClass(
              (invalid ?? Boolean(error)) || Boolean(uploadError),
            )}
            value={value}
            disabled={disabled}
            placeholder="https://…"
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !disabled && !busy && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={`flex min-h-[150px] cursor-pointer items-center justify-center gap-3 rounded-[var(--radius-md)] border border-dashed p-4 text-center transition ${
              dragging
                ? "border-primary-400 bg-[var(--color-primary)]/5"
                : "border-[var(--border)] bg-[var(--surface)]"
            } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void send(f);
                // Reset so choosing the SAME file twice still fires onChange.
                e.target.value = "";
              }}
            />
            {busy ? (
              withProgress ? (
                <div
                  className="flex w-full items-center gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-body)]">
                      <span>Uploading…</span>
                      <span>{Math.round(progress)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-primary)] transition-[width]"
                        style={{ width: `${Math.round(progress)}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cancel}
                    className="shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-danger hover:bg-danger/10"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[var(--text-body)]">Uploading…</span>
              )
            ) : value ? (
              <div className="flex w-full items-center gap-3">
                {shown === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={value}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-[var(--radius-sm)] object-cover"
                    onError={(e) => {
                      // A broken preview is information, not a crash: the value
                      // may be a link that 404s, and the user needs to see that.
                      (e.currentTarget as HTMLImageElement).style.opacity = "0.25";
                    }}
                  />
                ) : (
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[var(--surface-2)] text-lg">
                    ▶
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-left text-[11px] text-[var(--text-body)]">
                  {value}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange("");
                  }}
                  className="shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-danger hover:bg-danger/10"
                >
                  Remove
                </button>
              </div>
            ) : (
              <span className="flex flex-col items-center gap-2">
                <DropzoneIcon />
                <span className="text-xs text-[var(--text-muted)]">
                  {accept.includes("video/") && accept.includes("image/")
                    ? "Drop an image or video"
                    : kind === "video"
                      ? "Drop a video"
                      : "Drop an image"}
                </span>
              </span>
            )}
          </div>
        )}
      </div>
    </FieldShell>
  );
}

/**
 * An ORDERED list of media URLs (`products.images` is a JSON array).
 *
 * Order is content, not presentation — `images[0]` is the gallery's first
 * frame — so reordering is part of the control rather than something to fix by
 * re-uploading in the right sequence.
 */
export function MediaListInput({
  label,
  value,
  onChange,
  folder = "products",
  max = 12,
  hint,
  accept = "image/*,video/*",
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  folder?: string;
  max?: number;
  hint?: string;
  /** Both kinds by default — the product gallery holds images AND videos. */
  accept?: string;
}) {
  const [draft, setDraft] = React.useState("");

  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
        <span className="ml-1 font-normal normal-case text-[var(--text-muted)]">
          ({value.length}/{max})
        </span>
      </span>
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}

      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((url, i) => (
            <li
              key={`${url}-${i}`}
              className="group relative h-20 w-20 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]"
            >
              {isVideoUrl(url) ? (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[var(--surface-muted)] text-[var(--text-body)]">
                  <span aria-hidden className="text-lg">
                    ▶
                  </span>
                  <span className="px-1 text-[9px] font-semibold uppercase">Video</span>
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url} alt="" className="h-full w-full object-cover" />
              )}
              {i === 0 && (
                <span className="absolute left-0 top-0 bg-[var(--color-primary)] px-1 text-[9px] font-bold text-white">
                  MAIN
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/60 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => {
                    const next = [...value];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    onChange(next);
                  }}
                  className="px-1 text-[10px] text-white disabled:opacity-30"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                  className="px-1 text-[10px] text-white"
                >
                  ✕
                </button>
                <button
                  type="button"
                  disabled={i === value.length - 1}
                  onClick={() => {
                    const next = [...value];
                    [next[i], next[i + 1]] = [next[i + 1], next[i]];
                    onChange(next);
                  }}
                  className="px-1 text-[10px] text-white disabled:opacity-30"
                >
                  →
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {value.length < max && (
        <MediaInput
          label=""
          value={draft}
          folder={folder}
          accept={accept}
          onChange={(url) => {
            // Appends and clears, so the control is immediately ready for the
            // next one instead of holding the last upload as if it were unsaved.
            if (url) {
              onChange([...value, url]);
              setDraft("");
            } else {
              setDraft("");
            }
          }}
        />
      )}
    </div>
  );
}
