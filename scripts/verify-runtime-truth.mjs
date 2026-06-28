import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const CHECKS = [
  {
    label: "main dist",
    source: path.join(ROOT, "dist"),
    target: path.join(ROOT, "release", "win-unpacked", "resources", "app", "dist"),
  },
  {
    label: "main electron",
    source: path.join(ROOT, "electron"),
    target: path.join(ROOT, "release", "win-unpacked", "resources", "app", "electron"),
  },
  {
    label: "editor dist",
    source: path.join(ROOT, "dist"),
    target: path.join(ROOT, "release", "学校数据与算法编辑工具-win-unpacked", "resources", "app", "dist"),
  },
  {
    label: "editor electron",
    source: path.join(ROOT, "electron"),
    target: path.join(ROOT, "release", "学校数据与算法编辑工具-win-unpacked", "resources", "app", "electron"),
  },
];

async function walkFiles(baseDir) {
  const out = [];
  async function walk(currentDir) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const absPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(absPath);
        continue;
      }
      out.push(path.relative(baseDir, absPath));
    }
  }
  await walk(baseDir);
  out.sort();
  return out;
}

async function hashFile(filePath) {
  const content = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(content).digest("hex");
}

async function compareDirectoryPair(label, sourceDir, targetDir) {
  const [sourceFiles, targetFiles] = await Promise.all([walkFiles(sourceDir), walkFiles(targetDir)]);

  if (sourceFiles.join("\n") !== targetFiles.join("\n")) {
    throw new Error(`${label}: file list mismatch`);
  }

  for (const relPath of sourceFiles) {
    const [sourceHash, targetHash] = await Promise.all([
      hashFile(path.join(sourceDir, relPath)),
      hashFile(path.join(targetDir, relPath)),
    ]);
    if (sourceHash !== targetHash) {
      throw new Error(`${label}: content mismatch at ${relPath}`);
    }
  }
}

async function main() {
  for (const check of CHECKS) {
    await compareDirectoryPair(check.label, check.source, check.target);
  }
  console.log("Runtime truth verification passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
