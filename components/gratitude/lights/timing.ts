/* The lights' timing, defined once: CROWD_VERT (shaders/crowd.ts) writes these into its
   GLSL (`const float JOINF = ${JOINF};`), and the camera (camera/rig.ts) follows the first
   light by them. As numbers they print as they were written in both: 0.18, 0.7, 0.07. */

// Of each light's way down (e): drawn in to the mandala's centre (to JOINF),
// out along the river of light to the foundation (to FL), then wound up the
// chorten's own surface.
export const JOINF = 0.18;
export const FL = 0.7;
// Of uGather, the camera's move round to the person's side before any rise.
export const PAN = 0.07;
