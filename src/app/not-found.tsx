import Link from "next/link";
import { LogoMark } from "@/components/brand/LogoMark";

export default function NotFound() {
  return (
    <main className="grid h-dvh place-items-center bg-abyss px-6 text-center">
      <div className="flex flex-col items-center">
        <LogoMark size={72} />
        <h1 className="mt-6 font-display text-3xl font-bold tracking-tight text-mist">This place isn&rsquo;t on the map</h1>
        <p className="mt-2 max-w-sm text-sm text-fog">The page you were looking for doesn&rsquo;t exist. Head back to the globe to keep exploring.</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center rounded-xl border border-teal/40 bg-teal/10 px-5 text-sm font-medium text-teal-soft transition hover:bg-teal/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70"
        >
          Back to the globe
        </Link>
      </div>
    </main>
  );
}
