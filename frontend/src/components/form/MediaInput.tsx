"use client";

import * as React from "react";
import { FieldShell, fieldClass } from "./Field";
import { uploadMedia } from "@/lib/api/media";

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
  wide?: boolean;
  disabled?: boolean;
  /** `image` shows a thumbnail preview; `video` shows a filename chip. */
  kind?: "image" | "video";
  /** Sub-folder on the server, e.g. "products", "banners". */
  folder?: string;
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

export function MediaInput({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  wide,
  disabled,
  kind = "image",
  folder = "misc",
}: MediaInputProps) {
  const [mode, setMode] = React.useState<"drop" | "url">("drop");
  const [dragging, setDragging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const accept = kind === "video" ? "video/*" : "image/*";

  const send = React.useCallback(
    async (file: File): Promise<void> => {
      setBusy(true);
      setUploadError(null);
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
      wide={wide}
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
            className={fieldClass}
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
            className={`flex min-h-[92px] cursor-pointer items-center justify-center gap-3 rounded-[var(--radius-md)] border border-dashed p-3 text-center transition ${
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
              <span className="text-xs text-[var(--text-body)]">Uploading…</span>
            ) : value ? (
              <div className="flex w-full items-center gap-3">
                {kind === "image" ? (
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
              <span className="text-xs text-[var(--text-muted)]">
                {kind === "video" ? "Drop a video" : "Drop an image"}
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
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  folder?: string;
  max?: number;
  hint?: string;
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
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-full w-full object-cover" />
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
