/**
 * ChromeSqueeze — Background Service Worker
 * Handles automatic tab offloading, whitelist checking, stats tracking,
 * and extension offloading logic.
 */

// ============ Constants ============
const ALARM_NAME = 'chromesqueeze-check';
const CHECK_INTERVAL_MINUTES = 1;
const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

// ============ State ============
let tabLastActive = {}; // tabId -> timestamp
let settings = {
  enabled: true,
  idleTimeout: 5,
  offloadPinned: false,
  offloadOnStartup: false,
  showNotifications: true,
  offloadExtensions: false
};
let whitelist = [];

// ============ Initialization ============
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // Set defaults
    await chrome.storage.sync.set({
      settings,
      whitelist: []
    });
    await chrome.storage.local.set({
      stats: { memorySaved: 0, tabsOffloaded: 0, cpuFreed: 0 }
    });
  }
  await loadState();
  startAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await loadState();
  startAlarm();

  if (settings.offloadOnStartup && settings.enabled) {
    setTimeout(offloadAllInactive, 3000); // Give tabs time to load
  }
});

// ============ Load State ============
async function loadState() {
  const syncData = await chrome.storage.sync.get(['settings', 'whitelist']);
  if (syncData.settings) settings = { ...settings, ...syncData.settings };
  if (syncData.whitelist) whitelist = syncData.whitelist;

  // Initialize all existing tabs' last active time
  const tabs = await chrome.tabs.query({});
  const now = Date.now();
  tabs.forEach(tab => {
    if (!tabLastActive[tab.id]) {
      tabLastActive[tab.id] = tab.active ? now : now - 60000; // inactive tabs get 1min head start
    }
  });
}

// ============ Alarm ============
function startAlarm() {
  chrome.alarms.create(ALARM_NAME, {
    periodInMinutes: CHECK_INTERVAL_MINUTES
  });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  if (!settings.enabled) return;
  await checkAndOffloadTabs();
});

// ============ Tab Activity Tracking ============
chrome.tabs.onActivated.addListener((activeInfo) => {
  tabLastActive[activeInfo.tabId] = Date.now();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    tabLastActive[tabId] = Date.now();
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delete tabLastActive[tabId];
});

chrome.tabs.onCreated.addListener((tab) => {
  tabLastActive[tab.id] = Date.now();
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  try {
    const tabs = await chrome.tabs.query({ active: true, windowId });
    if (tabs[0]) {
      tabLastActive[tabs[0].id] = Date.now();
    }
  } catch (e) {
    // Window might have closed
  }
});

// ============ Core Offload Logic ============
async function checkAndOffloadTabs() {
  const now = Date.now();
  const timeoutMs = (settings.idleTimeout || 5) * 60 * 1000;
  const tabs = await chrome.tabs.query({});

  // Get currently active tabs (one per window)
  const activeTabs = await chrome.tabs.query({ active: true });
  const activeTabIds = new Set(activeTabs.map(t => t.id));

  let offloadedCount = 0;

  for (const tab of tabs) {
    // Skip if already discarded
    if (tab.discarded) continue;

    // Skip active tabs
    if (activeTabIds.has(tab.id)) continue;

    // Skip pinned tabs if setting is off
    if (tab.pinned && !settings.offloadPinned) continue;

    // Skip chrome:// and extension pages
    if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://') || tab.url.startsWith('about:')) continue;

    // Skip whitelisted domains
    const domain = extractDomain(tab.url);
    if (isDomainWhitelisted(domain)) continue;

    // Check idle time
    const lastActive = tabLastActive[tab.id] || 0;
    const idleTime = now - lastActive;

    if (idleTime >= timeoutMs) {
      try {
        await chrome.tabs.discard(tab.id);
        offloadedCount++;
      } catch (e) {
        // Tab might not be discardable (e.g., playing audio)
      }
    }
  }

  if (offloadedCount > 0) {
    await updateStats(offloadedCount);
  }

  // Extension offloading
  if (settings.offloadExtensions) {
    await offloadIdleExtensions();
  }
}

async function offloadAllInactive() {
  const tabs = await chrome.tabs.query({});
  const activeTabs = await chrome.tabs.query({ active: true });
  const activeTabIds = new Set(activeTabs.map(t => t.id));
  let offloadedCount = 0;

  for (const tab of tabs) {
    if (tab.discarded || activeTabIds.has(tab.id)) continue;
    if (tab.pinned && !settings.offloadPinned) continue;
    if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) continue;

    const domain = extractDomain(tab.url);
    if (isDomainWhitelisted(domain)) continue;

    try {
      await chrome.tabs.discard(tab.id);
      offloadedCount++;
    } catch (e) { /* skip */ }
  }

  if (offloadedCount > 0) {
    await updateStats(offloadedCount);
  }
}

// ============ Extension Offloading ============
// Note: Extension offloading is handled manually through the popup UI.
// Auto-offloading extensions can cause unexpected behavior, so we only
// track the setting for future use if needed.
async function offloadIdleExtensions() {
  // Intentionally empty - extension offloading is handled via UI
  // This function exists for future extensibility
}

// ============ Stats ============
async function updateStats(offloadedCount) {
  const data = await chrome.storage.local.get('stats');
  const stats = data.stats || { memorySaved: 0, tabsOffloaded: 0, cpuFreed: 0 };

  // Estimate ~150MB per offloaded tab (reasonable average)
  stats.memorySaved += offloadedCount * 150;
  stats.tabsOffloaded += offloadedCount;
  // CPU estimate: each idle tab uses ~2-5% CPU when background tasks run
  stats.cpuFreed = Math.min(Math.round(stats.tabsOffloaded * 3), 95);

  await chrome.storage.local.set({ stats });
}

// ============ Message Handler ============
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.action) {
    case 'tabOffloaded':
      updateStats(1);
      break;

    case 'whitelistUpdated':
      whitelist = message.whitelist || [];
      break;

    case 'settingsUpdated':
      settings = { ...settings, ...message.settings };
      break;

    case 'getStats':
      chrome.storage.local.get('stats', (data) => {
        sendResponse(data.stats || { memorySaved: 0, tabsOffloaded: 0, cpuFreed: 0 });
      });
      return true; // async response
  }
});

// ============ Utilities ============
function extractDomain(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace('www.', '');
  } catch {
    return '';
  }
}

function isDomainWhitelisted(domain) {
  if (!domain) return false;
  return whitelist.some(wl => domain.includes(wl) || wl.includes(domain));
}
