import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Side = "left" | "right" | "top" | "bottom";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Accessible name; also shown as a tooltip on hover/focus devices. */
  label: string;
  children: ReactNode;
  tooltipSide?: Side;
  /** Skip the hover tooltip, e.g. inside a scrolling panel where it would be clipped. */
  hideTooltip?: boolean;
  pressed?: boolean;
}

const tooltipPosition: Record<Side, string> = {
  left: "right-full mr-3 top-1/2 -translate-y-1/2",
  right: "left-full ml-3 top-1/2 -translate-y-1/2",
  top: "bottom-full mb-3 left-1/2 -translate-x-1/2",
  bottom: "top-full mt-3 left-1/2 -translate-x-1/2",
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, children, tooltipSide = "left", hideTooltip = false, pressed, className, type = "button", ...props },
  ref,
) {
  return (
    <span className="group relative inline-flex">
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={pressed}
        className={cn(
          "inline-flex size-11 items-center justify-center rounded-xl text-mist/85 transition",
          "hover:bg-white/[0.07] hover:text-teal-soft active:scale-95",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70",
          "disabled:pointer-events-none disabled:opacity-40",
          pressed && "bg-teal/15 text-teal-soft",
          className,
        )}
        {...props}
      >
        {children}
      </button>
      {!hideTooltip && (
        <span
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-white/10 bg-midnight/95 px-2.5 py-1.5 text-xs text-mist opacity-0 shadow-glass transition-opacity duration-150",
            "[@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100",
            tooltipPosition[tooltipSide],
          )}
        >
          {label}
        </span>
      )}
    </span>
  );
});
