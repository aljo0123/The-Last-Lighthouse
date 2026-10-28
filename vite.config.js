import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset URLs so the production build can be served from any
  // directory (portals host the game inside a nested path, not at the root).
  base: "./"
});
