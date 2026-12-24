import { cn } from "@/lib/cn";

/** Intrinsic sizes of the generated SVGs in /public/brand (see scripts/generate-assets.mjs). */
const LOCKUP = { width: 529, height: 160 } as const;
const WORDMARK = { width: 335, height: 62 } as const;

interface LogoProps {
  /** Rendered height in pixels; width follows the artwork's proportions. */
  height?: number;
  className?: string;
  /** `lockup` = symbol + wordmark, `wordmark` = ZARTH lettering only. */
  variant?: "lockup" | "wordmark";
  /** Which artwork to use: `dark` is for dark backgrounds (the app default). */
  theme?: "dark" | "light";
}

/** The ZARTH logo. Exposes the brand name to assistive tech; the artwork is a vector image. */
export function Logo({ height = 28, className, variant = "lockup", theme = "dark" }: LogoProps) {
  const base = variant === "lockup" ? LOCKUP : WORDMARK;
  const width = Math.round((height * base.width) / base.height);
  const file = variant === "lockup" ? "zarth-logo" : "zarth-wordmark";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/brand/${file}-${theme}.svg`}
      width={width}
      height={height}
      alt="ZARTH"
      draggable={false}
      className={cn("select-none", className)}
    />
  );
}
