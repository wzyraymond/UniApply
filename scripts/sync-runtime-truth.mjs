import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const DIST_DIR = path.join(ROOT, "dist");
const ELECTRON_DIR = path.join(ROOT, "electron");

const RUNTIME_APP_DIRS = [
  path.join(ROOT, "release", "win-unpacked", "resources", "app"),
  path.join(ROOT, "release", "学校数据与算法编辑工具-win-unpacked", "resources", "app"),
];

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function syncDir(sourceDir, destinationDir) {
  if (await exists(destinationDir)) {
    await fs.rm(destinationDir, { recursive: true, force: true });
  }
  await fs.cp(sourceDir, destinationDir, { recursive: true, force: true });
}

async function main() {
  for (const appDir of RUNTIME_APP_DIRS) {
    await fs.mkdir(appDir, { recursive: true });
    await syncDir(DIST_DIR, path.join(appDir, "dist"));
    await syncDir(ELECTRON_DIR, path.join(appDir, "electron"));
  }

  const editorPackageJson = {
    name: "world-university-data-editor",
    version: "0.0.0",
    type: "module",
    main: "electron/editor-main.mjs",
  };

  await fs.copyFile(
    path.join(ROOT, "package.json"),
    path.join(RUNTIME_APP_DIRS[0], "package.json"),
  );
  await fs.writeFile(
    path.join(RUNTIME_APP_DIRS[1], "package.json"),
    `${JSON.stringify(editorPackageJson, null, 2)}\n`,
    "utf8",
  );

  console.log("Runtime truth synced to release runtimes.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
