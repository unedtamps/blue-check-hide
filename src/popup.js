(function () {
  'use strict';

  const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

  const softRadio = document.getElementById('mode-soft');
  const hardRadio = document.getElementById('mode-hard');
  const powerBtn = document.getElementById('power-toggle');
  const countEl = document.getElementById('hidden-count');

  let currentEnabled = true;

  async function getCurrentTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs[0] || null);
      });
    });
  }

  async function loadMode() {
    try {
      const result = await storage.local.get('mode');
      const mode = result.mode || 'soft';
      if (mode === 'soft') {
        softRadio.checked = true;
      } else {
        hardRadio.checked = true;
      }
    } catch (e) {
      softRadio.checked = true;
    }
  }

  async function loadEnabled() {
    try {
      const result = await storage.local.get('enabled');
      currentEnabled = result.enabled !== false;
    } catch (e) {
      currentEnabled = true;
    }
    updatePowerButton();
  }

  function updatePowerButton() {
    powerBtn.classList.toggle('active', currentEnabled);
    document.querySelector('.mode-section').classList.toggle('disabled', !currentEnabled);
  }

  async function sendMessageToContentScript(message) {
    try {
      const tab = await getCurrentTab();
      if (!tab || !tab.id) return null;

      return new Promise((resolve) => {
        chrome.tabs.sendMessage(tab.id, message, (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(response);
        });
      });
    } catch (e) {
      return null;
    }
  }

  async function updateCount() {
    try {
      const tab = await getCurrentTab();
      if (!tab || !tab.id) {
        countEl.textContent = '0';
        return;
      }

      chrome.tabs.sendMessage(tab.id, { type: 'GET_HIDDEN_COUNT' }, (response) => {
        if (chrome.runtime.lastError) {
          countEl.textContent = '0';
          return;
        }
        if (response && typeof response.count === 'number') {
          countEl.textContent = response.count.toString();
          if (response.mode) {
            if (response.mode === 'hard') {
              hardRadio.checked = true;
            } else {
              softRadio.checked = true;
            }
          }
          if (typeof response.enabled === 'boolean') {
            currentEnabled = response.enabled;
            updatePowerButton();
          }
        }
      });
    } catch (e) {
      countEl.textContent = '0';
    }
  }

  async function saveMode(mode) {
    if (!currentEnabled) return;
    try {
      await storage.local.set({ mode });
      const ok = await sendMessageToContentScript({ type: 'SET_MODE', mode });
      if (ok) {
        updateCount();
      }
    } catch (e) {
      console.error('Failed to save mode:', e);
    }
  }

  function toggleEnabled() {
    currentEnabled = !currentEnabled;
    updatePowerButton();
    storage.local.set({ enabled: currentEnabled });
    sendMessageToContentScript({ type: 'SET_ENABLED', enabled: currentEnabled });
    updateCount();
  }

  softRadio.addEventListener('change', () => {
    if (softRadio.checked) saveMode('soft');
  });

  hardRadio.addEventListener('change', () => {
    if (hardRadio.checked) saveMode('hard');
  });

  powerBtn.addEventListener('click', toggleEnabled);

  document.addEventListener('DOMContentLoaded', () => {
    loadMode();
    loadEnabled();
    updateCount();
  });
})();
