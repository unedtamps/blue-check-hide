(function () {
  'use strict';

  const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

  const softRadio = document.getElementById('mode-soft');
  const hardRadio = document.getElementById('mode-hard');
  const countEl = document.getElementById('hidden-count');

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

  async function sendModeToContentScript(mode) {
    try {
      const tab = await getCurrentTab();
      if (!tab || !tab.id) return false;

      return new Promise((resolve) => {
        chrome.tabs.sendMessage(tab.id, { type: 'SET_MODE', mode }, (response) => {
          if (chrome.runtime.lastError) {
            console.warn('Could not reach content script:', chrome.runtime.lastError.message);
            resolve(false);
            return;
          }
          resolve(response && response.ok);
        });
      });
    } catch (e) {
      return false;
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
        }
      });
    } catch (e) {
      countEl.textContent = '0';
    }
  }

  async function saveMode(mode) {
    try {
      await storage.local.set({ mode });
      const ok = await sendModeToContentScript(mode);
      if (ok) {
        updateCount();
      }
    } catch (e) {
      console.error('Failed to save mode:', e);
    }
  }

  softRadio.addEventListener('change', () => {
    if (softRadio.checked) saveMode('soft');
  });

  hardRadio.addEventListener('change', () => {
    if (hardRadio.checked) saveMode('hard');
  });

  document.addEventListener('DOMContentLoaded', () => {
    loadMode();
    updateCount();
  });
})();
