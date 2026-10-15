"use client";

import * as React from "react";
import { EditorContent, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, useEditor, type Editor, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import Youtube from "@tiptap/extension-youtube";
import { Placeholder } from "@tiptap/extensions";
import { uploadMedia, MEDIA_IMAGE_ACCEPT } from "@/lib/api/media";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

/**
 * The post body editor. Its node set is EXACTLY what the backend renderer
 * (backend/src/blog/blog.content.ts) turns into HTML — anything else would be
 * silently dropped on save, so the editor simply cannot produce it:
 *   paragraph, heading 2–4, bold/italic/underline/strike/code, link,
 *   bullet/ordered list, blockquote, code block, rule, image (with real
 *   width/height → no CLS), table, YouTube, plus two custom blocks:
 *   faqList (→ FAQPage schema) and callout.
 */

// ── FAQ block ────────────────────────────────────────────────────────────
interface FaqItem {
  q: string;
  a: string;
}
function FaqView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const items: FaqItem[] = Array.isArray(node.attrs.items) ? node.attrs.items : [];
  const set = (next: FaqItem[]) => updateAttributes({ items: next });
  return (
    <NodeViewWrapper className="my-4 rounded-xl border border-primary-300/60 bg-primary-50/40 p-4 dark:bg-primary-900/20" contentEditable={false}>
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-600">FAQ · schema.org/FAQPage</span>
        {editor.isEditable && (
          <button type="button" onClick={deleteNode} className="text-xs text-[var(--text-muted)] hover:text-danger">
            ✕
          </button>
        )}
      </div>
      <div className="space-y-3">
        {items.map((it, i) => (
          <div key={i} className="grid gap-1.5">
            <input
              value={it.q}
              maxLength={300}
              placeholder="Question"
              onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))}
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold outline-none focus:border-primary-500"
            />
            <textarea
              value={it.a}
              maxLength={2000}
              rows={2}
              placeholder="Answer"
              onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-primary-500"
            />
            <button type="button" onClick={() => set(items.filter((_, j) => j !== i))} className="justify-self-end text-xs text-[var(--text-muted)] hover:text-danger">
              Remove
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => set([...items, { q: "", a: "" }])} className="mt-3 text-sm font-medium text-primary-600 hover:underline">
        + Add question
      </button>
    </NodeViewWrapper>
  );
}
const FaqList = Node.create({
  name: "faqList",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { items: { default: [{ q: "", a: "" }] } };
  },
  parseHTML() {
    return [{ tag: "div[data-faq]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-faq": "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FaqView);
  },
});

// ── Callout block ────────────────────────────────────────────────────────
const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "paragraph+",
  defining: true,
  parseHTML() {
    return [{ tag: "aside.callout" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["aside", mergeAttributes(HTMLAttributes, { class: "callout" }), 0];
  },
});

// ── Toolbar ──────────────────────────────────────────────────────────────
function Btn({ on, active, label, children }: { on: () => void; active?: boolean; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={on}
      className={`grid h-8 min-w-8 place-items-center rounded-md px-1.5 text-sm transition ${
        active ? "bg-primary-600 text-white" : "text-[var(--text)] hover:bg-[var(--surface-muted,rgba(0,0,0,.05))]"
      }`}
    >
      {children}
    </button>
  );
}

function readImageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

function Toolbar({ editor }: { editor: Editor }) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  // Re-render on selection change so active states stay correct.
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    editor.on("transaction", force);
    return () => {
      editor.off("transaction", force);
    };
  }, [editor]);

  const c = () => editor.chain().focus();
  const setLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    const href = window.prompt("Link URL (https://… or /blog/…)", prev ?? "https://");
    if (href === null) return;
    if (!href.trim()) return c().unsetLink().run();
    if (!/^(https?:\/\/|mailto:|\/|#)/i.test(href.trim())) {
      notify.error("Links must start with https://, /, # or mailto:");
      return;
    }
    c().extendMarkRange("link").setLink({ href: href.trim() }).run();
  };
  const onImage = async (file: File) => {
    setUploading(true);
    try {
      const [url, size] = await Promise.all([uploadMedia(file, "blog"), readImageSize(file)]);
      const alt = window.prompt("Describe the image (alt text — required for SEO and accessibility)", "") ?? "";
      c().setImage({ src: url, alt, ...(size ?? {}) }).run();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-[var(--border)] bg-[var(--surface)] p-1.5">
      <Btn label="Heading 2" active={editor.isActive("heading", { level: 2 })} on={() => c().toggleHeading({ level: 2 }).run()}>H2</Btn>
      <Btn label="Heading 3" active={editor.isActive("heading", { level: 3 })} on={() => c().toggleHeading({ level: 3 }).run()}>H3</Btn>
      <Btn label="Heading 4" active={editor.isActive("heading", { level: 4 })} on={() => c().toggleHeading({ level: 4 }).run()}>H4</Btn>
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <Btn label="Bold" active={editor.isActive("bold")} on={() => c().toggleBold().run()}><b>B</b></Btn>
      <Btn label="Italic" active={editor.isActive("italic")} on={() => c().toggleItalic().run()}><i>I</i></Btn>
      <Btn label="Underline" active={editor.isActive("underline")} on={() => c().toggleUnderline().run()}><u>U</u></Btn>
      <Btn label="Strikethrough" active={editor.isActive("strike")} on={() => c().toggleStrike().run()}><s>S</s></Btn>
      <Btn label="Inline code" active={editor.isActive("code")} on={() => c().toggleCode().run()}>{"<>"}</Btn>
      <Btn label="Link" active={editor.isActive("link")} on={setLink}>🔗</Btn>
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <Btn label="Bulleted list" active={editor.isActive("bulletList")} on={() => c().toggleBulletList().run()}>• ≡</Btn>
      <Btn label="Numbered list" active={editor.isActive("orderedList")} on={() => c().toggleOrderedList().run()}>1.</Btn>
      <Btn label="Quote" active={editor.isActive("blockquote")} on={() => c().toggleBlockquote().run()}>❝</Btn>
      <Btn label="Code block" active={editor.isActive("codeBlock")} on={() => c().toggleCodeBlock().run()}>{"{ }"}</Btn>
      <Btn label="Divider" on={() => c().setHorizontalRule().run()}>—</Btn>
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <Btn label={uploading ? "Uploading…" : "Image"} on={() => fileRef.current?.click()}>{uploading ? "…" : "🖼"}</Btn>
      <Btn label="Table" on={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>▦</Btn>
      <Btn
        label="YouTube video"
        on={() => {
          const src = window.prompt("YouTube URL");
          if (src) c().setYoutubeVideo({ src }).run();
        }}
      >
        ▶
      </Btn>
      <Btn label="FAQ block (adds FAQ rich results)" on={() => c().insertContent({ type: "faqList", attrs: { items: [{ q: "", a: "" }] } }).run()}>FAQ</Btn>
      <Btn label="Callout" active={editor.isActive("callout")} on={() => c().wrapIn("callout").run()}>💡</Btn>
      {editor.isActive("table") && (
        <>
          <span className="mx-1 h-5 w-px bg-[var(--border)]" />
          <Btn label="Add row" on={() => c().addRowAfter().run()}>+row</Btn>
          <Btn label="Add column" on={() => c().addColumnAfter().run()}>+col</Btn>
          <Btn label="Delete table" on={() => c().deleteTable().run()}>✕tbl</Btn>
        </>
      )}
      <span className="ms-auto" />
      <Btn label="Undo" on={() => c().undo().run()}>↶</Btn>
      <Btn label="Redo" on={() => c().redo().run()}>↷</Btn>
      <input
        ref={fileRef}
        type="file"
        accept={MEDIA_IMAGE_ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void onImage(f);
        }}
      />
    </div>
  );
}

export function RichEditor({
  value,
  onChange,
  dir,
  placeholder,
}: {
  /** Tiptap JSON string */
  value: string;
  onChange: (json: string, stats: { words: number; h2: number; images: number; imagesNoAlt: number; links: number; internalLinks: number; faq: number }) => void;
  dir: "ltr" | "rtl";
  placeholder: string;
}) {
  const initial = React.useMemo(() => {
    try {
      return JSON.parse(value);
    } catch {
      return { type: "doc", content: [{ type: "paragraph" }] };
    }
    // Only the first value seeds the editor; later edits flow out, not in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Image.configure({ allowBase64: false }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Youtube.configure({ nocookie: true, controls: true }),
      Placeholder.configure({ placeholder }),
      FaqList,
      Callout,
    ],
    content: initial,
    editorProps: {
      attributes: {
        dir,
        class: "blog-editor-body prose-editor min-h-[420px] px-5 py-4 outline-none",
      },
    },
    onUpdate: ({ editor }) => {
      const json = editor.getJSON();
      let words = 0;
      let h2 = 0;
      let images = 0;
      let imagesNoAlt = 0;
      let links = 0;
      let internalLinks = 0;
      let faq = 0;
      editor.state.doc.descendants((n) => {
        if (n.isText) {
          words += (n.text ?? "").split(/\s+/).filter(Boolean).length;
          for (const m of n.marks) {
            if (m.type.name === "link") {
              links++;
              const href = String(m.attrs.href ?? "");
              if (href.startsWith("/") || /yallahsell\.com/i.test(href)) internalLinks++;
            }
          }
        }
        if (n.type.name === "heading" && n.attrs.level === 2) h2++;
        if (n.type.name === "image") {
          images++;
          if (!String(n.attrs.alt ?? "").trim()) imagesNoAlt++;
        }
        if (n.type.name === "faqList") faq += (n.attrs.items as FaqItem[]).filter((i) => i.q && i.a).length;
      });
      onChange(JSON.stringify(json), { words, h2, images, imagesNoAlt, links, internalLinks, faq });
    },
  });

  // Report initial stats once loaded (edit page).
  React.useEffect(() => {
    if (editor) editor.commands.setContent(initial, { emitUpdate: true });
  }, [editor, initial]);

  if (!editor) return <div className="min-h-[480px] animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />;
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}
