import { app, BrowserWindow, dialog, ipcMain, session } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAiSettings, runAiTask, saveAiSettings } from "./ai.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const APP_NAME = "UniApply";
const OSM_TILE_USER_AGENT = `${APP_NAME}/${app.getVersion()} (Electron ${process.versions.electron}; desktop map tiles)`;
const AI_SETTINGS_FILE = path.join(app.getPath("userData"), "ai-settings.json");

app.setName(APP_NAME);

function resolveAppIcon() {
  return isDev
    ? path.join(__dirname, "..", "public", "app-icon.png")
    : path.join(__dirname, "..", "dist", "app-icon.png");
}

function configureTileRequestHeaders() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: ["https://tile.openstreetmap.org/*"],
    },
    (details, callback) => {
      callback({
        requestHeaders: {
          ...details.requestHeaders,
          "User-Agent": OSM_TILE_USER_AGENT,
        },
      });
    },
  );
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1200,
    minHeight: 760,
    backgroundColor: "#0f1115",
    autoHideMenuBar: true,
    title: `${APP_NAME} · University Application Planner`,
    icon: resolveAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

const ARCHIVE_FOLDER_NAME = "大学申请档案";
const ARCHIVE_SUBDIRS = {
  profile: "01_个人背景",
  schools: "02_选校清单",
  timeline: "03_时间线与日历",
  essays: "04_文书材料",
  submissions: "05_提交记录",
  summary: "06_最终总结",
};

function resolveArchiveRoot(selectedPath) {
  const resolved = path.resolve(selectedPath);
  if (path.basename(resolved) === ARCHIVE_FOLDER_NAME) {
    return resolved;
  }
  return path.join(resolved, ARCHIVE_FOLDER_NAME);
}

function sanitizeFileName(name) {
  return String(name ?? "")
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
}

function toBufferFromPayload(data) {
  if (data instanceof ArrayBuffer) {
    return Buffer.from(new Uint8Array(data));
  }
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  if (Array.isArray(data)) {
    return Buffer.from(data);
  }
  if (typeof data === "string" && data.trim()) {
    return Buffer.from(data, "base64");
  }
  return null;
}

async function ensureArchiveStructure(selectedPath) {
  const rootPath = resolveArchiveRoot(selectedPath);
  await fs.mkdir(rootPath, { recursive: true });

  const directories = {};
  for (const [key, dirName] of Object.entries(ARCHIVE_SUBDIRS)) {
    const absPath = path.join(rootPath, dirName);
    await fs.mkdir(absPath, { recursive: true });
    directories[key] = absPath;
  }
  const resultScreenshotsPath = path.join(directories.summary, "录取截图");
  await fs.mkdir(resultScreenshotsPath, { recursive: true });

  return {
    rootPath,
    directories,
  };
}

async function createPdfFromHtml(html, targetPath) {
  const win = new BrowserWindow({
    show: false,
    width: 1120,
    height: 1500,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  try {
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    await win.loadURL(dataUrl);
    const pdfBuffer = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: "A4",
      marginsType: 1,
    });
    await fs.writeFile(targetPath, pdfBuffer);
  } finally {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}

ipcMain.handle("desktop:choose-directory", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  return { canceled: false, path: result.filePaths[0] };
});

ipcMain.handle("desktop:ensure-archive-structure", async (_event, selectedPath) => {
  if (typeof selectedPath !== "string" || !selectedPath.trim()) {
    throw new Error("selectedPath is required");
  }
  return ensureArchiveStructure(selectedPath);
});

ipcMain.handle("desktop:write-text-file", async (_event, payload) => {
  const filePath = typeof payload?.filePath === "string" ? payload.filePath : "";
  const content = typeof payload?.content === "string" ? payload.content : "";
  if (!filePath.trim()) {
    throw new Error("filePath is required");
  }
  const absPath = path.resolve(filePath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, content, "utf8");
  return { ok: true, filePath: absPath };
});

ipcMain.handle("desktop:pick-essay-files", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Essay Files", extensions: ["docx", "txt", "pdf"] },
      { name: "All Files", extensions: ["*"] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, files: [] };
  }
  const files = result.filePaths.map((sourcePath) => ({
    sourcePath,
    fileName: path.basename(sourcePath),
  }));
  return { canceled: false, files };
});

ipcMain.handle("desktop:import-essay-file", async (_event, payload) => {
  const rootPath = typeof payload?.rootPath === "string" ? payload.rootPath : "";
  const sourcePath = typeof payload?.sourcePath === "string" ? payload.sourcePath : "";
  const targetFileName = typeof payload?.targetFileName === "string" ? payload.targetFileName : "";
  if (!rootPath.trim() || !sourcePath.trim()) {
    throw new Error("rootPath and sourcePath are required");
  }

  const archive = await ensureArchiveStructure(rootPath);
  const cleanName =
    sanitizeFileName(targetFileName) || sanitizeFileName(path.basename(sourcePath)) || "essay_file";
  const destinationPath = path.join(archive.directories.essays, cleanName);
  await fs.copyFile(path.resolve(sourcePath), destinationPath);

  return {
    storedPath: destinationPath,
    fileName: path.basename(destinationPath),
  };
});

ipcMain.handle("desktop:import-essay-blob", async (_event, payload) => {
  const rootPath = typeof payload?.rootPath === "string" ? payload.rootPath : "";
  const sourceFileName =
    typeof payload?.sourceFileName === "string" ? payload.sourceFileName : "essay_file";
  const targetFileName = typeof payload?.targetFileName === "string" ? payload.targetFileName : "";
  const binary = toBufferFromPayload(payload?.data);
  if (!rootPath.trim() || !binary || binary.byteLength === 0) {
    throw new Error("rootPath and binary data are required");
  }

  const archive = await ensureArchiveStructure(rootPath);
  const cleanName =
    sanitizeFileName(targetFileName) || sanitizeFileName(sourceFileName) || "essay_file";
  const destinationPath = path.join(archive.directories.essays, cleanName);
  await fs.writeFile(destinationPath, binary);

  return {
    storedPath: destinationPath,
    fileName: path.basename(destinationPath),
  };
});

ipcMain.handle("desktop:import-result-file", async (_event, payload) => {
  const rootPath = typeof payload?.rootPath === "string" ? payload.rootPath : "";
  const sourcePath = typeof payload?.sourcePath === "string" ? payload.sourcePath : "";
  const targetFileName = typeof payload?.targetFileName === "string" ? payload.targetFileName : "";
  if (!rootPath.trim() || !sourcePath.trim()) {
    throw new Error("rootPath and sourcePath are required");
  }

  const archive = await ensureArchiveStructure(rootPath);
  const cleanName =
    sanitizeFileName(targetFileName) || sanitizeFileName(path.basename(sourcePath)) || "result_file";
  const destinationDir = path.join(archive.directories.summary, "录取截图");
  await fs.mkdir(destinationDir, { recursive: true });
  const destinationPath = path.join(destinationDir, cleanName);
  await fs.copyFile(path.resolve(sourcePath), destinationPath);

  return {
    storedPath: destinationPath,
    fileName: path.basename(destinationPath),
  };
});

ipcMain.handle("desktop:import-result-blob", async (_event, payload) => {
  const rootPath = typeof payload?.rootPath === "string" ? payload.rootPath : "";
  const sourceFileName =
    typeof payload?.sourceFileName === "string" ? payload.sourceFileName : "result_file";
  const targetFileName = typeof payload?.targetFileName === "string" ? payload.targetFileName : "";
  const binary = toBufferFromPayload(payload?.data);
  if (!rootPath.trim() || !binary || binary.byteLength === 0) {
    throw new Error("rootPath and binary data are required");
  }

  const archive = await ensureArchiveStructure(rootPath);
  const cleanName =
    sanitizeFileName(targetFileName) || sanitizeFileName(sourceFileName) || "result_file";
  const destinationDir = path.join(archive.directories.summary, "录取截图");
  await fs.mkdir(destinationDir, { recursive: true });
  const destinationPath = path.join(destinationDir, cleanName);
  await fs.writeFile(destinationPath, binary);

  return {
    storedPath: destinationPath,
    fileName: path.basename(destinationPath),
  };
});

ipcMain.handle("desktop:rename-file", async (_event, payload) => {
  const filePath = typeof payload?.filePath === "string" ? payload.filePath : "";
  const newName = typeof payload?.newName === "string" ? payload.newName : "";
  if (!filePath.trim() || !newName.trim()) {
    throw new Error("filePath and newName are required");
  }
  const absPath = path.resolve(filePath);
  const cleanName = sanitizeFileName(newName);
  if (!cleanName) {
    throw new Error("newName is invalid");
  }
  const nextPath = path.join(path.dirname(absPath), cleanName);
  await fs.rename(absPath, nextPath);
  return { filePath: nextPath, fileName: path.basename(nextPath) };
});

ipcMain.handle("desktop:delete-file", async (_event, payload) => {
  const filePath = typeof payload?.filePath === "string" ? payload.filePath : "";
  if (!filePath.trim()) {
    throw new Error("filePath is required");
  }
  const absPath = path.resolve(filePath);
  try {
    await fs.unlink(absPath);
    return { ok: true, deleted: true };
  } catch (error) {
    const code =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : undefined;
    if (code === "ENOENT") {
      return { ok: true, deleted: false };
    }
    throw error;
  }
});

ipcMain.handle("desktop:export-report-pdf", async (_event, payload) => {
  const html = typeof payload?.html === "string" ? payload.html : "";
  const defaultDir = typeof payload?.defaultDir === "string" ? payload.defaultDir : app.getPath("documents");
  const defaultFileName =
    typeof payload?.defaultFileName === "string" && payload.defaultFileName.trim()
      ? payload.defaultFileName.trim()
      : "大学申请档案总览.pdf";
  if (!html.trim()) {
    throw new Error("html is required");
  }

  const saveResult = await dialog.showSaveDialog({
    title: "导出申请档案 PDF",
    defaultPath: path.join(defaultDir, sanitizeFileName(defaultFileName) || "大学申请档案总览.pdf"),
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (saveResult.canceled || !saveResult.filePath) {
    return { canceled: true };
  }

  await createPdfFromHtml(html, saveResult.filePath);
  return { canceled: false, filePath: saveResult.filePath };
});

ipcMain.handle("desktop:load-ai-settings", async () => {
  return loadAiSettings(AI_SETTINGS_FILE);
});

ipcMain.handle("desktop:save-ai-settings", async (_event, payload) => {
  return saveAiSettings(AI_SETTINGS_FILE, payload);
});

ipcMain.handle("desktop:run-ai-task", async (_event, payload) => {
  const settings = await loadAiSettings(AI_SETTINGS_FILE);
  return runAiTask(settings, payload);
});

app.whenReady().then(() => {
  configureTileRequestHeaders();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

