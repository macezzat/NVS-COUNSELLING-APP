import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// DEV_LOGIN_PASSWORD for the test that tries a direct sign-in by a closed account.
config({ path: ".env.development.local", quiet: true });

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

/**
 * End-to-end tests use the development sign-in (invented users from `npm run db:seed`),
 * so they run against `next dev`, which reads .env.development.local.
 * One worker: some tests change shared staff records.
 */
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: BASE },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: `${BASE}/en/sign-in`,
    env: { BETTER_AUTH_URL: BASE },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
