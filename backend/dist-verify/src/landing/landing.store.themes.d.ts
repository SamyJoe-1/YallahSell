export declare const STORE_THEMES: readonly ["classic", "moonlight", "heritage", "blossom", "coral", "emerald", "petal", "blush", "velvet", "deals"];
export type StoreTheme = (typeof STORE_THEMES)[number];
export declare function readTheme(v: string | null | undefined): StoreTheme;
