export interface EmailBlock {
    heading: string;
    intro: string;
    code?: string;
    paragraphs?: string[];
    footnote?: string;
    dir?: 'ltr' | 'rtl';
}
export interface RenderedEmail {
    html: string;
    text: string;
}
export declare function renderEmail(block: EmailBlock): RenderedEmail;
