export interface PMNode {
    type: string;
    attrs?: Record<string, unknown>;
    content?: PMNode[];
    text?: string;
    marks?: Array<{
        type: string;
        attrs?: Record<string, unknown>;
    }>;
}
export interface TocEntry {
    id: string;
    text: string;
    level: 2 | 3;
}
export interface FaqEntry {
    q: string;
    a: string;
}
export interface RenderedContent {
    html: string;
    toc: TocEntry[];
    faq: FaqEntry[];
    wordCount: number;
    readingMinutes: number;
}
export declare function safeHref(raw: string): string | null;
export declare function renderContent(doc: PMNode): RenderedContent;
