import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

process.env.NODE_ENV = "test";

const backendTestEnvPath = path.resolve(import.meta.dirname, "../../../.env.test");
if (fs.existsSync(backendTestEnvPath)) {
    dotenv.config({ path: backendTestEnvPath, override: true, quiet: true });
}
