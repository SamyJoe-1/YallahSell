import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind class strings so caller overrides win. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
