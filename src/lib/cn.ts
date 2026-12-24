type ClassValue = string | false | null | undefined;

/** Tiny className joiner – avoids a dependency for what we need. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
