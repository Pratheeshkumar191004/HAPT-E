const { app, BrowserWindow, BrowserView, ipcMain } = require("electron")
const path = require("path")
const https = require("https");
const http = require("http");

let mainWindow
let studentWindow = null;
let devWindow = null; // overlay for developer tools
const tabs = new Map()
let currentVisibleTabId = null

// 1. FIX BLANK PAGE: Always keep browser view full width
function setViewBounds(view) {
  if (!view || view.webContents.isDestroyed()) return;
  const [width, height] = mainWindow.getContentSize();
  
  view.setBounds({ x: 0, y: 72, width: width, height: height - 72 });
  view.setAutoResize({ width: true, height: true, horizontal: true, vertical: true });
}

// 2. FIX ALIGNMENT: Snap window to bottom-right
function toggleStudentWindow(show) {
  if (!mainWindow) return;

  if (show) {
    const [mainX, mainY] = mainWindow.getPosition();
    const [mainW, mainH] = mainWindow.getSize();
    
    // Config
    const sidebarWidth = 320;
    const headerHeight = 72; // Must match your app's header height exactly

    // Calculate position: Top-Right corner, just below header
    // Note: We add a small buffer (-15) to x if you want it "floating" inside, 
    // or use exact math to align with edge. 
    const posX = mainX + mainW - sidebarWidth; 
    const posY = mainY + headerHeight;

    if (!studentWindow || studentWindow.isDestroyed()) {
      studentWindow = new BrowserWindow({
        parent: mainWindow,
        width: sidebarWidth,
        height: mainH - headerHeight, // Fill height to bottom
        x: posX,
        y: posY,
        frame: false,       // No OS borders
        show: false,
        resizable: false,
        transparent: true,  // Important for rounded corners look
        skipTaskbar: true,  // Don't show separate icon in taskbar
        webPreferences: {
          preload: path.join(__dirname, "preload.js"),
          contextIsolation: true,
          nodeIntegration: false
        }
      });

      studentWindow.loadFile("student.html");
      studentWindow.on('closed', () => { studentWindow = null; });
    } else {
      // If window exists, snap it to correct position immediately
      studentWindow.setBounds({
        x: posX,
        y: posY,
        width: sidebarWidth,
        height: mainH - headerHeight
      });
    }

    studentWindow.show();
    
  } else {
    if (studentWindow && !studentWindow.isDestroyed()) {
      studentWindow.hide();
    }
  }
}

// Similar overlay for dev tools panel
function toggleDevWindow(show) {
  if (!mainWindow) return;

  if (show) {
    const [mainX, mainY] = mainWindow.getPosition();
    const [mainW, mainH] = mainWindow.getSize();

    const width = 400;
    const height = 500;
    const headerHeight = 72;

    const posX = mainX + mainW - width;
    const posY = mainY + headerHeight + 20;

    if (!devWindow || devWindow.isDestroyed()) {
      devWindow = new BrowserWindow({
        parent: mainWindow,
        width,
        height,
        x: posX,
        y: posY,
        frame: false,
        show: false,
        resizable: true,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        webPreferences: {
          preload: path.join(__dirname, "preload.js"),
          contextIsolation: true,
          nodeIntegration: false,
        },
      });

      devWindow.loadFile("dev.html");
      devWindow.on('closed', () => { devWindow = null; });
    } else {
      devWindow.setBounds({ x: posX, y: posY, width, height });
    }

    devWindow.show();
  } else {
    if (devWindow && !devWindow.isDestroyed()) {
      devWindow.hide();
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })
  mainWindow.loadFile("index.html")
}

function hideAllViews() {
  tabs.forEach((tab) => {
    if (tab && tab.view && !tab.view.webContents.isDestroyed()) {
      try {
        mainWindow.removeBrowserView(tab.view);
      } catch (e) {
        // Safe to ignore if view wasn't attached
      }
    }
  });
}

// Function to enforce energy policies on BrowserViews
ipcMain.on("apply-energy-policy", (event, { tabId, state }) => {
  const tab = tabs.get(tabId);
  if (!tab || !tab.view || tab.view.webContents.isDestroyed()) return;

  if (state === "HIBERNATED") {
    // Stage 2: Full suspension of the process
    tab.view.webContents.setAudioMuted(true);
    tab.view.webContents.setBackgroundThrottling(true);
    if (currentVisibleTabId === tabId) {
      mainWindow.removeBrowserView(tab.view);
      currentVisibleTabId = null;
    }
    console.log(`[HAPT-E] Tab ${tabId} fully suspended.`);
  } else if (state === "RESTRICTED") {
    // Stage 1: Throttling JS execution and Frame Rate
    tab.view.webContents.setBackgroundThrottling(true);
    try {
      tab.view.webContents.setFrameRate(1);
    } catch (e) { }
    console.log(`[HAPT-E] Tab ${tabId} throttled to 1FPS.`);
  } else {
    // Resume Active State
    tab.view.webContents.setBackgroundThrottling(false);
    try {
      tab.view.webContents.setFrameRate(60);
    } catch (e) { }
  }
});

// --- IPC HANDLERS ---

ipcMain.on("open-url", (event, url) => {
  if (currentVisibleTabId === null) return;

  let tab = tabs.get(currentVisibleTabId);
  if (!tab) return;

  // If view is null or destroyed, we MUST create and SAVE it
  if (!tab.view || tab.view.webContents.isDestroyed()) {
    const newView = new BrowserView();
    tab.view = newView;
    // Explicitly update the Map
    tabs.set(currentVisibleTabId, { ...tab, view: newView });
  }

  hideAllViews();
  mainWindow.addBrowserView(tab.view);
  setViewBounds(tab.view);

  // Handle searching or direct URL
  const finalUrl = url.includes("://") ? url : `https://www.google.com/search?q=${encodeURIComponent(url)}`;

  // Bring to front and load
  tab.view.webContents.loadURL(finalUrl);
  tab.lastInteraction = Date.now();
});

ipcMain.on("create-new-tab", (event, tabId) => {
  // Initialize with view as null - Dashboard will show
  tabs.set(tabId, {
    view: null,
    lastInteraction: Date.now(),
    url: null,
  })

  hideAllViews();
  currentVisibleTabId = tabId;
});

ipcMain.on("show-tab", (event, tabId) => {
  const tab = tabs.get(tabId);

  if (!tab) {
    hideAllViews();
    currentVisibleTabId = tabId;
    return;
  }

  hideAllViews();

  // Switch logic: attach only if the tab already has a loaded view
  if (tab.view && !tab.view.webContents.isDestroyed()) {
    try {
      mainWindow.addBrowserView(tab.view);
      setViewBounds(tab.view);
    } catch (e) {
      console.error(`Failed to attach view for tab ${tabId}:`, e);
    }
  }

  currentVisibleTabId = tabId;
  tab.lastInteraction = Date.now();
});

ipcMain.on("close-tab", (event, tabId) => {
  const tab = tabs.get(tabId);
  if (tab) {
    if (tab.view && !tab.view.webContents.isDestroyed()) {
      try {
        mainWindow.removeBrowserView(tab.view);
        tab.view.webContents.destroy();
      } catch (e) { }
    }
    tabs.delete(tabId);
  }

  if (currentVisibleTabId === tabId) {
    currentVisibleTabId = null;
  }

  event.reply("tab-closed", tabId);
});

// UPDATE IPC Handler to open the Overlay Window
ipcMain.on("toggle-sidebar", (event, isOpen) => {
  toggleStudentWindow(isOpen);
});

ipcMain.on("toggle-dev-panel", (event, isOpen) => {
  toggleDevWindow(isOpen);
  // notify renderer of new state so button can update
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send("dev-panel-status", !!isOpen);
  }
});

ipcMain.on("open-devtools", () => {
  // If a tab is visible, open its devtools
  if (currentVisibleTabId) {
    const tab = tabs.get(currentVisibleTabId);
    if (tab && tab.view && !tab.view.webContents.isDestroyed()) {
      tab.view.webContents.openDevTools({ mode: 'detach' });
      return;
    }
  }
  // Fallback: Open Main Window devtools (Dashboard)
  mainWindow.webContents.openDevTools({ mode: 'detach' });
});

ipcMain.handle("dev-api-test", async (event, opts) => {
  return new Promise((resolve) => {
    try {
      const url = new URL(opts.url);
      const lib = url.protocol === "https:" ? https : http;

      const req = lib.request(
        opts.url,
        {
          method: opts.method || "GET",
          headers: opts.headers || {},
        },
        (res) => {
          let data = "";
          res.on("data", (chunk) => (data += chunk));
          res.on("end", () => {
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: data,
            });
          });
        }
      );

      if (opts.body) {
        req.write(opts.body);
      }

      req.on("error", (err) => resolve({ error: err.message }));
      req.end();
    } catch (e) {
      resolve({ error: e.message });
    }
  });
});

ipcMain.handle("dev-scrape-page", async () => {
  // Get the active tab from our tracking variable
  const tab = tabs.get(currentVisibleTabId);
  
  // validation: ensure tab and view exist
  if (!tab || !tab.view || tab.view.webContents.isDestroyed()) {
    return { error: "No active page found" };
  }

  try {
    // Execute script in the GOOGLE/WEB view, not the app view
    const data = await tab.view.webContents.executeJavaScript(`
      (() => {
        return { 
          title: document.title, 
          url: window.location.href, // <--- We added this!
          text: document.body.innerText.slice(0, 20000),
          links: document.querySelectorAll("a").length
        };
      })();
    `);
    return data;
  } catch (e) {
    console.error("Scrape failed:", e);
    return { error: e.message };
  }
});

app.whenReady().then(() => {
  createWindow();

  // Dynamic resizing fix
  mainWindow.on('resize', () => {
    if (currentVisibleTabId) {
      const tab = tabs.get(currentVisibleTabId);
      if (tab && tab.view) setViewBounds(tab.view);
    }
    // Sync student window position on resize
    if (studentWindow && studentWindow.isVisible()) toggleStudentWindow(true);
    if (devWindow && devWindow.isVisible()) toggleDevWindow(true);
  });

  // Sync student / dev windows position on move
  mainWindow.on('move', () => {
    if (studentWindow && studentWindow.isVisible()) toggleStudentWindow(true);
    if (devWindow && devWindow.isVisible()) toggleDevWindow(true);
  });
});
