(function () {
  'use strict';

  const LEGACY_TWEET_SELECTOR = 'article[data-testid="tweet"]';
  const TWEET_SELECTOR = 'article[data-testid="tweet"], article';
  const LEGACY_USER_NAME_SELECTOR = '[data-testid="User-Name"]';
  const EMBEDDED_TWEET_SELECTOR = '[data-slot="embedded-tweet-frame"]';
  const VERIFIED_SELECTOR = [
    'svg[data-testid="icon-verified"]',
    'svg[aria-label="Verified account"]',
    'span[aria-label="Verified account"]',
    'svg use[href*="icon-verified"]',
  ].join(', ');

  const storage = typeof browser !== 'undefined' ? browser.storage : chrome.storage;

  let currentMode = 'soft';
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
      [data-blue-check-soft-col="true"] {
        position: relative !important;
      }
      [data-blue-check-blurred="true"] {
        filter: blur(14px) !important;
        opacity: 0.2 !important;
        pointer-events: none !important;
        user-select: none !important;
      }
      .blue-check-hidden-bar {
        position: absolute;
        top: 26px;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto;
      }
      .blue-check-hidden-bar.blue-check-focal-bar {
        top: 48px;
      }
      .blue-check-hidden-bar .blue-check-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 8px 14px;
        border: 1px solid rgb(47, 51, 54);
        border-radius: 12px;
        color: rgb(180, 186, 192);
        font-size: 14px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        background-color: rgba(0, 0, 0, 0.65);
        backdrop-filter: blur(6px);
      }
      .blue-check-hidden-bar.blue-check-expanded {
        top: auto;
        left: auto;
        right: 0;
        bottom: 28px;
        pointer-events: none;
      }
      .blue-check-hidden-bar.blue-check-expanded .blue-check-card {
        border: none;
        padding: 0;
        background: transparent;
        backdrop-filter: none;
      }
      .blue-check-hidden-bar.blue-check-expanded .blue-check-message {
        display: none;
      }
      .blue-check-hidden-bar .blue-check-message {
        white-space: nowrap;
      }
      .blue-check-view-btn {
        background: rgba(0, 0, 0, 0.72);
        border: 1px solid rgb(83, 100, 113);
        border-radius: 9999px;
        color: rgb(239, 243, 244);
        padding: 4px 12px;
        cursor: pointer;
        font-weight: 700;
        font-size: 13px;
        line-height: 1.3;
        white-space: nowrap;
        pointer-events: auto;
      }
      .blue-check-view-btn:hover {
        background: rgba(39, 44, 48, 0.9);
      }
      [data-blue-check-hard-hidden="true"] {
        display: none !important;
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

  function findFocalTweetFromAvatar(avatarEl) {
    if (!avatarEl || avatarEl.closest(EMBEDDED_TWEET_SELECTOR)) return null;
    if (avatarEl.closest('article')) return null;

    let el = avatarEl;
    let depth = 0;
    while (el && el.parentElement && depth < 5) {
      const parent = el.parentElement;
      const hasAuthorSibling = Array.from(parent.children).some(
        (sibling) =>
          sibling !== el &&
          sibling.querySelector('[data-anchor-to-hovered-child], .x-middot-group') !== null
      );
      if (hasAuthorSibling) {
        const container = parent.parentElement;
        if (container && container !== document.body && container !== document.documentElement) {
          container.dataset.blueCheckFocal = 'true';
          return container;
        }
        return null;
      }
      el = parent;
      depth += 1;
    }
    return null;
  }

  function isTweetElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.matches && el.matches(LEGACY_TWEET_SELECTOR)) return true;
    if (el.dataset && el.dataset.blueCheckFocal === 'true') return true;
    if (el.tagName !== 'ARTICLE') return false;
    if (el.closest(EMBEDDED_TWEET_SELECTOR)) return false;
    if (el.parentElement && el.parentElement.closest('article')) return false;
    return (
      el.querySelector('[data-post-avatar="true"]') !== null ||
      el.querySelector('[data-engagement-action]') !== null ||
      el.closest('[data-href*="/status/"]') !== null
    );
  }

  function findEnclosingTweet(node) {
    if (!node || !node.closest) return null;
    const legacy = node.closest(LEGACY_TWEET_SELECTOR);
    if (legacy) return legacy;

    const focal = node.closest('[data-blue-check-focal="true"]');
    if (focal) return focal;

    let article = node.closest('article');
    while (article) {
      if (isTweetElement(article)) return article;
      article = article.parentElement ? article.parentElement.closest('article') : null;
    }
    return null;
  }

  function getAllTweets(container) {
    const result = new Set();
    container.querySelectorAll(TWEET_SELECTOR).forEach((el) => {
      if (isTweetElement(el)) result.add(el);
    });
    container.querySelectorAll('[data-post-avatar="true"]').forEach((avatarEl) => {
      const focal = findFocalTweetFromAvatar(avatarEl);
      if (focal) result.add(focal);
    });
    return Array.from(result);
  }

  function getAuthorHeader(tweet) {
    const legacyHeader = tweet.querySelector(LEGACY_USER_NAME_SELECTOR);
    if (legacyHeader) return legacyHeader;

    const middotHeaders = tweet.querySelectorAll('.x-middot-group');
    for (const header of middotHeaders) {
      if (!header.closest(EMBEDDED_TWEET_SELECTOR)) {
        return header;
      }
    }

    const anchorHeaders = tweet.querySelectorAll('[data-anchor-to-hovered-child]');
    for (const header of anchorHeaders) {
      if (!header.closest(EMBEDDED_TWEET_SELECTOR)) {
        return header;
      }
    }
    return null;
  }

  function isAuthorVerified(tweet) {
    const authorHeader = getAuthorHeader(tweet);
    if (!authorHeader) return false;
    return authorHeader.querySelector(VERIFIED_SELECTOR) !== null;
  }

  function getTweetKey(tweet) {
    const linkWrapper = tweet.closest('[data-href]');
    if (linkWrapper) return linkWrapper.getAttribute('data-href') || '';
    const statusLink = tweet.querySelector('a[href*="/status/"]');
    return statusLink ? statusLink.getAttribute('href') || '' : '';
  }

  function getTweetLayout(tweet) {
    const authorHeader = getAuthorHeader(tweet);
    if (!authorHeader) return null;

    const legacyAvatar = tweet.querySelector('[data-testid="Tweet-User-Avatar"]');
    let avatarEl = legacyAvatar;
    if (!avatarEl) {
      const candidates = tweet.querySelectorAll('[data-post-avatar="true"]');
      for (const candidate of candidates) {
        if (!candidate.closest(EMBEDDED_TWEET_SELECTOR)) {
          avatarEl = candidate;
          break;
        }
      }
    }

    if (avatarEl) {
      let el = authorHeader;
      while (el && el.parentElement && el !== tweet) {
        const parent = el.parentElement;
        const hasAvatarSibling = Array.from(parent.children).some(
          (sibling) => sibling !== el && sibling.contains(avatarEl)
        );
        if (hasAvatarSibling) {
          const isFocalLayout =
            !legacyAvatar &&
            el.children.length === 1 &&
            parent.parentElement &&
            parent.parentElement.children.length > 1 &&
            (tweet === parent.parentElement || tweet.contains(parent.parentElement));

          if (isFocalLayout) {
            return {
              contentColumn: parent.parentElement,
              headerSection: parent,
              headerRow: null,
              hideOuterSiblings: true,
            };
          }

          const contentColumn = el;
          const headerSection = Array.from(contentColumn.children).find((child) =>
            child.contains(authorHeader)
          );
          let headerRow = null;
          if (!legacyAvatar && headerSection && headerSection !== authorHeader) {
            headerRow = Array.from(headerSection.children).find((child) =>
              child.contains(authorHeader)
            );
          }
          return { contentColumn, headerSection, headerRow, hideOuterSiblings: false };
        }
        el = parent;
      }
    }

    // Fallback for layouts without a separate avatar column (e.g. focal tweet detail view)
    let topChild = authorHeader;
    while (topChild && topChild.parentElement && topChild.parentElement !== tweet) {
      topChild = topChild.parentElement;
    }
    if (topChild && topChild.parentElement === tweet) {
      const headerRow =
        topChild !== authorHeader
          ? Array.from(topChild.children).find((child) => child.contains(authorHeader))
          : null;
      return { contentColumn: tweet, headerSection: topChild, headerRow };
    }

    return null;
  }

  function createPlaceholderBar(tweet) {
    const bar = document.createElement('div');
    bar.className = 'blue-check-hidden-bar';
    bar.dataset.blueCheckBar = 'true';

    const card = document.createElement('div');
    card.className = 'blue-check-card';

    const message = document.createElement('span');
    message.className = 'blue-check-message';
    message.textContent = 'Hidden post from blue-check user';

    const button = document.createElement('button');
    button.className = 'blue-check-view-btn';
    button.type = 'button';
    button.textContent = 'View';

    card.appendChild(message);
    card.appendChild(button);
    bar.appendChild(card);

    bar.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isHidden = tweet.dataset.blueCheckContentHidden === 'true';
      toggleTweetContent(tweet, !isHidden);
      bar.classList.toggle('blue-check-expanded', isHidden);
      button.textContent = isHidden ? 'Hide' : 'View';
    });

    return bar;
  }

  function setBlurred(el, blur) {
    if (blur) {
      el.dataset.blueCheckBlurred = 'true';
    } else {
      delete el.dataset.blueCheckBlurred;
    }
  }

  function toggleTweetContent(tweet, hide) {
    if (hide) {
      tweet.querySelectorAll('video').forEach((v) => v.pause());
    }

    const layout = getTweetLayout(tweet);
    if (layout) {
      const { contentColumn, headerSection, headerRow, hideOuterSiblings } = layout;

      if (headerSection && headerRow) {
        Array.from(headerSection.children).forEach((child) => {
          if (child === headerRow) return;
          if (child.dataset.blueCheckBar) return;
          setBlurred(child, hide);
        });
      }

      Array.from(contentColumn.children).forEach((child) => {
        if (child === headerSection) return;
        if (child.dataset.blueCheckBar) return;
        setBlurred(child, hide);
      });

      if (hideOuterSiblings && contentColumn !== tweet) {
        let cur = contentColumn;
        while (cur && cur.parentElement && cur !== tweet) {
          Array.from(cur.parentElement.children).forEach((sibling) => {
            if (sibling === cur) return;
            if (sibling.dataset.blueCheckBar) return;
            setBlurred(sibling, hide);
          });
          cur = cur.parentElement;
        }
      }
    }

    tweet.querySelectorAll(
      '[data-testid="tweetText"], [data-testid="tweetPhoto"], [data-testid="card.wrapper"]'
    ).forEach((el) => {
      if (el.closest('[role="link"][tabindex="0"]')) return;
      setBlurred(el, hide);
    });

    tweet.dataset.blueCheckContentHidden = hide ? 'true' : 'false';
  }

  function insertPlaceholderBar(tweet, placeholder) {
    const layout = getTweetLayout(tweet);
    const host = (layout && layout.contentColumn) || tweet;
    host.dataset.blueCheckSoftCol = 'true';
    if (layout && layout.hideOuterSiblings) {
      placeholder.classList.add('blue-check-focal-bar');
    }
    host.appendChild(placeholder);
  }

  function softHide(tweet) {
    if (tweet.dataset.blueCheckHidden === 'true') return;

    const placeholder = createPlaceholderBar(tweet);
    insertPlaceholderBar(tweet, placeholder);
    toggleTweetContent(tweet, true);

    tweet.dataset.blueCheckHidden = 'true';
    hiddenCount += 1;
  }

  function getHardHideTarget(tweet) {
    const virtualRow = tweet.closest('li[data-index]');
    if (virtualRow) {
      let el = tweet;
      while (el.parentElement && el.parentElement !== virtualRow) {
        el = el.parentElement;
      }
      return { target: el, isVirtual: true };
    }
    return { target: tweet, isVirtual: false };
  }

  function injectInterceptorIfNeeded() {
    if (typeof browser === 'undefined') return;
    if (document.getElementById('blue-check-interceptor-script')) return;
    const script = document.createElement('script');
    script.id = 'blue-check-interceptor-script';
    script.src = browser.runtime.getURL('interceptor.js');
    script.onload = () => script.remove();
    (document.head || document.documentElement).appendChild(script);
  }

  function syncHardModeAttr() {
    const payload = { enabled: currentEnabled, mode: currentMode };
    try {
      window.localStorage.setItem('__blueCheckHideConfig', JSON.stringify(payload));
    } catch (e) {}
    window.postMessage({ type: 'BLUE_CHECK_CONFIG', ...payload }, '*');
  }

  function hardHide(tweet) {
    if (tweet.dataset.blueCheckHidden === 'true') return;
    const { target } = getHardHideTarget(tweet);
    tweet.querySelectorAll('video').forEach((v) => v.pause());
    target.dataset.blueCheckHardHidden = 'true';
    tweet.dataset.blueCheckHidden = 'true';
    hiddenCount += 1;
  }

  function restoreHardHidden(tweet) {
    const { target } = getHardHideTarget(tweet);
    if (!target.dataset.blueCheckHardHidden) return false;
    delete target.dataset.blueCheckHardHidden;
    delete tweet.dataset.blueCheckHidden;
    delete tweet.dataset.blueCheckProcessed;
    return true;
  }

  function processTweet(tweet) {
    if (!isTweetElement(tweet)) return;
    if (!currentEnabled) return;

    const tweetKey = getTweetKey(tweet);
    if (
      tweet.dataset.blueCheckProcessed === 'true' &&
      (!tweetKey || tweet.dataset.blueCheckKey === tweetKey)
    ) {
      return;
    }

    if (tweet.dataset.blueCheckProcessed === 'true') {
      restoreSoftHidden(tweet);
      restoreHardHidden(tweet);
    }

    tweet.dataset.blueCheckProcessed = 'true';
    if (tweetKey) {
      tweet.dataset.blueCheckKey = tweetKey;
    }

    if (isAuthorVerified(tweet)) {
      if (currentMode === 'hard') {
        hardHide(tweet);
      } else {
        softHide(tweet);
      }
    } else if (restoreHardHidden(tweet)) {
      tweet.dataset.blueCheckProcessed = 'true';
    }
  }

  function scanContainer(container) {
    const tweets = getAllTweets(container);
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
          const targetTweet = findEnclosingTweet(mutation.target);
          if (targetTweet) {
            const currentKey = getTweetKey(targetTweet);
            if (
              currentKey &&
              targetTweet.dataset.blueCheckKey &&
              targetTweet.dataset.blueCheckKey !== currentKey
            ) {
              processTweet(targetTweet);
            } else if (targetTweet.dataset.blueCheckContentHidden === 'true') {
              toggleTweetContent(targetTweet, true);
              const layout = getTweetLayout(targetTweet);
              const bar = targetTweet.querySelector('[data-blue-check-bar="true"]');
              if (layout && layout.contentColumn && bar && bar.parentElement !== layout.contentColumn) {
                insertPlaceholderBar(targetTweet, bar);
              }
            } else if (
              currentEnabled &&
              targetTweet.dataset.blueCheckHidden !== 'true' &&
              isAuthorVerified(targetTweet)
            ) {
              if (currentMode === 'hard') {
                hardHide(targetTweet);
              } else {
                softHide(targetTweet);
              }
            }
          }
        }
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          if (isTweetElement(node)) {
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

    if (bar.parentNode) {
      delete bar.parentNode.dataset.blueCheckSoftCol;
      bar.parentNode.removeChild(bar);
    }

    toggleTweetContent(tweet, false);
    tweet.querySelectorAll('[data-blue-check-blurred="true"]').forEach((el) => {
      delete el.dataset.blueCheckBlurred;
    });

    delete tweet.dataset.blueCheckContentHidden;
    delete tweet.dataset.blueCheckHidden;
    delete tweet.dataset.blueCheckProcessed;
    return true;
  }

  function handleModeChange(newMode) {
    currentMode = newMode;
    syncHardModeAttr();
    hiddenCount = 0;

    getAllTweets(document).forEach((tweet) => {
      restoreSoftHidden(tweet);
      restoreHardHidden(tweet);
      delete tweet.dataset.blueCheckProcessed;
      delete tweet.dataset.blueCheckHidden;
      delete tweet.dataset.blueCheckContentHidden;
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
              '[data-blue-check-content-hidden="true"]'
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
    window.addEventListener('message', (event) => {
      if (event.source !== window || !event.data) return;
      if (event.data.type === 'BLUE_CHECK_API_HIDDEN' && typeof event.data.count === 'number') {
        hiddenCount += event.data.count;
      }
    });

    Promise.all([getMode(), getEnabled()]).then(([mode, enabled]) => {
      currentMode = mode;
      currentEnabled = enabled;
      syncHardModeAttr();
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
        syncHardModeAttr();
        if (!currentEnabled) {
          getAllTweets(document).forEach((tweet) => {
            restoreSoftHidden(tweet);
            restoreHardHidden(tweet);
            delete tweet.dataset.blueCheckProcessed;
            delete tweet.dataset.blueCheckHidden;
            delete tweet.dataset.blueCheckContentHidden;
          });
          hiddenCount = 0;
        } else {
          getAllTweets(document).forEach((tweet) => {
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

  injectInterceptorIfNeeded();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
