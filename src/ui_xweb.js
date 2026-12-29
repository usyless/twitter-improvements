(() => {
    'use strict';

    const STATUS_URL_RE = /^\/([a-zA-Z\d_]{1,20})\/status\/(\d+)/;
    const MEDIA_URL_RE = /\/([a-zA-Z\d_]{1,20})\/status\/(\d+)\/(?:photo|video)\/(\d+)/;

    /**
     * Detect whether the current page is running X's new SSR UI (xweb) rather than legacy rweb.
     * @returns {boolean}
     */
    const isXweb = () => {
        if (document.getElementById('react-root')) return false;
        if (document.querySelector('script[src*="abs.twimg.com/x-web/x-web/entry-client"]')) return true;
        if (document.documentElement.dataset.appVersion) return true;
        return Boolean(document.querySelector('main'));
    };

    /**
     * Request tweet data from xweb's Relay store (via MAIN-world fetch-intercept.js).
     * Uses a primitive string detail so it works identically in Chrome and Firefox.
     * @param {string} tweetId
     */
    const requestRelayTweet = (tweetId) => {
        if (!tweetId) return;
        window.dispatchEvent(new CustomEvent('ti-request-tweet-data', {
            detail: String(tweetId),
            bubbles: false,
            cancelable: false,
            composed: false
        }));
    };

    /**
     * Factory initialized by twitter_improvements.js with shared core utilities.
     */
    globalThis.TI_createXwebUI = (core) => {
        const {
            MediaCache,
            QuotesCache,
            Downloaders,
            Notification,
            URLS,
            Helpers,
            Button,
            Image: SharedImage,
            Extras,
            PATHS
        } = core;

        /**
         * Get media from cache, proactively asking xweb's Relay store if not cached yet.
         * @param {string} tweetId
         * @returns {Promise<MediaItem[]>}
         */
        const getMedia = (tweetId) => {
            if (!MediaCache.cache.has(tweetId)) requestRelayTweet(tweetId);
            return MediaCache.get(tweetId);
        };

        /**
         * Get quoted tweet ID from cache, proactively asking xweb's Relay store if not cached yet.
         * @param {string} parentId
         * @returns {Promise<string>}
         */
        const getQuote = (parentId) => {
            if (!QuotesCache.cache.has(parentId)) requestRelayTweet(parentId);
            return QuotesCache.get(parentId);
        };

        /**
         * Build a cloned xweb engagement-bar button with custom SVG path and listeners.
         * @param {HTMLElement} anchor
         * @param {string | null} path
         * @param {function} clickCallback
         * @param {string} attribute
         * @param {function} [rightClickCallback]
         * @returns {HTMLElement}
         */
        const createBarButton = (anchor, path, clickCallback, attribute, rightClickCallback) => {
            const clone = /** @type {HTMLElement} */ (anchor.cloneNode(true));
            clone.removeAttribute('data-engagement-action');
            clone.removeAttribute('id');
            clone.removeAttribute('data-slot');
            clone.removeAttribute('data-base-ui-tooltip-trigger');
            clone.removeAttribute('aria-haspopup');
            clone.removeAttribute('aria-expanded');
            clone.classList.add('usybuttonclickdiv', 'usy-xweb-btn');
            clone.setAttribute(attribute, '');

            const innerBtn = clone.matches('button') ? clone : clone.querySelector('button');
            if (innerBtn) {
                innerBtn.setAttribute('usy', '');
                innerBtn.disabled = false;
                innerBtn.removeAttribute('id');
                innerBtn.removeAttribute('data-slot');
                innerBtn.removeAttribute('aria-haspopup');
                innerBtn.removeAttribute('aria-expanded');
                innerBtn.removeAttribute('aria-label');
                innerBtn.removeAttribute('title');
            }

            if (path) {
                const svg = clone.querySelector('svg');
                if (svg) {
                    svg.setAttribute('viewBox', '0 0 24 24');
                    svg.removeAttribute('data-icon');
                    const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    pathEl.setAttribute('d', path);
                    pathEl.setAttribute('fill', 'currentColor');
                    svg.replaceChildren(pathEl);
                }
            }

            clone.addEventListener('click', Button.triggerHaptics);
            clone.addEventListener('click', clickCallback);
            clone.addEventListener('click', Button.stopAllEvents);
            if (rightClickCallback) {
                clone.addEventListener('contextmenu', rightClickCallback);
                clone.addEventListener('contextmenu', Button.stopAllEvents);
            }
            return clone;
        };

        const XwebTweet = {
            /**
             * Find the tweet's own engagement bar (excluding quoted tweets).
             * @param {HTMLElement} article
             * @returns {HTMLElement | null}
             */
            actionBar: (article) => {
                for (const group of article.querySelectorAll('[role="group"]')) {
                    if (group.closest('article') === article &&
                        !group.closest('[data-slot="embedded-tweet-frame"]') &&
                        group.querySelector('[data-engagement-action]')) {
                        return /** @type {HTMLElement} */ (group);
                    }
                }
                for (const action of article.querySelectorAll('[data-engagement-action="reply"], [data-engagement-action="like"], [data-engagement-action="unlike"]')) {
                    if (action.closest('article') === article &&
                        !action.closest('[data-slot="embedded-tweet-frame"]') &&
                        action.parentElement) {
                        return /** @type {HTMLElement} */ (action.parentElement);
                    }
                }
                return null;
            },

            /**
             * @param {HTMLElement} article
             * @returns {HTMLElement | null}
             */
            defaultAnchor: (article) => {
                const bar = XwebTweet.actionBar(article);
                if (!bar) return null;
                const share = bar.querySelector('[data-engagement-action="share"]');
                if (share) return /** @type {HTMLElement} */ (share);
                const actions = bar.querySelectorAll('[data-engagement-action]');
                return /** @type {HTMLElement | null} */ (actions[actions.length - 1] ?? null);
            },

            /**
             * @param {HTMLElement} article
             * @returns {boolean}
             */
            isFocused: (article) => {
                if (article.parentElement?.matches('[data-navigation-stop][tabindex="-1"]')) return true;
                try {
                    const urlMatch = window.location.pathname.match(STATUS_URL_RE);
                    if (urlMatch) {
                        const tweetUrl = XwebTweet.url(article);
                        return Helpers.id(tweetUrl) === urlMatch[2];
                    }
                } catch {}
                return false;
            },

            /**
             * @param {HTMLElement} article
             * @returns {HTMLElement | null}
             */
            secondaryAnchor: (article) => {
                if (!XwebTweet.isFocused(article)) return null;
                const modal = document.querySelector('[data-base-ui-portal] [role="dialog"][data-slot="xds-modal-surface"]');
                if (!modal) return null;
                for (const share of modal.querySelectorAll('[data-engagement-action="share"]')) {
                    if (!share.closest('article')) return /** @type {HTMLElement} */ (share);
                }
                return null;
            },

            /**
             * Extract the canonical tweet permalink URL from an xweb <article>.
             * @param {HTMLElement} article
             * @returns {string}
             */
            url: (article) => {
                // 1. Primary: timestamp / tooltip permalink outside embedded quoted tweet
                const candidates = article.querySelectorAll(
                    'a[href*="/status/"]:not([data-slot="embedded-tweet-frame"] a)'
                );
                for (const a of candidates) {
                    if (a.closest('article') !== article) continue;
                    const href = a.getAttribute('href') || '';
                    if (a.hasAttribute('data-base-ui-tooltip-trigger') && STATUS_URL_RE.test(href)) {
                        const m = href.match(STATUS_URL_RE);
                        return `${location.origin}/${m[1]}/status/${m[2]}`;
                    }
                }
                // 2. Fallback: any direct status permalink (excluding analytics/photo/video/engagement subpaths)
                for (const a of candidates) {
                    if (a.closest('article') !== article) continue;
                    const href = (a.getAttribute('href') || '').split('?')[0];
                    if (/^\/[a-zA-Z\d_]{1,20}\/status\/\d+(?:\/history)?\/?$/.test(href)) {
                        return `${location.origin}${href.replace(/\/history\/?$/, '')}`;
                    }
                }
                // 3. Fallback: focused tweet permalink from current URL
                const locMatch = window.location.pathname.match(STATUS_URL_RE);
                if (locMatch && article.parentElement?.matches('[data-navigation-stop][tabindex="-1"]')) {
                    return `${location.origin}/${locMatch[1]}/status/${locMatch[2]}`;
                }
                throw new TypeError('No URL Found (xweb)');
            },

            /**
             * @param {HTMLElement} elem
             * @returns {HTMLElement | null}
             */
            nearestTweet: (elem) => {
                const c = elem.closest('article');
                if (c) return c;
                for (const article of document.querySelectorAll('article')) {
                    if (XwebTweet.isFocused(article)) return article;
                }
                return null;
            },

            /** @param {PointerEvent} e */
            vxButtonCallback: (e) => {
                try {
                    const url = XwebTweet.url(e.currentTarget.TI_RESPECTIVE_ARTICLE);
                    navigator.clipboard.writeText(URLS.vxIfy(url)).then(() => {
                        Notification.create('Copied URL to clipboard', 'copied_url');
                    });
                } catch (err) {
                    logError('Error during xweb vxButtonCallback:', err);
                    Notification.create(`Failed to copy url: ${err}`, 'error');
                }
            },

            /** @param {HTMLElement} article */
            copyBookmarkButton: (article) => {
                try {
                    if (!XwebTweet.isFocused(article)) {
                        article.setAttribute('usy-bookmarked', '');
                        return;
                    }
                    const altAnchor = XwebTweet.secondaryAnchor(article);
                    if (!altAnchor) return;

                    const modal = altAnchor.closest('[role="dialog"][data-slot="xds-modal-surface"]');
                    const modalFocused = modal?.querySelector('[data-navigation-stop][tabindex="-1"] > article');
                    if (modalFocused && modalFocused !== article) {
                        article.setAttribute('usy-bookmarked', '');
                        return;
                    }

                    const bar = XwebTweet.actionBar(article);
                    const bk = bar?.querySelector('[data-engagement-action="bookmark"], [data-engagement-action="removeBookmark"]');
                    if (!bk) return;

                    article.setAttribute('usy-bookmarked', '');
                    for (const old of altAnchor.parentElement.querySelectorAll('[usy-bookmark]')) old.remove();

                    const bkBtn = bk.matches('button') ? bk : bk.querySelector('button');
                    if (!bkBtn) {
                        article.removeAttribute('usy-bookmarked');
                        return;
                    }

                    const refreshBookmark = () => {
                        setTimeout(() => {
                            if (!article.isConnected) return;
                            article.removeAttribute('usy-bookmarked');
                            XwebTweet.copyBookmarkButton(article);
                        }, 150);
                    };

                    bkBtn.addEventListener('click', refreshBookmark, { once: true });

                    const btn = createBarButton(bk, null, () => {
                        bkBtn.click();
                    }, 'usy-bookmark');
                    altAnchor.before(btn);
                    logInfo('[xweb] Finished copying bookmark button onto:', article);
                } catch (e) {
                    logError('[xweb] Error during copyBookmarkButton:', e);
                    article.removeAttribute('usy-bookmarked');
                }
            },

            /** @param {HTMLElement} article */
            addVXButton: (article) => {
                logInfo('[xweb] Adding vx button onto:', article);
                try {
                    const anchor = XwebTweet.defaultAnchor(article);
                    if (!anchor) return;
                    article.setAttribute('usy', '');

                    const bar = XwebTweet.actionBar(article);
                    if (bar && !bar.querySelector('[usy-copy]')) {
                        const btn = createBarButton(anchor, PATHS.vx, XwebTweet.vxButtonCallback, 'usy-copy');
                        btn.TI_RESPECTIVE_ARTICLE = article;
                        anchor.after(btn);
                    }

                    const altAnchor = XwebTweet.secondaryAnchor(article);
                    if (altAnchor && !altAnchor.parentElement.querySelector('[usy-copy]')) {
                        const altBtn = createBarButton(altAnchor, PATHS.vx, XwebTweet.vxButtonCallback, 'usy-copy');
                        altBtn.TI_RESPECTIVE_ARTICLE = article;
                        altAnchor.after(altBtn);
                    }
                } catch (e) {
                    logError('[xweb] Error during addVXButton:', e);
                    article.removeAttribute('usy');
                }
            },

            /** @param {HTMLElement} article */
            addDownloadButton: (article) => {
                try {
                    const anchor = XwebTweet.defaultAnchor(article);
                    if (!anchor) return;
                    const tweetUrl = XwebTweet.url(article);
                    const id = Helpers.id(tweetUrl);
                    article.setAttribute('usy-download', '');

                    getMedia(id).then((media) => {
                        if (!media?.length || !article.isConnected) return;
                        article.setAttribute('usy-has-media', '');
                        const bar = XwebTweet.actionBar(article);
                        const a = XwebTweet.defaultAnchor(article);
                        if (!bar || !a) return;

                        const cb = core.Tweet.mediaDownloadCallback.bind(null, media);
                        const id_specific = `${id}-1`;
                        const buttons = [];

                        if (!bar.querySelector('.usybuttonclickdiv[usy-download]')) {
                            const button = createBarButton(a, PATHS.download, cb, 'usy-download', cb);
                            if (media.length === 1) {
                                button.setAttribute('ti-id', id_specific);
                                SharedImage.addThumbnailSupport(button);
                            } else {
                                button.setAttribute('ti-id-vague', id);
                            }
                            a.after(button);
                            buttons.push(button);
                        }

                        const altAnchor = XwebTweet.secondaryAnchor(article);
                        if (altAnchor && !altAnchor.parentElement.querySelector('[usy-download]')) {
                            const altBtn = createBarButton(altAnchor, PATHS.download, cb, 'usy-download', cb);
                            if (media.length === 1) altBtn.setAttribute('ti-id', id_specific);
                            else altBtn.setAttribute('ti-id-vague', id);
                            altAnchor.after(altBtn);
                            buttons.push(altBtn);
                        }

                        if (buttons.length === 0) return;

                        if (media.length > 1) {
                            void core.Tweet.downloadUpdateMarked(media, buttons);
                        } else if (GlobalSettings.download_preferences.download_history_enabled) {
                            Promise.resolve().then(() => GlobalBackground.download_history_has(id_specific)).then((saved) => {
                                if (saved === true) for (const b of buttons) Button.mark(b);
                            }).catch(() => {});
                        }
                    }).catch(() => {
                        // Tweet has no media or Relay didn't have it yet; retry if media elements exist
                        // or if this is the focused tweet on a /photo/ or /video/ page (where media lives outside <article>)
                        if (!article.isConnected) return;
                        const hasInlineMedia = Boolean(article.querySelector('img[src*="pbs.twimg.com/media/"], img[src*="pbs.twimg.com/card_img/"], video'));
                        const isMediaPageFocused = MEDIA_URL_RE.test(window.location.pathname) && XwebTweet.isFocused(article);
                        if (!hasInlineMedia && !isMediaPageFocused) return;
                        article.removeAttribute('usy-download');
                        setTimeout(() => {
                            if (article.isConnected && !article.hasAttribute('usy-download')) {
                                XwebTweet.addDownloadButton(article);
                            }
                        }, 500);
                    });
                } catch (e) {
                    logError('[xweb] Error during addDownloadButton:', e);
                    article.removeAttribute('usy-download');
                }
            }
        };

        const ensureRelativeParent = (el) => {
            const parent = el.parentElement;
            if (!parent) return;
            if (window.getComputedStyle(parent).position === 'static') {
                parent.style.position = 'relative';
            }
        };

        /**
         * Resolve tweetId and 1-based mediaIndex for a media element (img or video) in xweb.
         * @param {HTMLElement} mediaEl
         * @returns {Promise<{tweetId: string, index: number}>}
         */
        const resolveMediaIdentity = async (mediaEl) => {
            // 1. Direct link wrapping the media (e.g. /user/status/123/photo/2)
            const link = mediaEl.closest('a[href*="/photo/"], a[href*="/video/"]');
            if (link) {
                const m = link.getAttribute('href')?.match(MEDIA_URL_RE);
                if (m) return { tweetId: m[2], index: Number(m[3]) };
            }

            // 2. Media viewer dialog (only for the enlarged media itself, not sidebar articles)
            const modal = mediaEl.closest('[role="dialog"][data-slot="xds-modal-surface"]');
            if (modal && !mediaEl.closest('article')) {
                const m = window.location.pathname.match(MEDIA_URL_RE);
                if (m) {
                    const tweetId = m[2];
                    const mediaList = await getMedia(tweetId).catch(() => null);
                    if (mediaList && mediaEl.tagName === 'IMG') {
                        const base = mediaEl.getAttribute('src')?.split('?')[0];
                        const found = mediaList.find(item => item.url?.split('?')[0] === base);
                        if (found) return { tweetId, index: Number(found.index) };
                    }
                    return { tweetId, index: Number(m[3]) };
                }
            }

            // 3. Inside a quoted tweet frame
            const quotedFrame = mediaEl.closest('[data-slot="embedded-tweet-frame"]');
            const article = mediaEl.closest('article');
            let tweetId = null;
            let scope = article;

            if (quotedFrame) {
                scope = quotedFrame;
                const qLink = quotedFrame.querySelector('a[href*="/status/"]');
                const qm = qLink?.getAttribute('href')?.match(STATUS_URL_RE);
                if (qm) {
                    tweetId = qm[2];
                } else if (article) {
                    const parentId = Helpers.id(XwebTweet.url(article));
                    tweetId = await getQuote(parentId);
                }
            } else if (article) {
                tweetId = Helpers.id(XwebTweet.url(article));
            } else {
                const locMatch = window.location.pathname.match(STATUS_URL_RE);
                if (locMatch) tweetId = locMatch[2];
            }

            if (!tweetId) throw new Error('Could not resolve tweet ID for media element');

            // Try exact URL match against MediaCache first (most reliable for multi-media / carousels)
            const mediaList = await getMedia(tweetId).catch(() => null);
            if (mediaList) {
                if (mediaEl.tagName === 'IMG') {
                    const base = mediaEl.getAttribute('src')?.split('?')[0];
                    const found = mediaList.find(item => item.url?.split('?')[0] === base);
                    if (found) return { tweetId, index: Number(found.index) };
                } else if (mediaEl.tagName === 'VIDEO') {
                    const videos = mediaList.filter(item => item.type === 'Video');
                    if (videos.length === 1) return { tweetId, index: Number(videos[0].index) };
                }
            }

            // Fallback: DOM index within scope (excluding quoted frame if we're in outer tweet)
            if (scope) {
                const allMedia = Array.from(scope.querySelectorAll('img[src^="https://pbs.twimg.com/media/"], img[src^="https://pbs.twimg.com/card_img/"], video'))
                    .filter(el => quotedFrame ? true : !el.closest('[data-slot="embedded-tweet-frame"]'));
                const idx = allMedia.indexOf(mediaEl);
                if (idx >= 0) return { tweetId, index: idx + 1 };
            }

            return { tweetId, index: 1 };
        };

        const XwebImage = {
            /** @param {HTMLImageElement} image */
            addImageButton: (image) => {
                // Skip tiny thumbnails / avatars / non-tweet images / extension hover previews
                if (image.closest('[data-avatar], .x-avatar, .usyNotificationOuter')) return;
                logInfo('[xweb] Adding image button to:', image);
                image.setAttribute('usy-media', '');

                let button;
                resolveMediaIdentity(image).then(async ({ tweetId, index }) => {
                    if (!image.isConnected) {
                        image.removeAttribute('usy-media');
                        return;
                    }
                    // Ensure cache is populated via Relay store so clicking download works immediately
                    await getMedia(tweetId).catch(() => {});

                    const saveId = `${tweetId}-${index}`;
                    ensureRelativeParent(image);
                    button = SharedImage.genericButton(image, SharedImage.downloadButtonCallback);
                    button.classList.add('usy-xweb-media-btn');
                    button.setAttribute('ti-id', saveId);

                    if (GlobalSettings.download_preferences.download_history_enabled) {
                        if (GlobalSettings.download_preferences.download_picker_on_media_page &&
                            location.pathname.endsWith('/media')) {
                            const media = MediaCache.cache.get(tweetId);
                            if (media?.length > 1) {
                                button.removeAttribute('ti-id');
                                button.setAttribute('ti-id-vague', tweetId);
                                void core.Tweet.downloadUpdateMarked(media, [button]);
                                return;
                            }
                        }
                        Promise.resolve().then(() => GlobalBackground.download_history_has(saveId)).then((saved) => {
                            if (saved === true) Button.mark(button);
                        }).catch(() => {});
                    }
                    SharedImage.addThumbnailSupport(button);
                }).catch((e) => {
                    if (!extension.runtime?.id) return;
                    logError('[xweb] Error during addImageButton:', e);
                    image.removeAttribute('usy-media');
                    button?.remove();
                });
            },

            /** @param {HTMLVideoElement} video */
            addVideoButton: (video) => {
                if (video.closest('.usyNotificationOuter')) return;
                logInfo('[xweb] Adding video button to:', video);
                video.setAttribute('usy-media', '');

                let button;
                resolveMediaIdentity(video).then(async ({ tweetId, index }) => {
                    if (!video.isConnected) {
                        video.removeAttribute('usy-media');
                        return;
                    }
                    const media = await getMedia(tweetId);
                    if (!video.isConnected) {
                        video.removeAttribute('usy-media');
                        return;
                    }
                    const exact = media?.[index - 1];
                    if (!exact) throw new Error(`No video media entry for ${tweetId}-${index}`);

                    const saveId = `${tweetId}-${index}`;
                    const onVideoClick = (ev) => {
                        if (ev.type === 'click' && (!exact.url || exact.url.includes('.m3u8'))) {
                            logInfo('[xweb] Video has no direct MP4 URL (HLS only):', exact);
                            Notification.create('This video only provides an HLS playlist (.m3u8); MP4 muxing is not yet enabled.', 'error');
                            return;
                        }
                        SharedImage.downloadButtonCallback(ev);
                    };

                    const markButton = (btn) => {
                        btn.setAttribute('ti-id', saveId);
                        if (GlobalSettings.download_preferences.download_history_enabled) {
                            Promise.resolve().then(() => GlobalBackground.download_history_has(saveId)).then((saved) => {
                                if (saved === true) Button.mark(btn);
                                else Button.unmark(btn);
                            }).catch(() => {});
                        }
                    };

                    if (exact.isGif === true) {
                        const host = video.parentElement;
                        if (!host) return;
                        ensureRelativeParent(video);
                        button = SharedImage.genericButton(video, onVideoClick);
                        button.classList.add('usy-xweb-media-btn', 'usy-xweb-video-btn');
                        markButton(button);
                        SharedImage.addThumbnailSupport(button);
                        return;
                    }

                    // <video>'s direct parent is the xweb player container holding both the video and its controls overlay
                    const player = video.parentElement;
                    if (!player) return;

                    const injectInlineButton = () => {
                        const settingsBtn = player.querySelector('button:has(svg[data-icon="icon-settings"])');
                        if (!settingsBtn || player.querySelector('.usybuttonclickdiv[usy-media]')) return;
                        const controlsRight = settingsBtn.parentElement;
                        if (!controlsRight) return;

                        button ??= createBarButton(settingsBtn, PATHS.download, onVideoClick, 'usy-media', onVideoClick);
                        button.classList.add('usy-inline', 'usy-xweb-video-inline');
                        markButton(button);
                        (controlsRight.firstElementChild ?? settingsBtn).before(button);
                    };

                    const observerSettings = { childList: true, subtree: true };
                    const observer = new MutationObserver(() => {
                        observer.disconnect();
                        if (!extension.runtime?.id) return;
                        injectInlineButton();
                        if (video.isConnected) observer.observe(player, observerSettings);
                    });

                    injectInlineButton();
                    observer.observe(player, observerSettings);

                    const interval = setInterval(() => {
                        if (!video.isConnected || !extension.runtime?.id) {
                            observer.disconnect();
                            clearInterval(interval);
                        }
                    }, 1000);
                }).catch((e) => {
                    if (!extension.runtime?.id) return;
                    logError('[xweb] Error during addVideoButton:', e);
                    video.removeAttribute('usy-media');
                    button?.remove();
                });
            }
        };

        /**
         * Find the focused article associated with an xweb media viewer modal.
         * @param {Element | null} modal
         * @returns {HTMLElement | null}
         */
        const focusedArticleForModal = (modal) => {
            if (!modal) return null;
            const modalFocused = modal.querySelector('[data-navigation-stop][tabindex="-1"] > article');
            if (modalFocused) return /** @type {HTMLElement} */ (modalFocused);
            for (const a of modal.querySelectorAll('article')) {
                if (XwebTweet.isFocused(/** @type {HTMLElement} */ (a))) return /** @type {HTMLElement} */ (a);
            }
            for (const a of document.querySelectorAll('article')) {
                if (XwebTweet.isFocused(/** @type {HTMLElement} */ (a))) return /** @type {HTMLElement} */ (a);
            }
            return null;
        };

        /**
         * Run a tweet callback for the focused article when a modal bottom action bar is missing an injected button.
         * @param {HTMLElement} group
         * @param {function(HTMLElement): void} fn
         */
        const syncModalBottomBar = (group, fn) => {
            if (group.closest('article') || !group.querySelector('[data-engagement-action="share"]')) return;
            const art = focusedArticleForModal(group.closest('[role="dialog"]'));
            if (art) fn(art);
        };

        const XWEB_ACTION_BAR_SEL = ':is([role="group"], div:has(> [data-engagement-action="reply"], > [data-engagement-action="like"], > [data-engagement-action="unlike"]))';

        /** @type {Record<string, [string, function(HTMLElement): *, ((url: string) => boolean)?][]>} */
        const callbackMappings = {
            vx_button: [
                ['article:not([usy])', XwebTweet.addVXButton],
                [`article[usy] ${XWEB_ACTION_BAR_SEL}:not(:has([usy-copy]))`, (group) => {
                    const article = group.closest('article');
                    if (article && XwebTweet.actionBar(article) === group) XwebTweet.addVXButton(article);
                }],
                ['[data-base-ui-portal] [role="dialog"][data-slot="xds-modal-surface"] [role="group"]:not(:has([usy-copy]))', (group) => {
                    syncModalBottomBar(group, XwebTweet.addVXButton);
                }]
            ],
            inline_download_button: [
                ['article:not([usy-download])', XwebTweet.addDownloadButton],
                [`article[usy-has-media] ${XWEB_ACTION_BAR_SEL}:not(:has([usy-download]))`, (group) => {
                    const article = group.closest('article');
                    if (article && XwebTweet.actionBar(article) === group) XwebTweet.addDownloadButton(article);
                }],
                ['[data-base-ui-portal] [role="dialog"][data-slot="xds-modal-surface"] [role="group"]:not(:has([usy-download]))', (group) => {
                    syncModalBottomBar(group, XwebTweet.addDownloadButton);
                }]
            ],
            bookmark_on_photo_page: [
                ['article:not([usy-bookmarked])', XwebTweet.copyBookmarkButton],
                ['[data-base-ui-portal] [role="dialog"][data-slot="xds-modal-surface"] [role="group"]:not(:has([usy-bookmark]))', (group) => {
                    syncModalBottomBar(group, XwebTweet.copyBookmarkButton);
                }]
            ],
            media_download_button: [
                [`img[src^="https://pbs.twimg.com/media/"]:not([usy-media]),
                  img[src^="https://pbs.twimg.com/card_img/"]:not([usy-media])`, XwebImage.addImageButton],
                [`article video:not([usy-media]),
                  [role="dialog"][data-slot="xds-modal-surface"] video:not([usy-media])`, XwebImage.addVideoButton]
            ],
            replace_tweet_urls: [['a[href^="https://t.co/"]:not([usy-url-replaced])', Extras.replaceURL]],
            replace_user_urls_with_media: [['a[href^="/"]:not([usy-profile-url-media])', Extras.makeURLMedia]],
            prevent_video_autoscroll: [[
                'video:not([usy-noscroll])', Extras.preventAutoScroll, (url) => url.includes('/mediaViewer?')
            ]]
        };

        let pendingMediaNavId = 0;

        /**
         * Handle clicks on the profile Media tab in xweb to apply the configured default filter mode.
         * @param {PointerEvent} e
         * @param {string} mode
         */
        const handleMediaTabClick = (e, mode) => {
            if (!mode || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            const clickedTab = e.target?.closest?.('[role="tablist"] [role="tab"]');
            if (!clickedTab) return;

            const navId = ++pendingMediaNavId;
            if (!clickedTab.matches('button[role="tab"][aria-haspopup="menu"]')) return;
            if (clickedTab.getAttribute('aria-selected') === 'true') return;

            const tablist = clickedTab.closest('[role="tablist"]');
            const withRepliesTab = tablist?.querySelector('a[role="tab"][href$="/with_replies"]');
            if (!withRepliesTab) return;
            if (!(withRepliesTab.compareDocumentPosition(clickedTab) & Node.DOCUMENT_POSITION_FOLLOWING)) return;

            const repliesHref = withRepliesTab.getAttribute('href');
            if (!repliesHref || Helpers.countChar(repliesHref, '/') !== 2) return;
            const userBase = repliesHref.slice(0, -'/with_replies'.length);
            if (!userBase || Helpers.builtInPaths.has(userBase)) return;

            const expectedPath = `${userBase}/media`.toLowerCase();
            const targetUrl = `${window.location.origin}${userBase}/${mode}`;
            const startTime = performance.now();

            const applyFilterWhenReady = () => {
                if (navId !== pendingMediaNavId) return;
                if (window.location.pathname.toLowerCase() === expectedPath) {
                    if (window.location.href !== targetUrl) {
                        window.history.replaceState(window.history.state, '', targetUrl);
                        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
                    }
                    return;
                }
                if (performance.now() - startTime < 2000) {
                    setTimeout(applyFilterWhenReady, 15);
                }
            };

            setTimeout(applyFilterWhenReady, 15);
        };

        return {
            isXweb,
            getRoot: () => document.body,
            Tweet: XwebTweet,
            Image: XwebImage,
            handleMediaTabClick,
            callbackMappings
        };
    };

    globalThis.TI_isXweb = isXweb;
})();
