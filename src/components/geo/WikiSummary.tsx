"use client";

import { useEffect, useState } from "react";

interface Summary {
  extract: string;
  url: string;
  image?: { src: string; width: number; height: number };
}

const memory = new Map<string, Summary | null>();

type State = { status: "loading" } | { status: "done"; summary: Summary | null } | { status: "error" };

/** Progressive "About" text from Wikipedia, with graceful handling when there is none. */
export function WikiSummary({ title, alt }: { title: string; alt?: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const key = `${title}|${alt ?? ""}`;
    const cached = memory.get(key);
    if (cached !== undefined) return setState({ status: "done", summary: cached });

    const abort = new AbortController();
    setState({ status: "loading" });
    const params = new URLSearchParams({ title, ...(alt ? { alt } : {}) });
    fetch(`/api/wiki?${params}`, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const { summary } = (await res.json()) as { summary: Summary | null };
        memory.set(key, summary);
        setState({ status: "done", summary });
      })
      .catch(() => {
        if (!abort.signal.aborted) setState({ status: "error" });
      });
    return () => abort.abort();
  }, [title, alt]);

  if (state.status === "loading") {
    return (
      <div aria-hidden="true" className="mt-3 grid gap-2 px-1">
        <span className="h-3 w-full animate-pulse rounded bg-white/[0.07]" />
        <span className="h-3 w-11/12 animate-pulse rounded bg-white/[0.06]" />
        <span className="h-3 w-3/5 animate-pulse rounded bg-white/[0.05]" />
      </div>
    );
  }
  if (state.status === "error" || !state.summary) {
    return <p className="mt-3 px-1 text-xs text-fog">{state.status === "error" ? "Description unavailable right now." : "No description available for this place."}</p>;
  }

  const { summary } = state;
  return (
    <div className="mt-3 px-1">
      {summary.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={summary.image.src}
          alt=""
          width={summary.image.width}
          height={summary.image.height}
          loading="lazy"
          onError={(e) => (e.currentTarget.style.display = "none")}
          className="mb-3 h-36 w-full rounded-xl border border-white/10 bg-white/[0.03] object-cover"
        />
      )}
      <p className="text-sm leading-relaxed text-mist/90">{summary.extract}</p>
      <p className="mt-1.5 text-[11px] text-fog">
        <a href={summary.url} target="_blank" rel="noopener noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-mist">
          Read on Wikipedia
        </a>{" "}
        · CC BY-SA 4.0
      </p>
    </div>
  );
}
