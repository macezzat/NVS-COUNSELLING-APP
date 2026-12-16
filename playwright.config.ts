import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// Development Supabase project and DEV_LOGIN_PASSWORD (invented test staff).
config({ path: ".env.development.local", quiet: true });

// Tests create, change and close staff records: development project only, never the pilot.
const PILOT_PROJECT_REF = "tudrgzthchkaeekevvbu";
if ((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes(PILOT_PROJECT_REF) || process.env.DEV_LOGIN !== "true") {
  throw new Error("End-to-end tests run only against the development Supabase project (.env.development.local).");
}

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

/**
 * End-to-end tests use the development sign-in (invented test staff on the dev Supabase project),
 * so they run against `next dev`, which reads .env.development.local.
 * One worker: some tests change shared staff records.
 */
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  timeout: 90_000,
  // The dev server compiles each page on its first visit, which can take several seconds.
  expect: { timeout: 20_000 },
  use: { baseURL: BASE },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `${BASE}/en/sign-in`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
