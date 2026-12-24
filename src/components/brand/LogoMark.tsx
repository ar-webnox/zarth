import { cn } from "@/lib/cn";

interface LogoMarkProps {
  size?: number;
  className?: string;
}

/** The ZARTH symbol (dark-background version), served from /brand. */
export function LogoMark({ size = 32, className }: LogoMarkProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/zarth-symbol-dark.svg"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn("select-none", className)}
    />
  );
}
