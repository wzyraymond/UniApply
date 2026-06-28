import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
  appVersion: process.versions.electron,
  chromeVersion: process.versions.chrome,
  chooseDirectory: () => ipcRenderer.invoke("desktop:choose-directory"),
  ensureArchiveStructure: (selectedPath) =>
    ipcRenderer.invoke("desktop:ensure-archive-structure", selectedPath),
  writeTextFile: (payload) => ipcRenderer.invoke("desktop:write-text-file", payload),
  pickEssayFiles: () => ipcRenderer.invoke("desktop:pick-essay-files"),
  importEssayFile: (payload) => ipcRenderer.invoke("desktop:import-essay-file", payload),
  importEssayBlob: (payload) => ipcRenderer.invoke("desktop:import-essay-blob", payload),
  importResultFile: (payload) => ipcRenderer.invoke("desktop:import-result-file", payload),
  importResultBlob: (payload) => ipcRenderer.invoke("desktop:import-result-blob", payload),
  renameFile: (payload) => ipcRenderer.invoke("desktop:rename-file", payload),
  deleteFile: (payload) => ipcRenderer.invoke("desktop:delete-file", payload),
  exportReportPdf: (payload) => ipcRenderer.invoke("desktop:export-report-pdf", payload),
  loadAiSettings: () => ipcRenderer.invoke("desktop:load-ai-settings"),
  saveAiSettings: (payload) => ipcRenderer.invoke("desktop:save-ai-settings", payload),
  runAiTask: (payload) => ipcRenderer.invoke("desktop:run-ai-task", payload),
});

contextBridge.exposeInMainWorld("editorTool", {
  loadState: () => ipcRenderer.invoke("editor:load-state"),
  previewSchool: (payload) => ipcRenderer.invoke("editor:preview-school", payload),
  saveSchool: (payload) => ipcRenderer.invoke("editor:save-school", payload),
  saveAlgorithms: (payload) => ipcRenderer.invoke("editor:save-algorithms", payload),
  recomputeAll: () => ipcRenderer.invoke("editor:recompute-all"),
});
