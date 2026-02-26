const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("leafAPI", {
  openUrl: (url) => ipcRenderer.send("open-url", url),
  onStatsUpdate: (callback) => ipcRenderer.on("stats-update", callback),
  hibernateGroup: (groupName) => ipcRenderer.send("hibernate-group", groupName),
  createNewTab: (tabId) => ipcRenderer.send("create-new-tab", tabId),
  closeTab: (tabId) => ipcRenderer.send("close-tab", tabId),
  onTabClosed: (callback) => ipcRenderer.on("tab-closed", callback),
  showTab: (tabId) => ipcRenderer.send("show-tab", tabId),
  applyEnergyPolicy: (tabId, state) => ipcRenderer.send("apply-energy-policy", { tabId, state }),
  openDevTools: () => ipcRenderer.send("open-devtools"),
  apiTest: (options) => ipcRenderer.invoke("dev-api-test", options),
  scrapePage: () => ipcRenderer.invoke("dev-scrape-page"),
  toggleSidebar: (isOpen) => ipcRenderer.send("toggle-sidebar", isOpen),
  toggleDevPanel: (isOpen) => ipcRenderer.send("toggle-dev-panel", isOpen),
  onDevPanelStatus: (callback) => ipcRenderer.on("dev-panel-status", (event, status) => callback(status)),
})
