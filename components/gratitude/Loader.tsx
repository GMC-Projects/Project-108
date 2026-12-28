"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { gate, type CriticalFile } from "./gate";

/**
 * What is on screen while /gratitude's first scene frame is on its way (step 5b): a maroon
 * ground, one line of words, and a thin gold line with a small light at its end. It is in the
 * page's first HTML and moves by CSS alone; gate.ts, written in beside it, runs the rest.
 * The page itself is `children`, inert until the hand-off. The poster stands over the canvas
 * (and under the page's words) when the scene is late, or cannot be drawn at all.
 */

/* What gate.ts fills in, often before React takes over the HTML (on a slow line, seconds before):
   said to be HTML of its own, or React finds something it did not put there and makes the whole
   page again. */
const FILLED = { dangerouslySetInnerHTML: { __html: "" }, suppressHydrationWarning: true };

type Gated = HTMLElement & { gate?: () => void };

export default function Loader({
  critical,
  font,
  children,
}: {
  critical: CriticalFile[];
  /** The class that sets Cormorant Garamond Light (page.tsx). */
  font: string;
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    const el = document.querySelector<Gated>(".gr-loader");
    if (!el) return;
    // (Already running, from the first HTML. On a visit from inside the site, it starts here.)
    el.gate ??= gate(critical, performance.now());
    return () => {
      el.gate?.();
      delete el.gate;
    };
  }, [critical]);

  return (
    <>
      <div className="gr-loader" suppressHydrationWarning>
        {/* PLACEHOLDER WORDS: "the night's date and place", until the official text comes.
            (The river is not named: which spelling is right is undecided.) */}
        <p className={`gr-loader__words ${font}`}>The night of 1 November 2026, Gelephu</p>
        <div className="gr-loader__line" aria-hidden="true">
          <span className="gr-loader__fill" data-line="fill" suppressHydrationWarning />
          <span className="gr-loader__tip" data-line="tip" suppressHydrationWarning>
            <i />
          </span>
        </div>
      </div>
      <p className="gr-status gr-sr" role="status" aria-live="polite" {...FILLED} />
      <noscript>
        <style>{".gr-loader{display:none}"}</style>
      </noscript>
      <div className="gr-behind" suppressHydrationWarning>
        {/* (Run by the browser as it reads the HTML. React never runs a script it adds itself,
            and says so in development unless it is told that this is only text.) */}
        <script
          type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `document.querySelector(".gr-loader").gate=(${gate.toString()})(${JSON.stringify(critical)},0)`,
          }}
        />
        {children}
      </div>
      <div className="gr-poster" aria-hidden="true" {...FILLED} />
    </>
  );
}
