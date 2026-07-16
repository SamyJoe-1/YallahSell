"use client";

import * as React from "react";
import { useDropzone } from "react-dropzone";
import { cn } from "@/lib/cn";

interface FileDropzoneProps {
  label?: string;
  value: string | null; // base64 data URL
  onChange: (dataUrl: string | null, fileName?: string) => void;
  error?: string;
  hint?: string;
}

const MAX_BYTES = 8 * 1024 * 1024;

/** External component (react-dropzone) themed to the guidelines. Emits base64. */
export function FileDropzone({ label, value, onChange, error, hint }: FileDropzoneProps) {
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [localError, setLocalError] = React.useState<string | null>(null);

  const onDrop = React.useCallback(
    (accepted: File[]) => {
      setLocalError(null);
      const file = accepted[0];
      if (!file) return;
      if (file.size > MAX_BYTES) {
        setLocalError("File too large (max 8MB).");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setFileName(file.name);
        onChange(reader.result as string, file.name);
      };
      reader.readAsDataURL(file);
    },
    [onChange],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: { "image/*": [".png", ".jpg", ".jpeg", ".webp"], "application/pdf": [".pdf"] },
  });

  const isImage = value?.startsWith("data:image");
  const shownError = error ?? localError;

  return (
    <div className="w-full">
      {label && <p className="mb-1.5 text-sm font-medium text-[var(--text)]">{label}</p>}
      {value ? (
        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2.5">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="preview" className="h-14 w-14 rounded-[var(--radius-sm)] object-cover" />
          ) : (
            <div className="grid h-14 w-14 place-items-center rounded-[var(--radius-sm)] bg-[var(--surface-muted)] text-xs font-medium">
              PDF
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-[var(--text)]">{fileName ?? "Document"}</p>
            <p className="text-xs text-success">Ready to upload</p>
          </div>
          <button
            type="button"
            onClick={() => { onChange(null); setFileName(null); }}
            className="rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-danger hover:bg-danger/10"
          >
            Remove
          </button>
        </div>
      ) : (
        <div
          {...getRootProps()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed px-4 py-7 text-center transition-colors",
            isDragActive
              ? "border-primary-500 bg-primary-50/60 dark:bg-primary-900/20"
              : shownError
                ? "border-danger"
                : "border-[var(--border)] hover:border-primary-300 hover:bg-[var(--surface-muted)]",
          )}
        >
          <input {...getInputProps()} />
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--text-muted)]">
            <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
          </svg>
          <p className="text-sm text-[var(--text)]">
            {isDragActive ? "Drop the file here" : "Click or drag a file to upload"}
          </p>
          <p className="text-xs text-[var(--text-muted)]">PNG, JPG, WEBP or PDF · up to 8MB</p>
        </div>
      )}
      {shownError ? (
        <p className="mt-1.5 text-xs text-danger">{shownError}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
