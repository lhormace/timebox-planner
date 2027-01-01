import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "supabase/tests/*.test.ts"],
    // Screen tests opt into a DOM with `// @vitest-environment happy-dom`.
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    // Dates follow the local time zone, so fix it for the same results anywhere.
    env: { TZ: "Asia/Tokyo" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/lib/testFixtures.ts", "src/components/ui/**"],
      reporter: ["text", "html"],
      thresholds: {
        // The calculation and data layers are what the unit tests are for.
        "src/{lib,store}/**": { statements: 90, branches: 80, functions: 90, lines: 90 },
      },
    },
  },
});
