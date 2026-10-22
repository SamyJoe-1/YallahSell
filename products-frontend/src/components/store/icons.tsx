/* Store icons — inline, stroke-based, `currentColor`. One file so the shell and
   the sections never ship two drawings of the same glyph. */

type P = { size?: number; className?: string };
const S = ({ size = 20, className, children }: P & { children: React.ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {children}
  </svg>
);

export const SearchIcon = (p: P) => (
  <S {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </S>
);
export const CartIcon = (p: P) => (
  <S {...p}>
    <path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.7a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2" />
    <circle cx="9.5" cy="20" r="1.2" />
    <circle cx="17.5" cy="20" r="1.2" />
  </S>
);
export const MenuIcon = (p: P) => (
  <S {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </S>
);
export const CloseIcon = (p: P) => (
  <S {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </S>
);
export const HomeIcon = (p: P) => (
  <S {...p}>
    <path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />
  </S>
);
export const StoreIcon = (p: P) => (
  <S {...p}>
    <path d="M4 9 5.5 4h13L20 9M4 9h16M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M9 20v-6h6v6" />
  </S>
);
export const GridIcon = (p: P) => (
  <S {...p}>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </S>
);
export const ArrowIcon = (p: P) => (
  <S {...p}>
    <path d="M19 12H5m6-6-6 6 6 6" />
  </S>
);
export const ChevronIcon = (p: P) => (
  <S {...p}>
    <path d="m9 6 6 6-6 6" />
  </S>
);
export const TruckIcon = (p: P) => (
  <S {...p}>
    <path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" />
    <circle cx="7" cy="17.5" r="1.8" />
    <circle cx="17.5" cy="17.5" r="1.8" />
  </S>
);
export const ShieldIcon = (p: P) => (
  <S {...p}>
    <path d="M12 3 5 6v6c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6z" />
    <path d="m9 12 2 2 4-4" />
  </S>
);
export const CashIcon = (p: P) => (
  <S {...p}>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6.5 9.5v5M17.5 9.5v5" />
  </S>
);
export const ChatIcon = (p: P) => (
  <S {...p}>
    <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z" />
  </S>
);
export const StarIcon = ({ filled = true, ...p }: P & { filled?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    width={p.size ?? 16}
    height={p.size ?? 16}
    aria-hidden="true"
    className={p.className}
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={1.5}
  >
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
  </svg>
);
export const BoxIcon = (p: P) => (
  <S {...p}>
    <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
    <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />
  </S>
);
export const ReturnIcon = (p: P) => (
  <S {...p}>
    <path d="M4 9h11a5 5 0 0 1 0 10H8" />
    <path d="m8 5-4 4 4 4" />
  </S>
);
export const BoltIcon = (p: P) => (
  <S {...p}>
    <path d="M13 3 5 14h6l-1 7 8-11h-6z" />
  </S>
);
export const GiftIcon = (p: P) => (
  <S {...p}>
    <rect x="3" y="8" width="18" height="5" rx="1" />
    <path d="M5 13v8h14v-8M12 8v13M12 8S10.5 3 8 4s0 4 4 4zM12 8s1.5-5 4-4 0 4-4 4z" />
  </S>
);
export const LockIcon = (p: P) => (
  <S {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </S>
);
export const CheckIcon = (p: P) => (
  <S {...p}>
    <path d="m5 12 4.5 4.5L19 7" />
  </S>
);

/** Feature-strip / trust icons by name, as stored in the layout. */
/* 087 — theme chrome glyphs. */
export const BagIcon = (p: P) => (
  <S {...p}>
    <path d="M5 8h14l-1 12H6L5 8Z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </S>
);
export const UserIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </S>
);
export const EyeIcon = (p: P) => (
  <S {...p}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </S>
);
export const GlobeIcon = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </S>
);
export const ArrowUpIcon = (p: P) => (
  <S {...p}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </S>
);
export const PhoneIcon = (p: P) => (
  <S {...p}>
    <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z" />
  </S>
);
export const QuoteIcon = ({ size = 30, className }: P) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" className={className}>
    <path d="M9.5 6C6.5 7 4 9.6 4 13.5V18h6v-6H7c0-2.2 1.3-3.7 3-4.3L9.5 6Zm10 0c-3 1-5.5 3.6-5.5 7.5V18h6v-6h-3c0-2.2 1.3-3.7 3-4.3L19.5 6Z" />
  </svg>
);

export function FeatureIcon({ name, size = 28 }: { name: string; size?: number }) {
  switch (name) {
    case "truck":
      return <TruckIcon size={size} />;
    case "cash":
      return <CashIcon size={size} />;
    case "chat":
      return <ChatIcon size={size} />;
    case "star":
      return <StarIcon size={size} filled={false} />;
    case "return":
      return <ReturnIcon size={size} />;
    case "bolt":
      return <BoltIcon size={size} />;
    case "gift":
      return <GiftIcon size={size} />;
    case "box":
      return <BoxIcon size={size} />;
    case "lock":
      return <LockIcon size={size} />;
    default:
      return <ShieldIcon size={size} />;
  }
}

export const FEATURE_ICON_NAMES = [
  "shield",
  "truck",
  "cash",
  "chat",
  "star",
  "return",
  "bolt",
  "gift",
  "box",
  "lock",
] as const;

/* Brand glyphs for the footer's social row (filled, simple marks). */
export function SocialIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    instagram:
      "M12 7.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6zm0 7.9a3.1 3.1 0 1 1 0-6.2 3.1 3.1 0 0 1 0 6.2zM17 6a1.1 1.1 0 1 0 0 2.2A1.1 1.1 0 0 0 17 6zM12 2.5c-2.6 0-2.9 0-3.9.1-3.4.2-5.4 2.1-5.5 5.5-.1 1-.1 1.3-.1 3.9s0 2.9.1 3.9c.2 3.4 2.1 5.4 5.5 5.5 1 .1 1.3.1 3.9.1s2.9 0 3.9-.1c3.4-.2 5.4-2.1 5.5-5.5.1-1 .1-1.3.1-3.9s0-2.9-.1-3.9c-.2-3.4-2.1-5.4-5.5-5.5-1-.1-1.3-.1-3.9-.1z",
    tiktok:
      "M16.6 3c.4 2.3 1.9 3.9 4.2 4.1v3.2a7.4 7.4 0 0 1-4.1-1.3v6.1A5.9 5.9 0 1 1 10.8 9.2v3.3a2.7 2.7 0 1 0 2.6 2.7V3z",
    snapchat:
      "M12 2.8c2.8 0 5 2.1 5 5v2.4l1.6-.5c.6-.2 1 .6.5 1l-1.9 1.2c.6 1.6 1.8 2.8 3.4 3.4.5.2.4.9-.1 1-1 .2-1.6.3-1.9.9-.2.6-.6.8-1.3.7-.9-.1-1.8.1-2.7.8-.8.6-1.6 1-2.6 1s-1.8-.4-2.6-1c-.9-.7-1.8-.9-2.7-.8-.7.1-1.1-.1-1.3-.7-.3-.6-.9-.7-1.9-.9-.5-.1-.6-.8-.1-1 1.6-.6 2.8-1.8 3.4-3.4l-1.9-1.2c-.5-.4-.1-1.2.5-1l1.6.5V7.8c0-2.9 2.2-5 5-5z",
    x: "M17.8 3h3.1l-6.8 7.8 8 10.2h-6.3l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.3 4.7H5.5z",
    facebook:
      "M13.5 21v-7.6h2.6l.4-3h-3V8.5c0-.9.3-1.5 1.5-1.5h1.6V4.3c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z",
    youtube:
      "M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z",
  };
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d={paths[name] ?? ""} />
    </svg>
  );
}
