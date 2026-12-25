import type { NextConfig } from "next";
import path from "path";

// Read from env so dev can disable the prefix (see .env.development) while production keeps /108.
const envBasePath = process.env.BASE_PATH;
const basePath = envBasePath !== undefined ? envBasePath : "/108";

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
  },
  async headers() {
    return [
      // Every path but the files under public/gratitude/: nothing is kept, so nobody sees a stale
      // page after a deploy. They are left out here rather than overridden below, because a later
      // rule replaces only the headers it names, and Pragma and Expires would stay. (The dot in
      // "gratitude/." keeps the bare address /gratitude/, a redirect, in this rule.)
      {
        source: "/((?!gratitude/.).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate",
          },
          { key: "Pragma", value: "no-cache" },
          { key: "Expires", value: "0" },
        ],
      },
      // The scene's files (step 5c): the browser keeps them, but asks before each use, so a deploy
      // is seen at once and an unchanged file costs a 304. No max-age: their names have no hashes.
      // (+, not *: * would also match the page, /gratitude.)
      {
        source: "/gratitude/:path+",
        headers: [{ key: "Cache-Control", value: "public, no-cache" }],
      },
    ];
  },
};

export default nextConfig;
