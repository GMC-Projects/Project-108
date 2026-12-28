import { statSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import localFont from "next/font/local";
import HomeLink from "@/components/ui/HomeLink";
import SmoothScroll from "@/components/SmoothScroll";
import GratitudeStory from "@/components/gratitude/GratitudeStory";
import InscriptionToggle from "@/components/gratitude/InscriptionToggle";
import Loader from "@/components/gratitude/Loader";
import type { CriticalFile } from "@/components/gratitude/gate";
import { getContributors } from "@/lib/gratitude";
import { ATTRIBUTION } from "@/components/gratitude/valley/site";

// scroll.css for .home-link; gratitude.css for everything else.
import "../scroll.css";
import "./gratitude.css";

/**
 * /gratitude — the story of 1 November, and thanks to the contributors.
 *
 * A scroll story over a particle chorten (GratitudeStory), then every name as
 * one inscription. The inscription is rendered here, on the server, so all
 * names are in the HTML for search engines and the browser's own find.
 *
 * noindex while the names are samples. Lift it, and add the canonical, once
 * lib/gratitude.ts reads the real contribution table.
 */
export const metadata: Metadata = {
  title: "With gratitude — Project 108",
  description:
    "On 1 November 2026, 108 Jangchub Chortens were raised in Gelephu in a single day. The story of that day, and thanks to every contributor who made it possible.",
  robots: { index: false, follow: false },
};

/* The loader's one line, in its own copy of Cormorant Garamond Light (Latin letters; SIL Open Font
   License), served with the page and asked for by the HTML itself. (globals.css imports the
   site's fonts from Google, but that import is dropped from the production build, so without
   this the line is in Georgia.) A file and not next/font/google, which would register it under
   the site's own name for it and so change the type of everything else on this page. "block":
   the words are fading in anyway, and are better a moment late than changing face as they do. */
const loaderFont = localFont({
  src: "../../components/gratitude/loader-cormorant-light.woff2",
  weight: "300",
  display: "block",
});

/* What the first scene frame waits for (core/assets.ts, loadValley and loadOpeningModels, and
   the decoders those need), for the loader's line: change it with them. A file listed that is
   not fetched would hold the line short of its end; scripts/gratitude-check/load/loader.mjs
   compares the two. Sizes are read from the files as the page is built. */
const CRITICAL: [file: string, on?: CriticalFile["on"]][] = [
  ["valley.glb"],
  ["plants.bin"],
  ["ground-shade.webp"],
  ["ground/grain-0.webp"],
  ["ground/grain-1.webp"],
  ["ground/moss-gravel-nor.webp"],
  ["ground/gravel-colour.webp"],
  ["ground/water-nor.webp"],
  ["plants-grain.webp"],
  ["plants-normal.webp"],
  ["plants-cover.webp"],
  ["river.webp"],
  ["bank.webp"],
  ["bank-shade.webp"],
  ["draco/draco_wasm_wrapper.js"],
  ["draco/draco_decoder.wasm"],
  ["mountains-mobile.glb", "phone"],
  ["mountains.glb", "desktop"],
  ["spotlight.glb"],
  ["plinth.glb"],
  ["basis/basis_transcoder.js"],
  ["basis/basis_transcoder.wasm"],
];
const critical: CriticalFile[] = CRITICAL.map(([file, on]) => ({
  file,
  bytes: statSync(join(process.cwd(), "public/gratitude", file)).size,
  on,
}));

export default function GratitudePage() {
  const contributors = getContributors();
  const count = contributors.length.toLocaleString("en-GB");

  return (
    <main className="gr-page">
      <Loader critical={critical} font={loaderFont.className}>
        <HomeLink />
        {/* The same eased wheel as the home page, stepped from the story's own
            frame loop (GratitudeStory), so the page has one loop. */}
        <SmoothScroll lerp={0.06} wheelMultiplier={0.7} driven />
        <GratitudeStory contributors={contributors} />

        <section className="gr-record" id="gr-record">
          <div className="gr-record__in">
            <p className="gr-kicker">Every name</p>
            <h2 className="gr-h2">
              Inscribed <em>together</em>.
            </h2>
            <p className="gr-lede">
              The names of all {count} contributors, written as one inscription,
              the way names are carved around a chorten.
            </p>
            <p className="gr-inscription is-clipped" id="gr-inscription">
              {contributors.map((c, i) => (
                <span key={c.n}>
                  <span className={c.name ? undefined : "gr-anon"}>
                    {c.name ?? "an anonymous offering"}
                  </span>
                  {i < contributors.length - 1 && (
                    <span className="gr-sep" aria-hidden="true">
                      ·
                    </span>
                  )}
                </span>
              ))}
            </p>
            <InscriptionToggle count={count} />
            <div className="gr-closing">
              <hr />
              <p>
                May the merit of these offerings reach all beings, in every
                direction.
              </p>
            </div>
            <footer className="gr-foot">
              Gelephu Mindfulness City Authority · 108@gmc.bt · +975 17525480
              <span className="gr-credit">{ATTRIBUTION}</span>
            </footer>
          </div>
        </section>
      </Loader>
    </main>
  );
}
