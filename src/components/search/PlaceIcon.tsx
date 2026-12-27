import { Building2, Earth, Globe, Home, Landmark, MapPin, Mountain, Route, TreePalm, Waves, type LucideIcon } from "lucide-react";
import type { PlaceKind } from "@/lib/geocoding/types";
import { cn } from "@/lib/cn";

const ICONS: Record<PlaceKind, LucideIcon> = {
  country: Globe,
  region: Globe,
  city: Building2,
  town: Building2,
  village: Home,
  district: Building2,
  landmark: Landmark,
  natural: Mountain,
  water: Waves,
  mountain: Mountain,
  river: Waves,
  lake: Waves,
  island: TreePalm,
  continent: Earth,
  address: Route,
  pin: MapPin,
  place: MapPin,
};

export function PlaceIcon({ kind, className }: { kind: PlaceKind; className?: string }) {
  const Icon = ICONS[kind];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04]",
        kind === "pin" ? "text-gold-soft" : "text-teal-soft",
        className,
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  );
}
