import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Relative asset URLs, so the built app works at "/" or under any path
  // such as "/detect/" behind a reverse proxy.
  base: "./",
  server: { port: 5173 },
  test: { include: ["tests/**/*.test.ts"] },
});
