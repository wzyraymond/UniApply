import { app, BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerEditorIpc } from "./editor-backend.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const APP_NAME = "UniApply";

app.disableHardwareAcceleration();
app.setName(APP_NAME);
registerEditorIpc(ipcMain);

function resolveAppIcon() {
  return isDev
    ? path.join(__dirname, "..", "public", "app-icon.png")
    : path.join(__dirname, "..", "dist", "app-icon.png");
}

function createEditorWindow() {
  const window = new BrowserWindow({
    width: 1560,
    height: 980,
    minWidth: 1280,
    minHeight: 820,
    autoHideMenuBar: true,
    backgroundColor: "#0d1219",
    title: `${APP_NAME} Data Studio`,
    icon: resolveAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, "editor-preload.mjs"),
      contextIsolation: false,
      nodeIntegration: true,
    },
  });

  if (isDev) {
    window.loadURL(new URL("editor.html", process.env.VITE_DEV_SERVER_URL).toString());
  } else {
    window.loadFile(path.join(__dirname, "..", "dist", "editor.html"));
  }
}

app.whenReady().then(() => {
  createEditorWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createEditorWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
