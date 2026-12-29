(() =>  {
    // XXX Temporary dev helper: visit https://x.com/i/xweb to force the new xweb UI on rweb accounts
    const findRouter = () => {
        const visited = new Set();
        for (const el of [document.querySelector('main'), document.querySelector('article'), document]) {
            if (!el) continue;
            for (const key of Object.keys(el)) {
                if (!/^__react(?:Fiber|Container)\$/.test(key)) continue;
                let fiber = el[key];
                while (fiber?.return) fiber = fiber.return;
                const root = fiber?.stateNode?.current;
                if (!root) continue;
                const stack = [root];
                while (stack.length) {
                    const node = stack.pop();
                    if (!node || visited.has(node)) continue;
                    visited.add(node);
                    for (const candidate of [node.memoizedProps?.router, node.memoizedProps?.value]) {
                        if (typeof candidate?.navigate === 'function' &&
                            typeof candidate?.subscribe === 'function' &&
                            typeof candidate?.options?.context?.relayEnvironment?.getStore === 'function') {
                            return candidate;
                        }
                    }
                    if (node.sibling) stack.push(node.sibling);
                    if (node.child) stack.push(node.child);
                }
            }
        }
        return null;
    };

    if (location.origin === 'https://x.com' && /^\/i\/xweb\/?$/.test(location.pathname)) {
        location.replace('/i/oauth2/authorize');
        return;
    }

    if (location.origin === 'https://x.com' &&
        /^\/i\/oauth2\/authorize\/?$/.test(location.pathname) &&
        !location.search && !location.hash) {
        let attempts = 0;
        const tryNavigate = () => {
            const router = findRouter();
            if (router) {
                router.navigate({ to: '/home', replace: true }).catch((e) => {
                    console.error('[TI xweb entry] Failed to navigate to /home:', e);
                });
            } else if (++attempts < 150) {
                setTimeout(tryNavigate, 100);
            }
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', tryNavigate, { once: true });
        } else {
            tryNavigate();
        }
    }

    /** @type {Map<string, string>} */
    const USER_CACHE = new Map();

    const getQualities = (variants) => {
        if (!Array.isArray(variants)) return undefined;
        const mp4s = variants
            .filter(v => v && (v.content_type === 'video/mp4' || v.contentType === 'video/mp4') && v.url)
            .sort((x, y) => (+(y.bitrate ?? 0)) - (+(x.bitrate ?? 0)));
        if (mp4s.length > 0) return mp4s.map(v => v.url);
        const hls = variants.filter(v => v && v.url && (v.content_type === 'application/x-mpegURL' || v.url.includes('.m3u8')));
        if (hls.length > 0) return hls.map(v => v.url);
        return undefined;
    };

    /** @param {InterceptedTweets} intercepted */
    const postNewData = (intercepted) => {
        if (!intercepted) return;
        window.dispatchEvent(new CustomEvent('ti-window-twt-data', {
            detail: JSON.stringify(intercepted), // prevent it being mutable
            bubbles: false,
            cancelable: false,
            composed: false
        }));
    };

    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
        const xhr = this;

        this.addEventListener('readystatechange',  () => {
            if (
                xhr.readyState === 4 && xhr.status === 200
                && (xhr.responseType === 'text' || xhr.responseType === '')
                && xhr.getResponseHeader('Content-Type')?.includes('application/json')
            ) {
                try {
                    postNewData(findTweets(JSON.parse(xhr.responseText)));
                } catch (e) {
                    console.error("Error in intercepted request handling: ", e);
                }
            }
        });
        return originalSend.call(this, body);
    };

    // Intercept window.fetch for xweb (Relay GraphQL) and newer endpoints
    if (typeof window.fetch === 'function') {
        const originalFetch = window.fetch;
        window.fetch = function (...args) {
            const promise = originalFetch.apply(this, args);
            promise.then((response) => {
                try {
                    if (response && response.ok && response.headers.get('Content-Type')?.includes('application/json')) {
                        response.clone().json().then((json) => {
                            try {
                                postNewData(findTweets(json));
                            } catch (e) {
                                console.error("Error in intercepted fetch handling: ", e);
                            }
                        }).catch(() => {});
                    }
                } catch {}
            }).catch(() => {});
            return promise;
        };
    }

    /**
     * @param tweet
     * @returns {MediaTransfer | void}
     */
    function getMediaFromTweetResult(tweet) {
        if (tweet.extended_entities) { // this would be the notification timeline ones, idk where else
            return mediaFromTweet(tweet.id_str, tweet.extended_entities.media,
                tweet.user?.id_str ?? tweet.user_id_str, tweet.user?.screen_name);
        } else { // most other tweets
            let tweetMedia;
            if (Array.isArray(tweet)) { // my custom type
                tweetMedia = tweet[1];
                tweet = tweet[0];
            }

            tweet = tweet.tweet ?? tweet;
            if (tweet) {
                let id = tweet.rest_id;
                let username = tweet.core?.user_results?.result?.core?.screen_name
                    ?? tweet.core?.user_results?.result?.legacy?.screen_name;
                const legacy = tweet.legacy;
                let user_id = legacy?.user_id_str ?? tweet.core?.user_results?.result?.rest_id;
                let retweet = legacy?.retweeted_status_result?.result ?? tweet.retweeted_status_result?.result;
                if (retweet) {
                    retweet = retweet.tweet ?? retweet;
                    id = retweet?.rest_id ?? id;
                    user_id = retweet?.legacy?.user_id_str ?? retweet?.core?.user_results?.result?.rest_id ?? user_id;
                    username = retweet?.core?.user_results?.result?.core?.screen_name
                        ?? retweet?.core?.user_results?.result?.legacy?.screen_name
                        ?? username;
                }
                if (!tweetMedia) {
                    tweetMedia = retweet?.legacy?.extended_entities?.media
                        ?? retweet?.media_entities2
                        ?? retweet?.media_entities
                        ?? legacy?.extended_entities?.media
                        ?? tweet.media_entities2
                        ?? tweet.media_entities;
                }

                return mediaFromTweet(id, tweetMedia, user_id, username);
            }
        }
    }

    const usernameReplaceRegex = /\/[^\/]+\/status/;
    function mediaFromTweet(id, media, user_id, user_name) {
        if (id && Array.isArray(media) && media.length > 0) {
            const username = user_name ?? USER_CACHE.get(user_id);
            const usernameReplaceStr = `/${username}/status`;
            if (!username) console.warn("No username found for user_id: ", user_id, " Tweet id: ", id);
            // has media
            /** @type {MediaItem[]} */
            const mediaInfo = [];
            for (let index = 1; index <= media.length; ++index) {
                const item = media[index - 1];
                if (!item) continue;
                const {media_url_https, video_info, type, expanded_url} = item;
                const fallbackUrl = username
                    ? `https://x.com/${username}/status/${id}/${type === 'photo' ? 'photo' : 'video'}/${index}`
                    : `https://x.com/i/status/${id}/${type === 'photo' ? 'photo' : 'video'}/${index}`;
                const baseExpanded = expanded_url || fallbackUrl;
                /** @type {MediaItem} */
                const info = {
                    index,
                    save_id: `${id}-${index}`,
                    url: '',
                    type: 'Image',
                    tweetURL: (username)
                        ? baseExpanded.replace(usernameReplaceRegex, usernameReplaceStr).replace("{ID}", id)
                        : baseExpanded.replace("{ID}", id)
                };
                switch (type) {
                    case 'photo': {
                        const lastDot = media_url_https?.lastIndexOf('.');
                        const lastSlash = media_url_https?.lastIndexOf('/');
                        if (lastDot > lastSlash) {
                            info.url = `${media_url_https?.substring(0, lastDot)}?format=${media_url_https?.substring(lastDot + 1)}&name=orig`;
                        } else {
                            info.url = media_url_https;
                        }
                        break;
                    }
                    case 'video':
                    case 'animated_gif': {
                        const qualities = getQualities(video_info?.variants);
                        info.url = qualities?.[0];
                        info.url_lowres = qualities?.[qualities.length - 1];
                        info.type = 'Video';
                        info.isGif = (type === 'animated_gif');
                        break;
                    }
                }
                mediaInfo.push(info);
            }
            if (mediaInfo.length > 0) return [id, mediaInfo];
        }
    }

    /**
     * Searching result object containing the data captured in intercepted request.
     */
    class InterceptedTweets {
        /**
         * List of tweet media transfers.
         * @type {MediaTransfer[]}
         */
        media = [];
        /**
         * List of tweets containing pieces of media.
         * @type {object[]}
         */
        mediaTweets = [];
        /**
         * List of tweet IDs and the quoted tweet IDs.
         * @type {[tweetId, tweetId][]}
         */
        quotes = [];
        /**
         * List of twitter shortened url's and their original url's.
         * @type {[string, string][]}
         */
        urls = [];
    }

    /**
     * Walk over the intercepted object and find all tweets mentioned in it. This function walks over the object
     * recursively.
     * Has a side effect of caching user id's to usernames
     *
     * @param {object} obj Object to walk over.
     *
     * @returns {InterceptedTweets} Final result of all intercepted tweets.
     */
    const findTweets = (() => {
        let result = new InterceptedTweets();
        const choice_regex = /^choice([1-4])_image_original$/;
        const KeysToCheck = ['media', 'quotes', 'urls'];

        const _findTweets = (obj, parent) => {
            if (obj && typeof obj === 'object') {
                if (obj.__typename === 'User' && obj.rest_id && obj.core?.screen_name && !(USER_CACHE.has(obj.rest_id))) {
                    USER_CACHE.set(obj.rest_id, obj.core.screen_name);
                }

                if (obj.screen_name && obj.id_str && !(USER_CACHE.has(obj.rest_id))) {
                    USER_CACHE.set(obj.id_str, obj.screen_name);
                }

                if ((obj.__typename === 'Tweet' && (obj.legacy?.extended_entities?.media || obj.media_entities2?.length || obj.media_entities?.length))
                    || (obj.__typename === 'TweetWithVisibilityResults' && (obj.tweet?.legacy?.extended_entities?.media || obj.tweet?.media_entities2?.length || obj.tweet?.media_entities?.length))
                    || (parent !== 'legacy' && obj.extended_entities?.media)) {
                    result.mediaTweets.push(obj);
                }

                if (obj.__typename === 'Tweet' && obj.rest_id && (obj.quoted_status_result?.result?.rest_id || obj.quoted_tweet_results?.result?.rest_id)) {
                    result.quotes.push([obj.rest_id, obj.quoted_status_result?.result?.rest_id ?? obj.quoted_tweet_results?.result?.rest_id]);
                }

                if (obj.__typename === 'Tweet' && Array.isArray(obj.card?.legacy?.binding_values)) {
                    const media_tweets = [obj, []];

                    for (const entry of obj.card.legacy.binding_values) {
                        if (typeof entry !== 'object' ||
                            typeof entry.key !== 'string' ||
                            !entry.key.startsWith('choice') ||
                            typeof entry.value !== 'object' ||
                            entry.value.type !== 'IMAGE' ||
                            typeof entry.value.image_value !== 'object' ||
                            typeof entry.value.image_value.url !== 'string') continue;

                        const match = entry.key.match(choice_regex);
                        if (!match) continue;
                        media_tweets[1].push({
                            index: Number(match[1]),
                            type: 'photo',
                            expanded_url: `https://x.com/lol/status/{ID}/photo/${match[1]}`,
                            media_url_https: entry.value.image_value.url
                        });
                    }

                    if (media_tweets[1].length > 0) {
                        media_tweets[1].sort((a, b) => a.index - b.index);
                        for (const tweet of media_tweets[1]) delete tweet.index;
                        result.mediaTweets.push(media_tweets);
                    }
                }

                // fallback for quoted_status_result in legacy
                if (obj.quoted_status_id_str && obj.id_str) {
                    result.quotes.push([obj.id_str, obj.quoted_status_id_str]);
                }

                if (obj.url && obj.expanded_url && obj.url.startsWith('https://t.co/')) {
                    result.urls.push([obj.url, obj.expanded_url]);
                }

                for (const key in obj) {
                    _findTweets(obj[key], key);
                }
            }
        };

        return (obj) => {
            result = new InterceptedTweets();

            _findTweets(obj, null);
            for (const m of result.mediaTweets) {
                const maybeMediaTransfer = getMediaFromTweetResult(m);
                maybeMediaTransfer && result.media.push(maybeMediaTransfer);
            }
            result.mediaTweets.length = 0;
            delete result.mediaTweets;

            for (const k of KeysToCheck) if (result[k].length > 0) return result;
        };
    })();

    // Relay store reader for xweb (covers SSR-hydrated tweets that never went through fetch/XHR)
    const RelayReader = (() => {
        let cachedRouter = null;
        let lastSource = null;
        const tweetKeyIndex = new Map();
        let indexed = false;

        const getSource = () => {
            cachedRouter ||= findRouter();
            const source = cachedRouter?.options?.context?.relayEnvironment?.getStore()?.getSource();
            if (typeof source?.get !== 'function') return null;
            if (source !== lastSource) {
                lastSource = source;
                tweetKeyIndex.clear();
                indexed = false;
            }
            return source;
        };

        const follow = (source, val) => {
            if (!val || typeof val !== 'object') return val;
            if (typeof val.__ref === 'string') return source.get(val.__ref);
            if (Array.isArray(val.__refs)) return val.__refs.map((ref) => source.get(ref)).filter(Boolean);
            return val;
        };

        const at = (source, record, ...fields) => {
            let cur = follow(source, record);
            for (const field of fields) {
                if (!cur || typeof cur !== 'object') return null;
                cur = follow(source, cur[field]);
            }
            return cur ?? null;
        };

        const getTweetRecord = (source, tweetId) => {
            const idStr = String(tweetId);
            let record = null;
            try {
                record = source.get(btoa(`Tweet:${idStr}`));
            } catch {}
            if (record?.__typename === 'Tweet' && String(record.rest_id) === idStr) return record;

            const resultsRec = source.get(`TweetResults:${idStr}`);
            if (resultsRec) {
                const res = at(source, resultsRec, 'result');
                const unwrapped = res ? (at(source, res, 'tweet') || res) : null;
                if (unwrapped?.__typename === 'Tweet' && String(unwrapped.rest_id) === idStr) return unwrapped;
            }

            let key = tweetKeyIndex.get(idStr);
            if (!key && typeof source.getRecordIDs === 'function') {
                for (const k of source.getRecordIDs()) {
                    const r = source.get(k);
                    if (r?.__typename === 'Tweet' && r.rest_id) {
                        tweetKeyIndex.set(String(r.rest_id), k);
                    }
                }
                indexed = true;
                key = tweetKeyIndex.get(idStr);
            }
            return key ? source.get(key) : null;
        };

        const extractMediaEntities = (source, tweet) => {
            const rawList = at(source, tweet, 'media_entities2')
                || at(source, tweet, 'media_entities')
                || at(source, tweet, 'legacy', 'extended_entities', 'media')
                || at(source, tweet, 'legacy', 'entities', 'media');
            if (!Array.isArray(rawList) || rawList.length === 0) return null;

            return rawList.map((entity) => {
                const e = follow(source, entity);
                if (!e) return null;
                const videoInfoRec = at(source, e, 'video_info');
                let video_info;
                if (videoInfoRec) {
                    const variantsRaw = at(source, videoInfoRec, 'variants');
                    const variants = Array.isArray(variantsRaw)
                        ? variantsRaw.map(v => follow(source, v)).filter(Boolean)
                        : [];
                    video_info = { variants };
                }
                return {
                    type: e.type,
                    media_url_https: e.media_url_https,
                    expanded_url: e.expanded_url,
                    video_info
                };
            }).filter(Boolean);
        };

        const extractUsername = (source, tweet) => {
            const result = at(source, tweet, 'core', 'user_results', 'result');
            const user = at(source, result, 'user') || result;
            return at(source, user, 'core', 'screen_name')
                || at(source, user, 'legacy', 'screen_name')
                || user?.screen_name
                || null;
        };

        const readTweet = (tweetId) => {
            const source = getSource();
            if (!source) return null;
            const tweet = getTweetRecord(source, tweetId);
            if (!tweet) return null;

            const intercepted = new InterceptedTweets();

            // Check retweet
            const rtResult = at(source, tweet, 'retweeted_status_result', 'result')
                || at(source, tweet, 'legacy', 'retweeted_status_result', 'result')
                || at(source, tweet, 'retweeted_tweet_results', 'result');
            const rtTweet = rtResult ? (at(source, rtResult, 'tweet') || rtResult) : null;
            const targetTweet = rtTweet?.rest_id ? rtTweet : tweet;

            const username = extractUsername(source, targetTweet) || extractUsername(source, tweet);
            const userId = at(source, targetTweet, 'core', 'user_results', 'result', 'rest_id')
                || at(source, targetTweet, 'legacy', 'user_id_str');
            if (username && userId) USER_CACHE.set(String(userId), username);

            const mediaEntities = extractMediaEntities(source, targetTweet);
            if (mediaEntities && mediaEntities.length > 0) {
                const transfer = mediaFromTweet(String(tweetId), mediaEntities, userId, username);
                if (transfer) intercepted.media.push(transfer);
                if (targetTweet.rest_id && String(targetTweet.rest_id) !== String(tweetId)) {
                    const rtTransfer = mediaFromTweet(String(targetTweet.rest_id), mediaEntities, userId, username);
                    if (rtTransfer) intercepted.media.push(rtTransfer);
                }
            }

            // Quoted tweet
            const qtResult = at(source, targetTweet, 'quoted_status_result', 'result')
                || at(source, targetTweet, 'quoted_tweet_results', 'result');
            const qtTweet = qtResult ? (at(source, qtResult, 'tweet') || qtResult) : null;
            const quotedId = qtTweet?.rest_id || at(source, targetTweet, 'legacy', 'quoted_status_id_str');
            if (quotedId) {
                intercepted.quotes.push([String(tweetId), String(quotedId)]);
                // Also proactively extract quoted tweet's media if present
                const qtMedia = extractMediaEntities(source, qtTweet);
                if (qtMedia && qtMedia.length > 0) {
                    const qtUser = extractUsername(source, qtTweet);
                    const qtUserId = at(source, qtTweet, 'core', 'user_results', 'result', 'rest_id');
                    const qtTransfer = mediaFromTweet(String(quotedId), qtMedia, qtUserId, qtUser);
                    if (qtTransfer) intercepted.media.push(qtTransfer);
                }
            }

            // URLs
            const urls = at(source, targetTweet, 'entities', 'urls')
                || at(source, targetTweet, 'legacy', 'entities', 'urls');
            if (Array.isArray(urls)) {
                for (const u of urls) {
                    const rec = follow(source, u);
                    if (rec?.url && rec?.expanded_url && rec.url.startsWith('https://t.co/')) {
                        intercepted.urls.push([rec.url, rec.expanded_url]);
                    }
                }
            }

            delete intercepted.mediaTweets;
            if (intercepted.media.length > 0 || intercepted.quotes.length > 0 || intercepted.urls.length > 0) {
                return intercepted;
            }
            return null;
        };

        return { readTweet };
    })();

    const pendingRelayRetries = new Set();
    const RELAY_RETRY_DELAYS = [100, 250, 500, 1000, 2000, 3000];

    const requestRelayWithRetry = (tweetId, attempt = 0) => {
        try {
            const data = RelayReader.readTweet(tweetId);
            if (data) {
                pendingRelayRetries.delete(tweetId);
                postNewData(data);
                return;
            }
        } catch (err) {
            console.error('[TI RelayReader] Error reading tweet:', err);
        }
        if (attempt < RELAY_RETRY_DELAYS.length) {
            setTimeout(() => requestRelayWithRetry(tweetId, attempt + 1), RELAY_RETRY_DELAYS[attempt]);
        } else {
            pendingRelayRetries.delete(tweetId);
        }
    };

    window.addEventListener('ti-request-tweet-data', (e) => {
        const tweetId = typeof e.detail === 'string' ? e.detail : null;
        if (!tweetId || pendingRelayRetries.has(tweetId)) return;
        pendingRelayRetries.add(tweetId);
        requestRelayWithRetry(tweetId, 0);
    });

    // Settings synced from content script (twitter_improvements.js)
    const mainSettings = {
        remove_tracking_links: true,
        dont_open_keyboard_on_dm_return: false
    };

    const applyMainSettings = (raw) => {
        if (!raw) return;
        try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (typeof parsed?.remove_tracking_links === 'boolean') {
                mainSettings.remove_tracking_links = parsed.remove_tracking_links;
            }
            if (typeof parsed?.dont_open_keyboard_on_dm_return === 'boolean') {
                mainSettings.dont_open_keyboard_on_dm_return = parsed.dont_open_keyboard_on_dm_return;
            }
        } catch {}
    };

    try {
        applyMainSettings(localStorage.getItem('ti_main_settings'));
    } catch {}

    window.addEventListener('ti-settings-sync', (e) => {
        applyMainSettings(e.detail);
    });

    const getDeepActiveElement = () => {
        let el = document.activeElement;
        while (el && el.shadowRoot && el.shadowRoot.activeElement) {
            el = el.shadowRoot.activeElement;
        }
        return el;
    };

    // --- Global tracking link removal ---
    const TWITTER_LINK_RE = /^https?:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com(?:\/[^\s]*)?$/i;
    const TWITTER_STATUS_LINK_RE = /^https?:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/[^/\s]+\/status\/\d+/i;

    const stripTwitterQuery = (text) => {
        if (typeof text !== 'string') return text;
        const trimmed = text.trim();
        if (!TWITTER_LINK_RE.test(trimmed)) return text;
        const qIdx = trimmed.indexOf('?');
        return qIdx === -1 ? text : trimmed.slice(0, qIdx);
    };

    if (typeof Clipboard !== 'undefined' && typeof Clipboard.prototype.writeText === 'function') {
        const origWriteText = Clipboard.prototype.writeText;
        Clipboard.prototype.writeText = function (text) {
            if (mainSettings.remove_tracking_links && typeof text === 'string') {
                text = stripTwitterQuery(text);
            }
            return origWriteText.call(this, text);
        };
    }

    if (typeof Clipboard !== 'undefined' && typeof Clipboard.prototype.write === 'function') {
        const origWrite = Clipboard.prototype.write;
        Clipboard.prototype.write = function (items) {
            if (!mainSettings.remove_tracking_links || !Array.isArray(items) || typeof ClipboardItem === 'undefined') {
                return origWrite.call(this, items);
            }
            const self = this;
            return Promise.all(items.map(async (item) => {
                try {
                    if (!item?.types?.includes('text/plain')) return item;
                    const blob = await item.getType('text/plain');
                    const text = await blob.text();
                    const cleaned = stripTwitterQuery(text);
                    if (cleaned === text) return item;
                    const data = {};
                    for (const type of item.types) {
                        data[type] = (type === 'text/plain')
                            ? new Blob([cleaned], { type: 'text/plain' })
                            : await item.getType(type);
                    }
                    return new ClipboardItem(data);
                } catch {
                    return item;
                }
            })).then((cleanedItems) => origWrite.call(self, cleanedItems));
        };
    }

    if (typeof Navigator !== 'undefined' && typeof Navigator.prototype.share === 'function') {
        const origShare = Navigator.prototype.share;
        Navigator.prototype.share = function (data) {
            if (mainSettings.remove_tracking_links && data && typeof data === 'object') {
                const cloned = { ...data };
                if (typeof cloned.url === 'string') cloned.url = stripTwitterQuery(cloned.url);
                if (typeof cloned.text === 'string') cloned.text = stripTwitterQuery(cloned.text);
                return origShare.call(this, cloned);
            }
            return origShare.call(this, data);
        };
    }

    if (typeof DataTransfer !== 'undefined' && typeof DataTransfer.prototype.setData === 'function') {
        const origSetData = DataTransfer.prototype.setData;
        DataTransfer.prototype.setData = function (format, data) {
            if (mainSettings.remove_tracking_links &&
                typeof format === 'string' &&
                (format.toLowerCase() === 'text/plain' || format.toLowerCase() === 'text') &&
                typeof data === 'string') {
                data = stripTwitterQuery(data);
            }
            return origSetData.call(this, format, data);
        };
    }

    document.addEventListener('copy', (e) => {
        if (!mainSettings.remove_tracking_links || !e.clipboardData) return;
        let selected = '';
        const active = getDeepActiveElement();
        if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT') &&
            typeof active.selectionStart === 'number' && typeof active.selectionEnd === 'number' &&
            active.selectionEnd > active.selectionStart) {
            selected = active.value.slice(active.selectionStart, active.selectionEnd);
        } else {
            selected = window.getSelection?.()?.toString() || '';
        }
        if (!selected) return;
        const cleaned = stripTwitterQuery(selected);
        if (cleaned !== selected) {
            e.preventDefault();
            e.clipboardData.setData('text/plain', cleaned);
        }
    }, true);

    const cleanAnchorTrackingHref = (e) => {
        if (!mainSettings.remove_tracking_links) return;
        const path = e.composedPath ? e.composedPath() : [e.target];
        for (const node of path) {
            if (node?.tagName === 'A' && typeof node.href === 'string' && node.href.includes('?') &&
                TWITTER_STATUS_LINK_RE.test(node.href)) {
                const cleaned = stripTwitterQuery(node.href);
                if (cleaned !== node.href) node.href = cleaned;
                break;
            }
        }
    };
    window.addEventListener('pointerdown', cleanAnchorTrackingHref, true);
    window.addEventListener('contextmenu', cleanAnchorTrackingHref, true);

    // --- Prevent opening keyboard (auto-focusing DM composer) on return to DM ---
    const isDmPath = (pathname = location.pathname) =>
        pathname.startsWith('/i/chat') || pathname.startsWith('/messages');

    const isTextInputEl = (el) => {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        return tag === 'TEXTAREA' || tag === 'INPUT' || el.isContentEditable || el.getAttribute?.('role') === 'textbox';
    };

    const isDmComposerEl = (el) => {
        if (!isTextInputEl(el)) return false;
        const testid = el.getAttribute?.('data-testid') || '';
        if (testid === 'dm-composer-textarea' || testid === 'dmComposerTextInput') return true;
        return isDmPath();
    };

    let dmFocusSuppressUntil = 0;
    let lastTrackedPath = location.pathname;
    let wasPageHidden = false;

    const triggerDmFocusSuppression = () => {
        if (!mainSettings.dont_open_keyboard_on_dm_return || !isDmPath()) return;
        dmFocusSuppressUntil = Date.now() + 2000;

        let frames = 0;
        const blurTick = () => {
            if (Date.now() >= dmFocusSuppressUntil) return;
            const active = getDeepActiveElement();
            if (isDmComposerEl(active)) active.blur();
            if (++frames < 20) requestAnimationFrame(blurTick);
        };
        const immediate = getDeepActiveElement();
        if (isDmComposerEl(immediate)) immediate.blur();
        requestAnimationFrame(blurTick);
    };

    const onPotentialRouteChange = () => {
        const nextPath = location.pathname;
        if (nextPath !== lastTrackedPath) {
            const cameFromNonDm = !isDmPath(lastTrackedPath);
            lastTrackedPath = nextPath;
            if (cameFromNonDm && isDmPath(nextPath)) {
                triggerDmFocusSuppression();
            }
        }
    };

    const origPushState = history.pushState;
    history.pushState = function (...args) {
        const res = origPushState.apply(this, args);
        onPotentialRouteChange();
        return res;
    };

    const origReplaceState = history.replaceState;
    history.replaceState = function (...args) {
        const res = origReplaceState.apply(this, args);
        onPotentialRouteChange();
        return res;
    };

    window.addEventListener('popstate', () => {
        const cameFromNonDm = !isDmPath(lastTrackedPath);
        lastTrackedPath = location.pathname;
        if (isDmPath() && (cameFromNonDm || mainSettings.dont_open_keyboard_on_dm_return)) {
            triggerDmFocusSuppression();
        }
    }, true);

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            wasPageHidden = true;
        } else if (wasPageHidden) {
            wasPageHidden = false;
            if (isDmPath()) triggerDmFocusSuppression();
        }
    }, true);

    window.addEventListener('pageshow', (e) => {
        if (e.persisted && isDmPath()) triggerDmFocusSuppression();
    }, true);

    const cancelDmSuppressionOnUserTap = (e) => {
        if (Date.now() >= dmFocusSuppressUntil) return;
        const path = e.composedPath ? e.composedPath() : [e.target];
        for (const node of path) {
            if (isTextInputEl(node)) {
                dmFocusSuppressUntil = 0;
                break;
            }
        }
    };
    window.addEventListener('pointerdown', cancelDmSuppressionOnUserTap, true);
    window.addEventListener('touchstart', cancelDmSuppressionOnUserTap, true);

    const origFocus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...args) {
        if (mainSettings.dont_open_keyboard_on_dm_return &&
            Date.now() < dmFocusSuppressUntil &&
            isDmComposerEl(this)) {
            return;
        }
        return origFocus.apply(this, args);
    };

    const blurOnSuppressedFocus = (e) => {
        if (!mainSettings.dont_open_keyboard_on_dm_return || Date.now() >= dmFocusSuppressUntil) return;
        const target = e.composedPath ? e.composedPath()[0] : e.target;
        if (isDmComposerEl(target)) {
            target.blur();
        }
    };
    window.addEventListener('focus', blurOnSuppressedFocus, true);
    window.addEventListener('focusin', blurOnSuppressedFocus, true);
})();
