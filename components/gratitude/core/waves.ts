/* What arrives after the opening, and in what order: the one table of which file belongs
   to which wave (step 5a-2). What the opening's first frame needs is not here:
   core/assets.ts loadValley and loadOpeningModels, which that frame waits for alone.

   By today's chapters. The new stage table (step 8) remaps it here and nowhere else:
   `from` and `to` are the first and last chapters a wave is drawn in, in page order.
   How each part is built, once its files are in, is in chortenScene.ts (`parts`);
   how the waves are run, core/stream.ts. */
import type { Chapter } from "../stage/controller";

export type PartId = "fineGround" | "closeGround" | "figures" | "meadow" | "mandala" | "chortens";
export type Wave = {
  id: string;
  from: Chapter;
  to: Chapter;
  /** Each part's files, under public/gratitude (small: a phone's). */
  parts: Partial<Record<PartId, (small: boolean) => string[]>>;
};

export const WAVES: Wave[] = [
  {
    // The gathering the camera comes down among: its people, the grass and flowers round
    // them (and round CHORTEN's site), and the ground's detail within nine units.
    id: "people",
    from: "timeline",
    to: "many",
    parts: {
      figures: () => ["figure.glb", "figure-far.glb", "figure-distant.glb"],
      closeGround: () => ["textures/ground_detail.jpg"],
      meadow: (small) => [small ? "grass-patches-mobile.glb" : "grass-patches.glb"],
    },
  },
  {
    // The ground's finer relief. From the opening's height it changes nothing that shows,
    // and on the way down only its shades, by a few levels
    // (scripts/gratitude-check/load/critical.mjs): till it comes each map is one pixel of
    // its own mean (FLAT, world/terrain.ts). After the people, though both are for the way
    // down: it is three times their size, and they are what is looked at.
    id: "ground",
    from: "timeline",
    to: "many",
    parts: { fineGround: () => ["ground/meadow-damp-nor.webp", "ground/dirt-rock-nor.webp", "ground/bank-grain.webp"] },
  },
  {
    // The picture whose lines the lights trace in the sky.
    id: "mandala",
    from: "raise",
    to: "raise",
    parts: { mandala: () => ["../assets/Mandala.webp"] },
  },
  {
    // CHORTEN's stone, its neighbours' and the row's.
    id: "chortens",
    from: "many",
    to: "many",
    parts: {
      chortens: (small) => [
        small ? "chorten-hero-mobile.glb" : "chorten-hero.glb",
        "chorten-hero-mobile.glb",
        small ? "chorten-row-mobile.glb" : "chorten-row.glb",
      ],
    },
  },
];
