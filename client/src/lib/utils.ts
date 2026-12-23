import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
/** 1,234,567 as "1.23M", the way the game writes big numbers. */
export const compact = (n: number) => (n < 999.5e12 ? compactFormat.format(n) : `${compactFormat.format(n / 1e15)}q`);
export const full = (n: number) => Math.round(n).toLocaleString("en-US");

/** Reads "12,500", "12.5k", "1.2m" or "3b". Null when it isn't a number. */
export function readNumber(text: string): number | null {
  const match = text.trim().replace(/[,\s]/g, "").match(/^(\d*\.?\d+|\d+\.)([kmb])?$/i);
  if (!match) return text.trim() === "" ? 0 : null;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase() as "k"] ?? 1;
  return Math.round(Number(match[1]) * scale * 1000) / 1000;
}

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

export const clock = (date: Date) => date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const weekday = (date: Date, style: "short" | "long" = "long") => date.toLocaleDateString(undefined, { weekday: style });
export const initials = (name: string) => [...name.trim()].slice(0, 2).join("").toUpperCase() || "?";
