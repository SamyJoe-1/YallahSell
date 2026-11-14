"use client";

import * as React from "react";
import { FieldShell, controlClass } from "./Field";
import { notify } from "@/lib/notify";
import {
  uploadMedia,
  uploadMediaWithProgress,
  MEDIA_IMAGE_ACCEPT,
  MEDIA_VIDEO_ACCEPT,
  MEDIA_ANY_ACCEPT,
  MEDIA_IMAGE_LABEL,
  MEDIA_ANY_LABEL,
  MEDIA_MAX_MB,
} from "@/lib/api/media";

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
  /**
   * Rendered INSIDE the dropzone, above the prompt — the gallery puts its tiles
   * here so attached media sits in the same box you drop into. Clicks inside it
   * never open the file picker.
   */
  items?: React.ReactNode;
  /**
   * Controlled input mode. When `onModeChange` is passed the parent owns the
   * upload↔URL switch and renders the toggle itself (the gallery does this so
   * the one toggle sits on the "Gallery (n/max)" row, not on every add slot).
   * Left unset, the field keeps its own mode and renders the toggle at the end
   * of its label row.
   */
  mode?: "drop" | "url";
  onModeChange?: (m: "drop" | "url") => void;
}

const VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v|avi|mkv)(\?|#|$)/i;

/** A URL with no MIME type attached — the extension is all we have to go on. */
export function isVideoUrl(url: string): boolean {
  return VIDEO_EXT.test(url);
}

/**
 * Save a gallery file to disk. Media lives on another origin, where
 * `<a download>` is ignored (the browser just navigates), so the file is
 * fetched as a blob and saved from an object URL. If the host refuses CORS,
 * fall back to opening it in a new tab — never a dead click.
 */
async function downloadMedia(url: string): Promise<void> {
  const name = decodeURIComponent(url.split("?")[0].split("/").pop() || "media");
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!res.ok) throw new Error(String(res.status));
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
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
 * Google Material Icons `add_photo_alternate` (Outlined), verbatim from
 * github.com/google/material-design-icons — the empty dropzone's marker.
 */
function DropzoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-12 w-12 fill-current text-[var(--text-muted)]"
      aria-hidden="true"
    >
      <path d="M18 20H4V6h9V4H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-9h-2v9zm-7.79-3.17l-1.96-2.36L5.5 18h11l-3.54-4.71zM20 4V1h-2v3h-3c.01.01 0 2 0 2h3v2.99c.01.01 2 0 2 0V6h3V4h-3z" />
    </svg>
  );
}

/**
 * Google Material Icons `close` (Outlined), verbatim from
 * github.com/google/material-design-icons — the Remove affordance.
 */
function RemoveIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" />
    </svg>
  );
}

/** The one control that switches a media field between upload and paste-a-URL. */
function MediaModeToggle({
  mode,
  onToggle,
  disabled,
}: {
  mode: "drop" | "url";
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={mode === "drop" ? "Paste a link instead" : "Upload a file instead"}
      aria-label={mode === "drop" ? "Paste a link instead" : "Upload a file instead"}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-body)] transition hover:text-[var(--text-strong)] disabled:opacity-50"
    >
      {mode === "drop" ? <LinkIcon /> : <UploadIcon />}
    </button>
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
  mode: modeProp,
  onModeChange,
  items,
}: MediaInputProps) {
  const modeControlled = onModeChange !== undefined;
  const [modeState, setModeState] = React.useState<"drop" | "url">("drop");
  const mode = modeControlled ? (modeProp ?? "drop") : modeState;
  const toggleMode = (): void => {
    const next = mode === "drop" ? "url" : "drop";
    if (modeControlled) onModeChange(next);
    else setModeState(next);
  };
  const [dragging, setDragging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  /** True while the CURRENT upload is the cancellable, progress-reporting one. */
  const [withProgress, setWithProgress] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  const accept =
    acceptProp ?? (kind === "video" ? MEDIA_VIDEO_ACCEPT : MEDIA_IMAGE_ACCEPT);
  // The exact MIME types this field permits, parsed from `accept`. The dropzone
  // needs this too: a native file DROP does not consult the file input's
  // `accept`, so without an explicit check a `.mov` dragged onto an image field
  // reaches the server and comes back as an `@IsIn` rejection.
  const allowedTypes = React.useMemo(
    () => accept.split(",").map((t) => t.trim()).filter(Boolean),
    [accept],
  );
  const supportedLabel =
    accept === MEDIA_ANY_ACCEPT
      ? MEDIA_ANY_LABEL
      : accept === MEDIA_VIDEO_ACCEPT
        ? "MP4, WebM"
        : MEDIA_IMAGE_LABEL;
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
      // Refused HERE, before the network: a native drop skips the file input's
      // `accept`, and the friendly sentence beats the server's `@IsIn` error.
      const ok = allowedTypes.some((a) =>
        a.endsWith("/*") ? file.type.startsWith(a.slice(0, -1)) : a === file.type,
      );
      if (!ok) {
        failed(
          new Error(
            file.type
              ? `${file.type} is not a supported file type. Use ${supportedLabel}.`
              : `That file type is not recognised. Use ${supportedLabel}.`,
          ),
        );
        return;
      }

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
    [folder, onChange, allowedTypes, supportedLabel, failed],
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

  return (
    <FieldShell
      label={label}
      // The upload/URL mode switch sits at the END of the label row, not on a
      // row of its own in the field body — unless a parent (the gallery) owns
      // the mode and renders the one toggle on its own header instead.
      labelRight={
        modeControlled ? undefined : (
          <MediaModeToggle mode={mode} onToggle={toggleMode} disabled={disabled} />
        )
      }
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
        {mode === "url" && items}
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
            className={`flex min-h-[150px] cursor-pointer gap-3 rounded-[var(--radius-md)] border-2 border-dashed p-4 text-center transition ${
              items ? "flex-col items-stretch" : "items-center justify-center"
            } ${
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
            {items && (
              // Tiles own their clicks (download, reorder, remove).
              <div onClick={(e) => e.stopPropagation()} className="cursor-default">
                {items}
              </div>
            )}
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
                  className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-danger hover:bg-danger/10"
                >
                  <RemoveIcon />
                  Remove
                </button>
              </div>
            ) : (
              <span className="flex flex-1 flex-col items-center justify-center gap-1.5">
                <DropzoneIcon />
                {/* Icon, then the supported types + size, then the one prompt. */}
                <span className="text-[11px] text-[var(--text-muted)]">
                  {supportedLabel} · up to {MEDIA_MAX_MB}MB
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  {accept.includes("video/") && accept.includes("image/")
                    ? "Drag & drop an image/video, or click to browse"
                    : kind === "video"
                      ? "Drag & drop a video, or click to browse"
                      : "Drag & drop an image, or click to browse"}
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
  accept = MEDIA_ANY_ACCEPT,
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
  // One upload↔URL toggle for the whole gallery, on the label row — not one
  // per add slot. The add `MediaInput` below runs in controlled mode off this.
  const [mode, setMode] = React.useState<"drop" | "url">("drop");

  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {label}
          <span className="ml-1 font-normal normal-case text-[var(--text-muted)]">
            ({value.length}/{max})
          </span>
        </span>
        {value.length < max && (
          <MediaModeToggle
            mode={mode}
            onToggle={() => setMode((m) => (m === "drop" ? "url" : "drop"))}
          />
        )}
      </span>
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}

      {(() => {
        const tiles =
          value.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((url, i) => (
            <li
              key={`${url}-${i}`}
              className="group relative h-20 w-20 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]"
            >
              {/* The whole square downloads the file. */}
              <button
                type="button"
                title="Download"
                aria-label={`Download ${isVideoUrl(url) ? "video" : "image"} ${i + 1}`}
                onClick={() => void downloadMedia(url)}
                className="block h-full w-full cursor-pointer"
              >
                {isVideoUrl(url) ? (
                  <span className="relative block h-full w-full">
                    {/* First frame only — `metadata` fetches a few KB, not the file. */}
                    <video
                      src={`${url}#t=0.1`}
                      muted
                      playsInline
                      preload="metadata"
                      className="pointer-events-none h-full w-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-white">
                      <svg viewBox="0 0 24 24" className="ml-px h-3 w-3 fill-current" aria-hidden="true">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </span>
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt="" className="h-full w-full object-cover" />
                )}
                {/* Hover hint. */}
                <span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                  <svg viewBox="0 0 24 24" className="mb-4 h-6 w-6 fill-white" aria-hidden="true">
                    <path d="M5 20h14v-2H5v2Zm7-18v10.17l-3.59-3.58L7 10l5 5 5-5-1.41-1.41L13 12.17V2h-1Z" />
                  </svg>
                </span>
              </button>
              {i === 0 && (
                <span className="absolute left-0 top-0 bg-[var(--color-primary)] px-1 text-[9px] font-bold text-white">
                  MAIN
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/60 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  disabled={i === 0}
                  aria-label="Move earlier"
                  onClick={() => {
                    const next = [...value];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    onChange(next);
                  }}
                  className="grid h-6 w-6 place-items-center text-white disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12l4.58-4.59z" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Remove"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                  className="grid h-6 w-6 place-items-center text-white"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" />
                  </svg>
                </button>
                <button
                  type="button"
                  disabled={i === value.length - 1}
                  aria-label="Move later"
                  onClick={() => {
                    const next = [...value];
                    [next[i], next[i + 1]] = [next[i + 1], next[i]];
                    onChange(next);
                  }}
                  className="grid h-6 w-6 place-items-center text-white disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6-6-6z" />
                  </svg>
                </button>
              </div>
            </li>
          ))}
        </ul>
          ) : null;

        // Full gallery: no drop target left, but the tiles stay in the same box.
        if (value.length >= max) {
          return (
            <div className="rounded-[var(--radius-md)] border-2 border-dashed border-[var(--border)] bg-[var(--surface)] p-4">
              {tiles}
            </div>
          );
        }

        return (
          <MediaInput
            label=""
            value={draft}
            folder={folder}
            accept={accept}
            mode={mode}
            onModeChange={setMode}
            items={tiles}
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
        );
      })()}
    </div>
  );
}
