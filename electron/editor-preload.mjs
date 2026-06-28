import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("editorTool", {
  loadState: () => ipcRenderer.invoke("editor:load-state"),
  previewSchool: (payload) => ipcRenderer.invoke("editor:preview-school", payload),
  saveSchool: (payload) => ipcRenderer.invoke("editor:save-school", payload),
  saveMetadata: (payload) => ipcRenderer.invoke("editor:save-metadata", payload),
  saveAlgorithms: (payload) => ipcRenderer.invoke("editor:save-algorithms", payload),
  recomputeAll: () => ipcRenderer.invoke("editor:recompute-all"),
});
