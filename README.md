# ChromeSqueeze - Extension Documentation

ChromeSqueeze is a premium Manifest V3 Chrome Extension designed to optimize browser performance by automatically offloading inactive tabs and managing extensions. It frees up system memory (RAM), CPU cycles, and cache, while providing a sleek, dark-themed UI with orange accents.

---

## Table of Contents
1. [Core Features](#core-features)
2. [Use Cases](#use-cases)
3. [Architecture Overview](#architecture-overview)
4. [Code Implementation Details](#code-implementation-details)
   - [Manifest Configuration](#manifest-configuration)
   - [Background Service Worker](#background-service-worker)
   - [Popup UI Controller](#popup-ui-controller)

---

## Core Features

- **Smart Tab Snoozing:** Automatically detects inactive tabs based on a configurable idle timeout (default 5 minutes) and offloads them from memory using Chrome's native `chrome.tabs.discard()` API. The tabs remain in the tab bar and reload upon clicking.
- **Domain Whitelisting:** Users can add essential domains (e.g., `youtube.com`, `github.com`) to a whitelist. Tabs matching these domains are completely ignored by the auto-offload cycle.
- **Stats Dashboard:** Tracks real-time performance metrics, including estimated Memory Saved (MB/GB), total Tabs Offloaded, and estimated CPU Freed (%).
- **Extension Manager:** Allows users to easily disable or enable other installed Chrome extensions directly from the popup to further reduce memory footprint.
- **Granular Settings:** Includes options to offload pinned tabs, offload on startup, toggle notifications, and reset statistics.

---

## Use Cases

### 1. The "Tab Hoarder"
**Scenario:** A user keeps 50+ tabs open for research, reading, and reference. Their system slows down due to high RAM and CPU usage.
**Solution:** ChromeSqueeze quietly runs in the background. If a tab hasn't been viewed in 5 minutes, it offloads the tab's content. The user keeps all their tabs organized in the tab bar, but Chrome uses 70-80% less memory.

### 2. The "Heavy Web App Worker"
**Scenario:** A user relies on heavy web apps like Figma, Jira, and Google Docs, which consume gigabytes of RAM.
**Solution:** The user whitelists `figma.com` so they never lose their design state. Meanwhile, all other background tabs (like reference articles or email) are automatically squeezed, ensuring the foreground apps have maximum system resources.

### 3. The "Battery Saver" (Laptops)
**Scenario:** A user is working from a cafe without the charger. Background tabs executing JavaScript cause rapid battery drain.
**Solution:** By enabling ChromeSqueeze, background scripts are suspended when tabs are snoozed. The user can also use the Extension Manager in the popup to quickly disable heavy extensions (like ad-blockers or grammar checkers) they don't currently need.

---

## Architecture Overview

ChromeSqueeze follows standard Manifest V3 architecture:
- **`manifest.json`**: The blueprint. Defines permissions (`tabs`, `alarms`, `management`, `storage`) and registers the background worker and popup.
- **`background.js`**: The silent engine. Runs persistently using the `chrome.alarms` API to wake up every minute, calculate the idle time of tabs, and discard them if necessary. Handles stats calculations.
- **`popup.html` & `popup.css`**: The face. Built with a premium dark mode UI (`#0f0f1a` and `#FF6B35`). Uses modern CSS features like flexbox, custom scrollbars, SVG icons, and smooth transitions.
- **`popup.js`**: The bridge. Interacts with the user, modifies `chrome.storage.sync` for whitelists/settings, queries the `chrome.tabs` and `chrome.management` APIs, and communicates with `background.js` via message passing.

---

## Code Implementation Details

### Manifest Configuration
We use Manifest V3. Key permissions are required to manage tabs, retrieve favicons, and control extensions.

```json
{
  "manifest_version": 3,
  "name": "ChromeSqueeze - Smart Tab Offloader",
  "permissions": [
    "tabs",           // To query and discard tabs
    "storage",        // For settings and whitelist
    "alarms",         // For the background polling loop
    "management",     // To disable/enable other extensions
    "favicon"         // To load site icons safely
  ],
  "background": {
    "service_worker": "background.js"
  }
}
```

### Background Service Worker
The background script uses alarms to routinely check tab times. We avoid constant CPU usage by only running the check once a minute.

**Tab Tracking Setup:**
```javascript
// Track when a tab was last looked at
let tabLastActive = {}; 

chrome.tabs.onActivated.addListener((activeInfo) => {
  tabLastActive[activeInfo.tabId] = Date.now();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    tabLastActive[tabId] = Date.now();
  }
});
```

**Auto-Squeeze Logic:**
```javascript
async function checkAndOffloadTabs() {
  const now = Date.now();
  const timeoutMs = settings.idleTimeout * 60 * 1000;
  const tabs = await chrome.tabs.query({});
  const activeTabs = await chrome.tabs.query({ active: true });
  const activeTabIds = new Set(activeTabs.map(t => t.id));

  for (const tab of tabs) {
    // 1. Guard clauses
    if (tab.discarded) continue;
    if (activeTabIds.has(tab.id)) continue;
    if (tab.pinned && !settings.offloadPinned) continue;
    
    // 2. Whitelist Check
    const domain = extractDomain(tab.url);
    if (isDomainWhitelisted(domain)) continue;

    // 3. Time Check
    const idleTime = now - (tabLastActive[tab.id] || 0);

    if (idleTime >= timeoutMs) {
      try {
        await chrome.tabs.discard(tab.id); // Chrome's native offload API
        await updateStats(1);
      } catch (e) { /* Tab could not be discarded (e.g. playing audio) */ }
    }
  }
}
```

### Popup UI Controller
The popup renders the currently open tabs, allowing manual snoozing, and manages the domain whitelist using Chrome's sync storage so preferences transfer across devices.

**Rendering Tabs Function:**
```javascript
async function renderTabs() {
  const tabs = await chrome.tabs.query({});
  
  tabs.forEach((tab) => {
    // Determine the tab's status to show the right badge
    const isWhitelisted = isDomainWhitelisted(extractDomain(tab.url));
    const isDiscarded = tab.discarded;
    
    // DOM generation
    const item = document.createElement('div');
    item.className = 'tab-item' + (isDiscarded ? ' discarded' : '');
    
    // ... appending favicons, titles ...

    if (isDiscarded) {
      item.innerHTML += `<span class="memory-badge">SNOOZED</span>`;
    } else if (!isActive) {
      const btn = document.createElement('button');
      btn.textContent = 'Snooze';
      btn.onclick = () => offloadTab(tab.id); // Manual offload hook
      item.appendChild(btn);
    }
  });
}
```

**Extension Management Implementation:**
```javascript
async function loadExtensions() {
  const extensions = await chrome.management.getAll(); // Requires 'management' perm
  
  extensions.forEach(ext => {
    if (ext.type !== 'extension' || ext.id === chrome.runtime.id) return;
    
    // Create UI toggle for each extension
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = ext.enabled;
    
    toggle.onchange = async (e) => {
      // Toggle the extension on/off at the browser level
      await chrome.management.setEnabled(ext.id, e.target.checked);
      showToast(e.target.checked ? `${ext.name} enabled` : `${ext.name} offloaded`);
    };
  });
}
```

---

## Conclusion
ChromeSqueeze demonstrates how to effectively combine several powerful Chrome Web APIs (`chrome.tabs`, `chrome.storage.sync`, `chrome.alarms`, and `chrome.management`) to significantly improve system performance without complicating the user's browsing experience.
