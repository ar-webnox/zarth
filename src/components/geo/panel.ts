/** Shared placement for the floating information panels: left card on desktop, bottom sheet on phones. */
export const INFO_PANEL_CLASS =
  "glass absolute inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 max-h-[min(60dvh,calc(100dvh-10.5rem))] animate-sheet-in overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl p-3 sm:inset-x-auto sm:bottom-auto sm:left-5 sm:top-[5.5rem] sm:max-h-[calc(100dvh-12rem)] sm:w-[24rem]";

export const CHIP_CLASS =
  "rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-mist transition hover:border-teal/40 hover:bg-teal/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70";
