document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("search-input");
  const quickLinksContainer = document.getElementById("quick-links");

  // --- STATE MANAGEMENT ---
  const state = { activeTabId: null };
  const impactStats = { ramSavedMB: 0, batteryMinutes: 0 }; // Track real impact

  const DEV_MODE = {
    enabled: false,
    verboseLogs: false,
    disableHibernate: true,
    showMetrics: true
  };

  const STUDENT_MODE = {
    enabled: false,
    focusMode: true,
    blockDistractions: true,
  };

  const haptE = {
    tabs: [],
    
    // Calculate Score (Hibernation Opportunity Score)
    computeHOS(tab, isActive, mode = "normal") {
      const idleTime = (Date.now() - tab.lastInteraction) / 1000;
      const userIntent = mode === "student" ? 3 : mode === "developer" ? 2 : 1;
      const PUS = 3 * userIntent + 2 * Math.min(tab.interactionRate, 5) + (isActive ? 2 : 0);
      const ECS = 2 * (tab.cpuUsage || 0) + 1 * (tab.memoryUsage || 0) + 0.5 * idleTime;
      return PUS - ECS;
    },

    applyEnergyPolicy(tabId) {
      const tab = this.tabs.find((t) => t.id === tabId);
      if (!tab) return;

      const isActive = tab.id === state.activeTabId;
      const hos = this.computeHOS(tab, isActive);

      // Store reasoning for tooltips
      tab.energyReason = {
        hos: hos.toFixed(2),
        idle: ((Date.now() - tab.lastInteraction) / 1000).toFixed(1),
        cpu: (tab.cpuUsage || 0).toFixed(2),
        ram: (tab.memoryUsage || 0).toFixed(2)
      };

      // Policy Logic
      let newState = "ACTIVE";
      if (STUDENT_MODE.enabled && STUDENT_MODE.focusMode) {
        if (!isActive) newState = "HIBERNATED";
      } else if (!(DEV_MODE.enabled && DEV_MODE.disableHibernate)) {
        if (hos < -3) newState = "HIBERNATED";
        else if (hos < 0) newState = "RESTRICTED";
      }

      // State Change Handler
      if (tab.state !== newState) {
        // If going from ACTIVE to HIBERNATED, calculate savings
        if (tab.state === "ACTIVE" && newState === "HIBERNATED") {
          recordImpact(tab.ramUsageMB || 100); // Default 100MB if undefined
        }
        
        tab.state = newState;
        if (window.leafAPI && window.leafAPI.applyEnergyPolicy) {
          window.leafAPI.applyEnergyPolicy(tabId, newState);
        }
        renderTabs();
      }
    },
  };

  // --- IMPACT CALCULATION ENGINE ---
  function recordImpact(ramFreedMB) {
    impactStats.ramSavedMB += ramFreedMB;
    
    // Formula: 80MB RAM Saved = ~1 Minute Battery Life
    impactStats.batteryMinutes = Math.round(impactStats.ramSavedMB / 80);
    
    updateImpactUI();
  }

  function updateImpactUI() {
    const ramLabel = document.getElementById("ram-usage");
    if (!ramLabel) return;

    // Format: "1.2GB" or "450MB"
    let ramDisplay = "";
    if (impactStats.ramSavedMB > 1000) {
      ramDisplay = (impactStats.ramSavedMB / 1000).toFixed(1) + "GB";
    } else {
      ramDisplay = Math.round(impactStats.ramSavedMB) + "MB";
    }

    ramLabel.innerHTML = `
      ${ramDisplay} RAM Saved 
      <span class="text-primary text-sm font-medium">+${impactStats.batteryMinutes}min Battery</span>
    `;
  }

  // --- SYSTEM STATS (With Mock Fallback) ---
  async function updateSystemStats() {
    try {
      // Try to fetch real backend
      const res = await fetch("http://127.0.0.1:5000/systeminfo");
      if (!res.ok) throw new Error("Backend offline");
      const data = await res.json();
      
      applyStats(data.cpu, data.ram);

    } catch (e) {
      // Fallback: Simulate "Real" fluctuations
      const simulatedCpu = Math.floor(Math.random() * 30) + 5; // 5-35%
      const simulatedRam = Math.floor(Math.random() * 40) + 20; // 20-60%
      applyStats(simulatedCpu, simulatedRam);
    }
  }

  function applyStats(cpuPercent, ramPercent) {
    const overheadLabel = document.getElementById("system-overhead");
    
    if (overheadLabel) {
      overheadLabel.innerText = `System overhead: ${cpuPercent}%`;
      overheadLabel.style.color = cpuPercent > 80 ? "red" : "inherit";
    }

    // Distribute stats to tabs
    haptE.tabs.forEach((tab) => {
      tab.cpuUsage = cpuPercent / 10; // Normalized score
      tab.memoryUsage = ramPercent / 10; 
      
      // Assign realistic MB value for Impact Calculation
      // e.g., variable between 50MB and 250MB based on "load"
      if (!tab.ramUsageMB) {
        tab.ramUsageMB = Math.floor(Math.random() * 150) + 50; 
      }
    });
  }

  // --- UI EVENT LISTENERS ---

  // 1. Hibernate Group Button Logic
  const hibernateButtons = document.querySelectorAll('button[title="Hibernate group"]');
  hibernateButtons.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const groupCard = e.target.closest(".group");
      const groupName = groupCard.querySelector("h3").innerText;
      let savedInBatch = 0;

      haptE.tabs.forEach(tab => {
        if (tab.id !== state.activeTabId && tab.state !== "HIBERNATED") {
          const ram = tab.ramUsageMB || 100;
          savedInBatch += ram;
          tab.state = "HIBERNATED";
          window.leafAPI.applyEnergyPolicy(tab.id, "HIBERNATED");
        }
      });

      if (savedInBatch > 0) {
        recordImpact(savedInBatch);
        alert(`${groupName} Hibernated! Saved ${savedInBatch}MB RAM.`);
      } else {
        alert(`${groupName} is already optimized.`);
      }

      renderTabs();
    });
  });

  // 2. Dev Mode Toggle
  window.toggleDeveloperMode = () => {
    DEV_MODE.enabled = !DEV_MODE.enabled;
    console.warn(`[DEV MODE] ${DEV_MODE.enabled ? "ENABLED" : "DISABLED"}`);

    // update button appearance
    const btn = document.getElementById("dev-mode-btn");
    if (btn) {
      if (DEV_MODE.enabled) {
        btn.classList.add("bg-orange-600", "text-white");
        btn.classList.remove("bg-orange-200", "text-orange-700");
      } else {
        btn.classList.remove("bg-orange-600", "text-white");
        btn.classList.add("bg-orange-200", "text-orange-700");
      }
    }

    // toggle overlay window in main process
    if (window.leafAPI && window.leafAPI.toggleDevPanel) {
      window.leafAPI.toggleDevPanel(DEV_MODE.enabled);
    }
  };

  // listen for external status updates (e.g. close button pressed)
  if (window.leafAPI && window.leafAPI.onDevPanelStatus) {
    window.leafAPI.onDevPanelStatus((isOpen) => {
      if (!isOpen && DEV_MODE.enabled) {
        DEV_MODE.enabled = false;
        const btn = document.getElementById("dev-mode-btn");
        if (btn) {
          btn.classList.remove("bg-orange-600", "text-white");
          btn.classList.add("bg-orange-200", "text-orange-700");
        }
      }
    });
  }

  // 3. Student Mode UI Toggle
  window.toggleStudentModeUI = () => {
    STUDENT_MODE.enabled = !STUDENT_MODE.enabled;

    const btn = document.getElementById("student-mode-btn");
    if (btn) {
      if (STUDENT_MODE.enabled) {
        btn.classList.add("bg-green-600", "text-white", "border-transparent");
        btn.classList.remove("text-green-700");
        btn.innerText = "ACTIVE";
      } else {
        btn.classList.remove("bg-green-600", "text-white", "border-transparent");
        btn.classList.add("text-green-700");
        btn.innerText = "STUDY";
      }
    }

    if (window.leafAPI && window.leafAPI.toggleSidebar) {
        window.leafAPI.toggleSidebar(STUDENT_MODE.enabled);
    }
  };

  // 4. Tab Rendering Logic
  function renderTabs() {
    const container = document.getElementById("leaf-tabs-container");
    if (!container) return;
    container.innerHTML = "";

    haptE.tabs.forEach((tab) => {
      const isActive = tab.id === state.activeTabId;
      const leafColor = tab.state === "ACTIVE" ? "text-primary" : tab.state === "RESTRICTED" ? "text-yellow-500" : "text-gray-400";
      
      const tabEl = document.createElement("div");
      tabEl.className = `flex items-center gap-2 px-3 py-1.5 rounded-lg cursor-pointer transition-all ${isActive ? "bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700" : "opacity-60 hover:opacity-100"}`;
      
      let tooltip = `STATE: ${tab.state}\nRAM: ${tab.ramUsageMB || '?'}MB`;
      if (DEV_MODE.enabled) {
        tooltip += `\nHOS: ${tab.energyReason?.hos || 'N/A'}\nCPU Score: ${tab.energyReason?.cpu}`;
      }

      tabEl.title = tooltip;
      tabEl.innerHTML = `
          <span class="material-symbols-outlined text-sm ${leafColor}">
              ${tab.state === "HIBERNATED" ? "potted_plant" : "energy_savings_leaf"}
          </span>
          <span class="text-xs font-bold truncate max-w-[100px]">${tab.title}</span>
          <span class="material-symbols-outlined text-xs hover:text-red-500 p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700" id="close-btn-${tab.id}">close</span>
      `;

      tabEl.addEventListener("click", (e) => {
        if (!e.target.id?.startsWith("close-btn-")) window.activateTab(tab.id);
      });

      const closeBtn = tabEl.querySelector(`#close-btn-${tab.id}`);
      if (closeBtn) {
        closeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          window.removeTab(tab.id);
        });
      }
      container.appendChild(tabEl);
    });
  }

  // 5. Tab Management
  window.activateTab = (id) => {
    state.activeTabId = id;
    const tab = haptE.tabs.find((t) => t.id === id);
    
    // Toggle Dashboard vs BrowserView
    const mainDashboard = document.querySelector("main");
    if (tab) {
      if (tab.hasUrl) {
        mainDashboard.style.opacity = "0";
        mainDashboard.style.pointerEvents = "none";
      } else {
        mainDashboard.style.opacity = "1";
        mainDashboard.style.pointerEvents = "auto";
      }
      
      if (window.leafAPI && window.leafAPI.showTab) {
        window.leafAPI.showTab(id);
      }
      
      // When activating, restore state to ACTIVE
      if (tab.state === "HIBERNATED") {
         tab.state = "ACTIVE";
         // Optional: "Cost" to wake up? For now, we just reset state.
         window.leafAPI.applyEnergyPolicy(id, "ACTIVE");
      }
    }
    renderTabs();
  };

  window.removeTab = (id) => {
    if (window.leafAPI) window.leafAPI.closeTab(id);
    haptE.tabs = haptE.tabs.filter((t) => t.id !== id);
    if (state.activeTabId === id) {
       // Switch to another tab or home
       const next = haptE.tabs[0];
       if(next) window.activateTab(next.id);
       else resetToDashboard();
    }
    renderTabs();
  };

  function resetToDashboard() {
    const main = document.querySelector("main");
    if (main) {
        main.style.opacity = "1";
        main.style.pointerEvents = "auto";
    }
  }

  // 6. Search & Add Tab
  if (searchInput) {
    searchInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        const url = searchInput.value;
        const activeTab = haptE.tabs.find(t => t.id === state.activeTabId);
        
        if (activeTab) {
          activeTab.hasUrl = true;
          activeTab.title = url.replace("https://", "").split("/")[0] || "Web";
          if (window.leafAPI) window.leafAPI.openUrl(url);
          renderTabs();
          window.activateTab(activeTab.id); // Triggers UI update
        }
      }
    });
  }

  const addTabBtn = document.getElementById("add-tab-btn");
  if (addTabBtn) {
    addTabBtn.onclick = () => {
      const newId = Date.now();
      haptE.tabs.push({
        id: newId,
        title: "New Leaf",
        lastInteraction: Date.now(),
        interactionCount: 0,
        interactionRate: 0,
        cpuUsage: 1,
        memoryUsage: 1,
        ramUsageMB: Math.floor(Math.random() * 100) + 50, // Initial RAM
        state: "ACTIVE",
        hasUrl: false
      });
      if (window.leafAPI) window.leafAPI.createNewTab(newId);
      window.activateTab(newId);
    };
  }

  // --- INITIALIZATION ---
  // Create first tab if none
  if (haptE.tabs.length === 0) {
    const initId = Date.now();
    haptE.tabs.push({
      id: initId,
      title: "Home",
      lastInteraction: Date.now(),
      state: "ACTIVE",
      hasUrl: false,
      ramUsageMB: 120 // Dashboard is heavy ;)
    });
    if (window.leafAPI) window.leafAPI.createNewTab(initId);
    window.activateTab(initId);
  }
  
  // Start Logic Loop
  setInterval(updateSystemStats, 2000); // 2s polling
  
  // Start Energy Policy Loop
  setInterval(() => {
    haptE.tabs.forEach((t) => haptE.applyEnergyPolicy(t.id));
  }, 5000); 

  // Initial UI Update
  updateImpactUI();
});
