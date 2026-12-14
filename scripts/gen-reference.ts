/** Writes supabase/reference/roles.sql from the app's permission table. */
import { mkdirSync, writeFileSync } from "node:fs";
import { referenceSql } from "../src/lib/auth/reference-sql";

mkdirSync("supabase/reference", { recursive: true });
writeFileSync("supabase/reference/roles.sql", referenceSql());
console.log("Wrote supabase/reference/roles.sql");
