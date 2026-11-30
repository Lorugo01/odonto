/**
 * Recria o banco de teste do zero (todas as migrações, sem seed) antes da
 * suíte. Nunca toca o banco de desenvolvimento: o nome precisa terminar em _test.
 */
import { execSync } from "child_process";
import { join } from "path";
import { assertTestDb, testDatabaseUrl } from "./helpers";

const url = testDatabaseUrl();
assertTestDb(url);
execSync("npx prisma migrate reset --force --skip-seed --skip-generate", {
  cwd: join(__dirname, ".."),
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
});
