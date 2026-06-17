(function () {
  'use strict';

  const TWEET_SELECTOR = 'article[data-testid="tweet"]';
  const USER_NAME_SELECTOR = '[data-testid="User-Name"]';
  const VERIFIED_SELECTOR = 'svg[data-testid="icon-verified"], svg[aria-label="Verified account"]';

  const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

  let currentMode = 'hard';
  let currentEnabled = true;
  let hiddenCount = 0;
  let observer = null;
  let lastUrl = location.href;

  const STYLE_ID = 'blue-check-hide-styles';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .blue-check-hidden-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 16px;
        border: 1px solid rgb(47, 51, 54);
        border-radius: 12px;
        margin: 8px 0;
        color: rgb(113, 118, 123);
        font-size: 15px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        background-color: transparent;
      }
      .blue-check-hidden-bar .blue-check-message {
        flex: 1;
        margin-right: 12px;
      }
      .blue-check-view-btn {
        background: transparent;
        border: 1px solid rgb(83, 100, 113);
        border-radius: 9999px;
        color: rgb(239, 243, 244);
        padding: 4px 12px;
        cursor: pointer;
        font-weight: 700;
        font-size: 14px;
        line-height: 1.3;
        white-space: nowrap;
      }
      .blue-check-view-btn:hover {
        background: rgba(239, 243, 244, 0.1);
      }
    `;
    document.head.appendChild(style);
  }

  async function getMode() {
    try {
      const result = await storage.local.get('mode');
      return result.mode || 'soft';
    } catch (e) {
      return 'soft';
    }
  }

  async function getEnabled() {
    try {
      const result = await storage.local.get('enabled');
      return result.enabled !== false;
    } catch (e) {
      return true;
    }
  }

  function isAuthorVerified(tweet) {
    const authorName = tweet.querySelector(USER_NAME_SELECTOR);
    if (!authorName) return false;
    return authorName.querySelector(VERIFIED_SELECTOR) !== null;
  }

  function getContentColumn(tweet) {
    const userNameEl = tweet.querySelector(USER_NAME_SELECTOR);
    const avatarEl = tweet.querySelector('[data-testid="Tweet-User-Avatar"]');
    if (!userNameEl || !avatarEl) return null;

    let el = userNameEl;
    while (el && el.parentElement) {
      const parent = el.parentElement;
      const hasAvatarSibling = Array.from(parent.children).some(
        (sibling) => sibling !== el && sibling.contains(avatarEl)
      );
      if (hasAvatarSibling) return el;
      el = parent;
    }
    return null;
  }

  function createPlaceholderBar(tweet) {
    const bar = document.createElement('div');
    bar.className = 'blue-check-hidden-bar';
    bar.dataset.blueCheckBar = 'true';

    const message = document.createElement('span');
    message.className = 'blue-check-message';
    message.textContent = 'Hidden post from blue-check user';

    const button = document.createElement('button');
    button.className = 'blue-check-view-btn';
    button.type = 'button';
    button.textContent = 'View';

    bar.appendChild(message);
    bar.appendChild(button);

    button.addEventListener('click', () => {
      const isHidden = tweet.dataset.blueCheckContentHidden === 'true';
      toggleTweetContent(tweet, !isHidden);
      button.textContent = isHidden ? 'Hide' : 'View';
    });

    return bar;
  }

  function toggleTweetContent(tweet, hide) {
    const contentColumn = getContentColumn(tweet);
    if (contentColumn) {
      Array.from(contentColumn.children).forEach((child, i) => {
        if (i === 0) return;
        if (child.dataset.blueCheckBar) return;
        child.style.display = hide ? 'none' : '';
      });
    }

    tweet.querySelectorAll(
      '[data-testid="tweetText"], [data-testid="tweetPhoto"], [data-testid="card.wrapper"]'
    ).forEach((el) => {
      if (el.closest('[role="link"][tabindex="0"]')) return;
      el.style.display = hide ? 'none' : '';
    });

    tweet.dataset.blueCheckContentHidden = hide ? 'true' : 'false';
  }

  function softHide(tweet) {
    if (tweet.dataset.blueCheckHidden === 'true') return;

    const placeholder = createPlaceholderBar(tweet);
    const contentColumn = getContentColumn(tweet);
    if (contentColumn && contentColumn.children.length > 1) {
      contentColumn.insertBefore(placeholder, contentColumn.children[1]);
    } else if (contentColumn) {
      contentColumn.appendChild(placeholder);
    } else {
      tweet.appendChild(placeholder);
    }
    toggleTweetContent(tweet, true);

    tweet.dataset.blueCheckHidden = 'true';
    hiddenCount += 1;
  }

  function hardHide(tweet) {
    if (tweet.dataset.blueCheckHidden === 'true') return;
    tweet.dataset.blueCheckHidden = 'true';
    tweet.remove();
    hiddenCount += 1;
  }

  function processTweet(tweet) {
    if (tweet.dataset.blueCheckProcessed === 'true') return;

    if (!currentEnabled) return;

    tweet.dataset.blueCheckProcessed = 'true';

    if (isAuthorVerified(tweet)) {
      if (currentMode === 'hard') {
        hardHide(tweet);
      } else {
        softHide(tweet);
      }
      return;
    }
  }

  function scanContainer(container) {
    const tweets = container.querySelectorAll(TWEET_SELECTOR);
    tweets.forEach(processTweet);
  }

  function observeTimeline() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }

    const timeline = document.body;
    if (!timeline) return;

    scanContainer(document);

    observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          const targetTweet = mutation.target.closest
            ? mutation.target.closest(TWEET_SELECTOR)
            : null;
          if (targetTweet) {
            if (targetTweet.dataset.blueCheckContentHidden === 'true') {
              toggleTweetContent(targetTweet, true);
              const contentColumn = getContentColumn(targetTweet);
              const bar = targetTweet.querySelector('[data-blue-check-bar="true"]');
              if (contentColumn && bar && bar.parentElement !== contentColumn) {
                contentColumn.insertBefore(bar, contentColumn.children[1] || null);
              }
            }

          }
        }
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          if (node.matches && node.matches(TWEET_SELECTOR)) {
            processTweet(node);
          }
          if (node.querySelectorAll) {
            scanContainer(node);
          }
        });
      });
    });

    observer.observe(timeline, { childList: true, subtree: true });
  }

  function restoreSoftHidden(tweet) {
    const bar = tweet.querySelector('[data-blue-check-bar="true"]');
    if (!bar) return false;

    if (bar.parentNode) bar.parentNode.removeChild(bar);

    const contentColumn = getContentColumn(tweet);
    if (contentColumn) {
      Array.from(contentColumn.children).forEach((child) => {
        child.style.display = '';
      });
    }

    delete tweet.dataset.blueCheckContentHidden;
    delete tweet.dataset.blueCheckHidden;
    delete tweet.dataset.blueCheckProcessed;
    return true;
  }

  function handleModeChange(newMode) {
    currentMode = newMode;
    hiddenCount = 0;

    document.querySelectorAll(TWEET_SELECTOR).forEach((tweet) => {
      const wasSoftHidden = restoreSoftHidden(tweet);
      if (currentMode === 'hard' && isAuthorVerified(tweet)) {
        hardHide(tweet);
      } else if (currentMode === 'soft' && isAuthorVerified(tweet) && !wasSoftHidden) {
        softHide(tweet);
      }
    });

    scanContainer(document);
  }

  function watchUrlChanges() {
    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        hiddenCount = 0;
        [500, 1500, 3000].forEach((delay) => {
          setTimeout(() => {
            document.querySelectorAll(
              `${TWEET_SELECTOR}[data-blue-check-content-hidden="true"]`
            ).forEach((tweet) => {
              toggleTweetContent(tweet, true);
            });
            scanContainer(document);
          }, delay);
        });
      }
    }, 500);
  }

  function init() {
    injectStyles();
    Promise.all([getMode(), getEnabled()]).then(([mode, enabled]) => {
      currentMode = mode;
      currentEnabled = enabled;
      observeTimeline();
      watchUrlChanges();
    });

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.type === 'GET_HIDDEN_COUNT') {
        sendResponse({ count: hiddenCount, mode: currentMode, enabled: currentEnabled });
        return true;
      }
      if (request.type === 'SET_MODE') {
        handleModeChange(request.mode);
        sendResponse({ ok: true, mode: currentMode });
        return true;
      }
      if (request.type === 'SET_ENABLED') {
        currentEnabled = request.enabled;
        if (!currentEnabled) {
          document.querySelectorAll(TWEET_SELECTOR).forEach((tweet) => {
            restoreSoftHidden(tweet);
            delete tweet.dataset.blueCheckProcessed;
          });
          hiddenCount = 0;
        } else {
          document.querySelectorAll(TWEET_SELECTOR).forEach((tweet) => {
            delete tweet.dataset.blueCheckProcessed;
            delete tweet.dataset.blueCheckHidden;
            delete tweet.dataset.blueCheckContentHidden;
          });
          hiddenCount = 0;
          scanContainer(document);
        }
        sendResponse({ ok: true, enabled: currentEnabled });
        return true;
      }
      if (request.type === 'PING') {
        sendResponse({ ok: true });
        return true;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
