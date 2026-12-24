import { cn } from "@/lib/cn";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}

/** Accessible toggle row (role="switch"). */
export function Switch({ checked, onChange, label, description }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-4 rounded-xl px-3 py-3 text-left transition hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-mist">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-snug text-fog">{description}</span>}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full border transition-colors",
          checked ? "border-teal/60 bg-teal/30" : "border-white/15 bg-white/[0.06]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full transition-all",
            checked ? "left-[1.1rem] bg-teal-soft shadow-[0_0_10px_rgba(47,211,195,0.6)]" : "left-0.5 bg-fog",
          )}
        />
      </span>
    </button>
  );
}
