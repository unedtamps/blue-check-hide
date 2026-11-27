(function () {
  'use strict';

  if (window.__blueCheckInterceptorInstalled) return;
  window.__blueCheckInterceptorInstalled = true;

  const CONFIG_KEY = '__blueCheckHideConfig';

  function loadConfig() {
    try {
      const raw = window.localStorage.getItem(CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          enabled: parsed.enabled !== false,
          mode: parsed.mode || 'soft',
        };
      }
    } catch (e) {}
    return { enabled: true, mode: 'soft' };
  }

  let config = loadConfig();

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.type === 'BLUE_CHECK_CONFIG') {
      config = {
        enabled: event.data.enabled !== false,
        mode: event.data.mode || 'soft',
      };
      try {
        window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
      } catch (e) {}
    }
  });

  function shouldFilterHard() {
    return config.enabled && config.mode === 'hard';
  }

  function unwrapTweetResult(result) {
    if (!result || typeof result !== 'object') return null;
    if (result.__typename === 'TweetWithVisibilityResults' && result.tweet) {
      return result.tweet;
    }
    return result;
  }

  function isUserVerified(user) {
    if (!user || typeof user !== 'object') return false;
    if (user.is_blue_verified === true || user.isBlueVerified === true) return true;
    if (user.verification && (user.verification.verified === true || user.verification.is_blue_verified === true)) {
      return true;
    }
    if (user.legacy && user.legacy.verified === true) return true;
    return false;
  }

  function isTweetResultVerified(rawResult) {
    const tweet = unwrapTweetResult(rawResult);
    if (!tweet) return false;

    const legacy = tweet.legacy;
    const retweetRaw =
      (legacy &&
        (legacy.retweeted_status_results ||
          legacy.retweeted_status_result ||
          legacy.retweetedStatusResults ||
          legacy.retweetedStatusResult)) ||
      tweet.retweeted_status_results ||
      tweet.retweeted_status_result ||
      tweet.retweetedStatusResults ||
      tweet.retweetedStatusResult;
    const displayedTweet = retweetRaw && retweetRaw.result ? unwrapTweetResult(retweetRaw.result) : tweet;
    if (!displayedTweet) return false;

    const core = displayedTweet.core;
    const userResults = core && (core.user_results || core.userResults);
    const user = userResults && userResults.result;
    return isUserVerified(user);
  }

  function getItemTweetResult(itemContent) {
    if (!itemContent || typeof itemContent !== 'object') return null;
    const tweetResults = itemContent.tweet_results || itemContent.tweetResults;
    return tweetResults && tweetResults.result ? tweetResults.result : null;
  }

  function isCursorEntry(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const id = entry.entryId || entry.entry_id || '';
    if (typeof id === 'string' && id.startsWith('cursor-')) return true;
    const content = entry.content;
    if (!content) return false;
    const type = content.entryType || content.__typename || '';
    return type === 'TimelineTimelineCursor';
  }

  function isEntryVerified(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (isCursorEntry(entry)) return false;

    const content = entry.content;
    if (!content || typeof content !== 'object') return false;

    // Single tweet entry (new Relay API uses content.content, legacy uses content.itemContent)
    const itemContent = content.content || content.itemContent || content.item_content;
    if (itemContent) {
      const tweetResult = getItemTweetResult(itemContent);
      if (tweetResult) {
        return isTweetResultVerified(tweetResult);
      }
    }

    // Conversation module (e.g. home-conversation-...): check the root/first tweet in module
    if (Array.isArray(content.items) && content.items.length > 0) {
      const firstItem = content.items[0];
      const firstItemContent =
        firstItem &&
        firstItem.item &&
        (firstItem.item.content || firstItem.item.itemContent || firstItem.item.item_content);
      const rootTweetResult = getItemTweetResult(firstItemContent);
      if (rootTweetResult && isTweetResultVerified(rootTweetResult)) {
        return true;
      }
    }

    return false;
  }

  function filterInstructions(node) {
    let removedCount = 0;

    function walk(obj) {
      if (!obj || typeof obj !== 'object') return;

      if (Array.isArray(obj)) {
        for (let i = 0; i < obj.length; i++) {
          walk(obj[i]);
        }
        return;
      }

      if (Array.isArray(obj.instructions)) {
        for (const instruction of obj.instructions) {
          if (!instruction || typeof instruction !== 'object') continue;
          if (Array.isArray(instruction.entries)) {
            const before = instruction.entries.length;
            instruction.entries = instruction.entries.filter((entry) => !isEntryVerified(entry));
            removedCount += before - instruction.entries.length;
          }
          if (instruction.entry && isEntryVerified(instruction.entry)) {
            instruction.entry = null;
            removedCount += 1;
          }
        }
      }

      const keys = Object.keys(obj);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (key === 'instructions') continue;
        walk(obj[key]);
      }
    }

    walk(node);
    return removedCount;
  }

  function isCandidateUrl(url) {
    if (typeof url !== 'string') return false;
    if (url.includes('TweetDetail')) return false;
    return url.includes('graphql') || url.includes('/i/api/');
  }

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);

    if (!shouldFilterHard()) return response;

    const req = args[0];
    const url = typeof req === 'string' ? req : req && req.url ? req.url : '';
    if (!isCandidateUrl(url)) return response;

    try {
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return response;

      const cloned = response.clone();
      const data = await cloned.json();
      const removed = filterInstructions(data);

      if (removed > 0) {
        window.postMessage({ type: 'BLUE_CHECK_API_HIDDEN', count: removed }, '*');
        const headers = new Headers(response.headers);
        headers.delete('content-length');
        return new Response(JSON.stringify(data), {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }
    } catch (e) {
      // Fall back to untouched response on any parse/filter error
    }

    return response;
  };
})();
