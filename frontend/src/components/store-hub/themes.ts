/**
 * 087 — the storefront themes, as the dashboard sees them: id, the colours a
 * theme applies when picked, and what its thumbnail draws. The storefront's
 * own registry (`products-frontend/src/lib/store.themes.ts`) and the API's
 * allow-list (`backend/src/landing/landing.store.themes.ts`) carry the same
 * ids — keep the three in step.
 */
export const THEME_IDS = ["classic", "moonlight", "heritage", "blossom", "coral", "emerald", "petal", "blush", "velvet", "deals"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export interface ThemePreset {
  id: ThemeId;
  /** Applied on pick: store brand colour, layout button + accent colours. */
  brand: string;
  button: string;
  accent: string;
  /** Thumbnail drawing. */
  preview: {
    page: string;
    header: string;
    headerInk: string;
    topbar?: string;
    layout: "classic" | "drawer" | "search" | "center" | "overlay";
    hero: "inset" | "full";
    card: "box" | "tile" | "outline";
    footer: string;
    footerRound?: boolean;
  };
}

export const THEMES: ThemePreset[] = [
  {
    id: "classic",
    brand: "#2563ff",
    button: "#2563ff",
    accent: "#ffb642",
    preview: { page: "#ffffff", header: "#ffffff", headerInk: "#0b1220", layout: "classic", hero: "inset", card: "box", footer: "#ffffff" },
  },
  {
    id: "moonlight",
    brand: "#00043e",
    button: "#00043e",
    accent: "#f5a623",
    preview: { page: "#f6f6f6", header: "#f0f0f0", headerInk: "#231f1e", layout: "drawer", hero: "inset", card: "box", footer: "#000000" },
  },
  {
    id: "heritage",
    brand: "#b59c7e",
    button: "#b59c7e",
    accent: "#e04b4b",
    preview: {
      page: "#fcf8f2",
      header: "#fdf8f2",
      headerInk: "#514639",
      topbar: "#b59c7e",
      layout: "search",
      hero: "full",
      card: "tile",
      footer: "#b59c7e",
    },
  },
  {
    id: "blossom",
    brand: "#d05170",
    button: "#d05170",
    accent: "#ffb6c8",
    preview: {
      page: "#ffffff",
      header: "#ffffff",
      headerInk: "#212121",
      layout: "center",
      hero: "full",
      card: "box",
      footer: "#d05170",
      footerRound: true,
    },
  },
  {
    id: "coral",
    brand: "#ff6f51",
    button: "#ff6f51",
    accent: "#fce3bb",
    preview: {
      page: "#ffffff",
      header: "#fce3bb",
      headerInk: "#000000",
      topbar: "#f8dcae",
      layout: "center",
      hero: "full",
      card: "box",
      footer: "#ff6f51",
    },
  },
  {
    id: "emerald",
    brand: "#253632",
    button: "#253632",
    accent: "#c9a96e",
    preview: { page: "#ffffff", header: "transparent", headerInk: "#ffffff", layout: "overlay", hero: "full", card: "outline", footer: "#f9fafb" },
  },
  {
    id: "petal",
    brand: "#f34992",
    button: "#f34992",
    accent: "#dc2626",
    preview: { page: "#ffffff", header: "#ffffff", headerInk: "#000000", layout: "center", hero: "full", card: "outline", footer: "#f34992" },
  },
  {
    id: "blush",
    brand: "#794642",
    button: "#e69488",
    accent: "#ef4444",
    preview: { page: "#f5f5f5", header: "#794642", headerInk: "#ffffff", layout: "drawer", hero: "full", card: "box", footer: "#794642" },
  },
  {
    id: "velvet",
    brand: "#ee2f5c",
    button: "#ee2f5c",
    accent: "#feb3c7",
    preview: { page: "#f7fafc", header: "#ffffff", headerInk: "#ee2f5c", layout: "center", hero: "full", card: "tile", footer: "#feb3c7" },
  },
  {
    id: "deals",
    brand: "#f59125",
    button: "#0c1630",
    accent: "#086ca8",
    preview: { page: "#fafafa", header: "#ffffff", headerInk: "#0c1630", layout: "search", hero: "inset", card: "box", footer: "#f59125" },
  },
];

export function themePreset(id: string): ThemePreset {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
