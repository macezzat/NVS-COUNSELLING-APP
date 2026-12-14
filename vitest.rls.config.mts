import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Access-rule tests against the DEVELOPMENT Supabase project (.env.development.local).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/rls/**/*.test.ts"], testTimeout: 30_000, fileParallelism: false },
});
