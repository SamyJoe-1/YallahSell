"use client";

import * as React from "react";

/**
 * 104 — searchable city picker. In-house, no dependency (Select2 would drag
 * jQuery onto every store page).
 *
 * The value posted with the form is a hidden input carrying the EXACT city
 * string from the list — free text can never be submitted, so a city the API
 * would refuse never leaves the browser. Matching is forgiving: case,
 * Arabic diacritics and the letter variants people mix up (أ/إ/آ/ا, ة/ه, ى/ي)
 * all match each other. Keyboard: ↑ ↓ Enter Esc.
 */

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[ً-ٰٟ̀-ͯ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

export function CityPicker({
  id,
  name = "city",
  cities,
  placeholder,
  className,
  invalid,
  onPicked,
}: {
  id?: string;
  name?: string;
  cities: string[];
  placeholder: string;
  className?: string;
  invalid?: boolean;
  onPicked?: (city: string) => void;
}) {
  const [query, setQuery] = React.useState("");
  const [value, setValue] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const listRef = React.useRef<HTMLUListElement | null>(null);
  // Read by the delayed blur handler, which must see a pick made in between.
  const valueRef = React.useRef("");
  const queryRef = React.useRef("");
  React.useEffect(() => {
    valueRef.current = value;
    queryRef.current = query;
  }, [value, query]);

  const matches = React.useMemo(() => {
    const q = fold(query);
    if (!q || q === fold(value)) return cities;
    return cities.filter((c) => fold(c).includes(q));
  }, [cities, query, value]);

  const pick = (city: string) => {
    setValue(city);
    setQuery(city);
    setOpen(false);
    onPicked?.(city);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (matches[active]) pick(matches[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  React.useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div style={{ position: "relative" }}>
      <input type="hidden" name={name} value={value} />
      <input
        id={id}
        className={className}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          // Typing over a chosen city un-chooses it until a list item is picked.
          if (value && e.target.value !== value) setValue("");
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Let a click on the list land first; then snap an exact typed
          // match to the list's own spelling, or clear a non-city.
          setTimeout(() => {
            setOpen(false);
            if (valueRef.current) {
              setQuery(valueRef.current);
              return;
            }
            const exact = cities.find((c) => fold(c) === fold(queryRef.current));
            if (exact) pick(exact);
          }, 150);
        }}
        onKeyDown={onKey}
      />
      {open && matches.length ? (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          style={{
            position: "absolute",
            insetInline: 0,
            top: "calc(100% + 4px)",
            zIndex: 50,
            maxHeight: 240,
            overflowY: "auto",
            margin: 0,
            padding: 4,
            listStyle: "none",
            background: "#fff",
            color: "#111",
            border: "1px solid rgba(0,0,0,.12)",
            borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,.12)",
          }}
        >
          {matches.map((c, i) => (
            <li
              key={c}
              data-i={i}
              role="option"
              aria-selected={c === value}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c);
              }}
              onMouseEnter={() => setActive(i)}
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                cursor: "pointer",
                background: i === active ? "rgba(0,0,0,.06)" : "transparent",
                fontWeight: c === value ? 700 : 400,
              }}
            >
              {c}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
