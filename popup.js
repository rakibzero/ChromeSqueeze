/**
 * ChromeSqueeze — Popup Controller
 * Handles UI rendering, whitelist CRUD, stats display, and user interactions.
 */

// ============ DOM References ============
const globalToggle = document.getElementById('globalToggle');
const statusLabel = document.getElementById('statusLabel');
const memorySaved = document.getElementById('memorySaved');
const tabsOffloaded = document.getElementById('tabsOffloaded');
const cpuFreed = document.getElementById('cpuFreed');
const tabsList = document.getElementById('tabsList');
const tabCount = document.getElementById('tabCount');
const emptyTabs = document.getElementById('emptyTabs');
const whitelistToggle = document.getElementById('whitelistToggle');
const whitelistChevron = document.getElementById('whitelistChevron');
const whitelistContent = document.getElementById('whitelistContent');
const whitelistDomains = document.getElementById('whitelistDomains');
const domainInput = document.getElementById('domainInput');
const addDomainBtn = document.getElementById('addDomainBtn');
const settingsBtn = document.getElementById('settingsBtn');
const settingsPanel = document.getElementById('settingsPanel');
const settingsBackBtn = document.getElementById('settingsBackBtn');
const extManagerBtn = document.getElementById('extManagerBtn');
const extPanel = document.getElementById('extPanel');
const extBackBtn = document.getElementById('extBackBtn');
const extOffloadToggle = document.getElementById('extOffloadToggle');
const extList = document.getElementById('extList');
const timeoutValue = document.getElementById('timeoutValue');
const timeoutUp = document.getElementById('timeoutUp');
const timeoutDown = document.getElementById('timeoutDown');
const pinnedToggle = document.getElementById('pinnedToggle');
const startupToggle = document.getElementById('startupToggle');
const notifyToggle = document.getElementById('notifyToggle');
const resetStatsBtn = document.getElementById('resetStatsBtn');

// ============ State ============
let whitelist = [];
let settings = {
  enabled: true,
  idleTimeout: 5,
  offloadPinned: false,
  offloadOnStartup: false,
  showNotifications: true,
  offloadExtensions: false
};

// ============ Init ============
document.addEventListener('DOMContentLoaded', init);

async function init() {
  try {
    await loadSettings();
    await loadWhitelist();
    await loadStats();
    await renderTabs();
    setupEventListeners();
  } catch (err) {
    console.error('ChromeSqueeze init error:', err);
    showToast('Failed to initialize extension');
  }
}

// ============ Storage ============
async function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get('settings', (data) => {
      if (data.settings) {
        settings = { ...settings, ...data.settings };
      }
      // Apply settings to UI with null checks
      if (globalToggle) globalToggle.checked = settings.enabled;
      if (statusLabel) {
        statusLabel.textContent = settings.enabled ? 'Active' : 'Paused';
        statusLabel.style.color = settings.enabled ? '#2ed573' : '#888';
      }
      if (timeoutValue) timeoutValue.textContent = settings.idleTimeout;
      if (pinnedToggle) pinnedToggle.checked = settings.offloadPinned;
      if (startupToggle) startupToggle.checked = settings.offloadOnStartup;
      if (notifyToggle) notifyToggle.checked = settings.showNotifications;
      if (extOffloadToggle) extOffloadToggle.checked = settings.offloadExtensions;
      resolve();
    });
  });
}

async function saveSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.set({ settings }, resolve);
  });
}

async function loadWhitelist() {
  return new Promise((resolve) => {
    chrome.storage.sync.get('whitelist', (data) => {
      whitelist = data.whitelist || [];
      renderWhitelist();
      resolve();
    });
  });
}

async function saveWhitelist() {
  return new Promise((resolve) => {
    chrome.storage.sync.set({ whitelist }, resolve);
  });
}

async function loadStats() {
  return new Promise((resolve) => {
    chrome.storage.local.get('stats', (data) => {
      const stats = data.stats || { memorySaved: 0, tabsOffloaded: 0, cpuFreed: 0 };
      updateStatsUI(stats);
      resolve();
    });
  });
}

function updateStatsUI(stats) {
  // Format memory with null checks
  if (memorySaved) {
    if (stats.memorySaved >= 1024) {
      memorySaved.textContent = (stats.memorySaved / 1024).toFixed(1) + ' GB';
    } else {
      memorySaved.textContent = Math.round(stats.memorySaved) + ' MB';
    }
  }
  if (tabsOffloaded) tabsOffloaded.textContent = stats.tabsOffloaded;
  if (cpuFreed) cpuFreed.textContent = Math.min(stats.cpuFreed, 99) + '%';
}

// ============ Tabs Rendering ============
function createEmptyState() {
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  empty.id = 'emptyTabs';
  const span = document.createElement('span');
  span.textContent = 'No active tabs to display';
  empty.appendChild(span);
  return empty;
}

function clearElement(el) {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

async function renderTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    const currentTab = await chrome.tabs.query({ active: true, currentWindow: true });
    const currentTabId = currentTab[0]?.id;

    if (tabCount) tabCount.textContent = tabs.length;

    if (tabsList) {
      clearElement(tabsList);

      if (tabs.length === 0) {
        tabsList.appendChild(createEmptyState());
        return;
      }
    } else {
      return;
    }

    tabs.forEach((tab) => {
    const domain = extractDomain(tab.url);
    const isWhitelisted = isDomainWhitelisted(domain);
    const isActive = tab.id === currentTabId;
    const isDiscarded = tab.discarded;

    const item = document.createElement('div');
    item.className = 'tab-item' + (isActive ? ' active-tab' : '') + (isDiscarded ? ' discarded' : '');
    item.onclick = () => chrome.tabs.update(tab.id, { active: true });

    // Favicon
    const favicon = document.createElement('img');
    favicon.className = 'tab-favicon';
    favicon.src = tab.favIconUrl || getFallbackFavicon(tab.url);
    favicon.onerror = () => { favicon.src = getFallbackFavicon(''); };

    // Info
    const info = document.createElement('div');
    info.className = 'tab-info';

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || 'Untitled Tab';

    const url = document.createElement('span');
    url.className = 'tab-url';
    url.textContent = domain || tab.url;

    info.appendChild(title);
    info.appendChild(url);

    // Badges
    const badges = document.createElement('div');
    badges.className = 'tab-badges';

    if (isWhitelisted) {
      const wlBadge = document.createElement('div');
      wlBadge.className = 'whitelist-badge';
      wlBadge.title = 'Whitelisted';
      wlBadge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z" fill="#2ed573"/></svg>`;
      badges.appendChild(wlBadge);
    }

    if (isDiscarded) {
      const memBadge = document.createElement('span');
      memBadge.className = 'memory-badge';
      memBadge.textContent = 'SNOOZED';
      memBadge.style.color = '#888';
      memBadge.style.background = 'rgba(255,255,255,0.05)';
      badges.appendChild(memBadge);
    } else if (!isActive) {
      // Offload button
      const offloadBtn = document.createElement('button');
      offloadBtn.className = 'offload-btn';
      offloadBtn.textContent = 'Snooze';
      offloadBtn.onclick = (e) => {
        e.stopPropagation();
        offloadTab(tab.id);
      };
      badges.appendChild(offloadBtn);
    } else {
      const activeBadge = document.createElement('span');
      activeBadge.className = 'memory-badge';
      activeBadge.textContent = 'ACTIVE';
      badges.appendChild(activeBadge);
    }

    item.appendChild(favicon);
    item.appendChild(info);
    item.appendChild(badges);
    tabsList.appendChild(item);
  });
  } catch (err) {
    console.error('renderTabs error:', err);
  }
}

// ============ Tab Operations ============
async function offloadTab(tabId) {
  try {
    await chrome.tabs.discard(tabId);
    showToast('Tab snoozed! 💤');
    // Update stats
    safeSendMessage({ action: 'tabOffloaded' });
    setTimeout(renderTabs, 300);
  } catch (err) {
    showToast('Can\'t snooze this tab');
  }
}

// ============ Whitelist ============
function renderWhitelist() {
  if (!whitelistDomains) return;
  clearElement(whitelistDomains);

  whitelist.forEach((domain, index) => {
    const item = document.createElement('div');
    item.className = 'domain-item';

    const name = document.createElement('span');
    name.className = 'domain-name';
    name.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" fill="#FF6B35"/>
      </svg>
      ${domain}
    `;

    const actions = document.createElement('div');
    actions.className = 'domain-actions';

    // Edit button
    const editBtn = document.createElement('button');
    editBtn.className = 'domain-edit-btn';
    editBtn.title = 'Edit domain';
    editBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor"/></svg>`;
    editBtn.onclick = () => editDomain(index);

    // Delete button
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'domain-delete-btn';
    deleteBtn.title = 'Remove domain';
    deleteBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" fill="currentColor"/></svg>`;
    deleteBtn.onclick = () => removeDomain(index);

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    item.appendChild(name);
    item.appendChild(actions);
    whitelistDomains.appendChild(item);
  });
}

function addDomain() {
  let domain = domainInput.value.trim().toLowerCase();
  if (!domain) return;

  // Clean up domain
  domain = domain.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/.*$/, '');

  if (whitelist.includes(domain)) {
    showToast('Domain already whitelisted');
    return;
  }

  whitelist.push(domain);
  saveWhitelist();
  renderWhitelist();
  renderTabs();
  domainInput.value = '';
  showToast(`${domain} whitelisted ✓`);

  // Notify background
  safeSendMessage({ action: 'whitelistUpdated', whitelist });
}

function removeDomain(index) {
  const domain = whitelist[index];
  whitelist.splice(index, 1);
  saveWhitelist();
  renderWhitelist();
  renderTabs();
  showToast(`${domain} removed`);

  safeSendMessage({ action: 'whitelistUpdated', whitelist });
}

function editDomain(index) {
  const oldDomain = whitelist[index];
  domainInput.value = oldDomain;
  domainInput.focus();
  domainInput.select();

  // Remove old, user will re-add via input
  whitelist.splice(index, 1);
  saveWhitelist();
  renderWhitelist();
}

function isDomainWhitelisted(domain) {
  if (!domain) return false;
  return whitelist.some(wl => domain.includes(wl) || wl.includes(domain));
}

// ============ Extensions ============
async function loadExtensions() {
  const extensions = await chrome.management.getAll();
  extList.innerHTML = '';

  extensions
    .filter(ext => ext.type === 'extension' && ext.id !== chrome.runtime.id)
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach(ext => {
      const item = document.createElement('div');
      item.className = 'ext-item';

      const icon = document.createElement('img');
      icon.className = 'ext-icon';
      const iconInfo = ext.icons && ext.icons.length > 0 ? ext.icons[ext.icons.length - 1].url : '';
      icon.src = iconInfo;
      icon.onerror = () => { icon.style.background = 'linear-gradient(135deg, #FF6B35, #FF8F5E)'; };

      const info = document.createElement('div');
      info.className = 'ext-info';

      const name = document.createElement('span');
      name.className = 'ext-name';
      name.textContent = ext.name;

      const desc = document.createElement('span');
      desc.className = 'ext-desc';
      desc.textContent = ext.enabled ? 'Enabled' : 'Disabled (Offloaded)';
      desc.style.color = ext.enabled ? '#2ed573' : '#ff4757';

      info.appendChild(name);
      info.appendChild(desc);

      const toggle = document.createElement('label');
      toggle.className = 'toggle-switch small';
      toggle.innerHTML = `
        <input type="checkbox" ${ext.enabled ? 'checked' : ''}>
        <span class="toggle-slider"></span>
      `;
      toggle.querySelector('input').onchange = async (e) => {
        await chrome.management.setEnabled(ext.id, e.target.checked);
        desc.textContent = e.target.checked ? 'Enabled' : 'Disabled (Offloaded)';
        desc.style.color = e.target.checked ? '#2ed573' : '#ff4757';
        showToast(e.target.checked ? `${ext.name} enabled` : `${ext.name} offloaded`);
      };

      item.appendChild(icon);
      item.appendChild(info);
      item.appendChild(toggle);
      extList.appendChild(item);
    });
}

// ============ Event Listeners ============
function setupEventListeners() {
  // Global toggle
  globalToggle.addEventListener('change', async () => {
    settings.enabled = globalToggle.checked;
    statusLabel.textContent = settings.enabled ? 'Active' : 'Paused';
    statusLabel.style.color = settings.enabled ? '#2ed573' : '#888';
    await saveSettings();
    safeSendMessage({ action: 'settingsUpdated', settings });
    showToast(settings.enabled ? 'ChromeSqueeze activated 🔥' : 'ChromeSqueeze paused ⏸️');
  });

  // Whitelist toggle (collapse/expand)
  whitelistToggle.addEventListener('click', () => {
    whitelistContent.classList.toggle('collapsed');
    whitelistChevron.classList.toggle('collapsed');
  });

  // Add domain
  addDomainBtn.addEventListener('click', addDomain);
  domainInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addDomain();
  });

  // Settings panel
  settingsBtn.addEventListener('click', () => {
    settingsPanel.classList.add('open');
  });
  settingsBackBtn.addEventListener('click', () => {
    settingsPanel.classList.remove('open');
  });

  // Extension manager panel
  extManagerBtn.addEventListener('click', () => {
    extPanel.classList.add('open');
    loadExtensions();
  });
  extBackBtn.addEventListener('click', () => {
    extPanel.classList.remove('open');
  });

  // Timeout stepper
  timeoutUp.addEventListener('click', () => {
    settings.idleTimeout = Math.min(settings.idleTimeout + 1, 60);
    timeoutValue.textContent = settings.idleTimeout;
    saveSettings();
    safeSendMessage({ action: 'settingsUpdated', settings });
  });

  timeoutDown.addEventListener('click', () => {
    settings.idleTimeout = Math.max(settings.idleTimeout - 1, 1);
    timeoutValue.textContent = settings.idleTimeout;
    saveSettings();
    safeSendMessage({ action: 'settingsUpdated', settings });
  });

  // Setting toggles
  pinnedToggle.addEventListener('change', () => {
    settings.offloadPinned = pinnedToggle.checked;
    saveSettings();
    safeSendMessage({ action: 'settingsUpdated', settings });
  });

  startupToggle.addEventListener('change', () => {
    settings.offloadOnStartup = startupToggle.checked;
    saveSettings();
    safeSendMessage({ action: 'settingsUpdated', settings });
  });

  notifyToggle.addEventListener('change', () => {
    settings.showNotifications = notifyToggle.checked;
    saveSettings();
  });

  // Extension offload toggle
  extOffloadToggle.addEventListener('change', () => {
    settings.offloadExtensions = extOffloadToggle.checked;
    saveSettings();
    safeSendMessage({ action: 'settingsUpdated', settings });
    showToast(settings.offloadExtensions ? 'Extension offloading enabled' : 'Extension offloading disabled');
  });

  // Reset stats
  resetStatsBtn.addEventListener('click', () => {
    chrome.storage.local.set({ stats: { memorySaved: 0, tabsOffloaded: 0, cpuFreed: 0 } });
    updateStatsUI({ memorySaved: 0, tabsOffloaded: 0, cpuFreed: 0 });
    showToast('Stats reset ✓');
  });
}

// ============ Utilities ============
function extractDomain(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace('www.', '');
  } catch {
    return '';
  }
}

function getFallbackFavicon(url) {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
  } catch {
    // Return a data URI of a simple gray circle as fallback
    return 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><rect width="18" height="18" rx="4" fill="%231a1a2e"/><circle cx="9" cy="9" r="5" fill="%23555"/></svg>';
  }
}

// ============ Toast ============
let toastEl = null;
function showToast(message) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2000);
}

// ============ Safe Chrome API ============
function safeSendMessage(message) {
  try {
    chrome.runtime.sendMessage(message);
  } catch (err) {
    console.error('Failed to send message:', err);
  }
}
