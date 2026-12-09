"use client";

import { useState } from "react";
import { cutPage } from "./stage/glide";

/** Opens the full inscription; the names themselves are server-rendered. */
export default function InscriptionToggle({ count }: { count: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      className="gr-btn gr-more"
      aria-controls="gr-inscription"
      aria-expanded={open}
      onClick={(e) => {
        // Showing fewer takes the names away from above the button: the page
        // is cut (not glided) so the button stays where it was on the
        // screen, as if nothing had scrolled; a glide would be a scroll the
        // reader did not ask for. Showing all adds names below where the
        // reader is, so nothing moves (stage/glide.ts).
        const btn = e.currentTarget;
        const was = btn.getBoundingClientRect().top;
        document
          .getElementById("gr-inscription")
          ?.classList.toggle("is-clipped", open);
        if (open) {
          const moved = btn.getBoundingClientRect().top - was;
          if (Math.abs(moved) >= 1) cutPage(window.scrollY + moved);
        }
        setOpen(!open);
      }}
    >
      {open ? "Show fewer" : `Show all ${count} names`}
    </button>
  );
}
