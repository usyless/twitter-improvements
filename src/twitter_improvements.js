(() => {
    'use strict';

    /** @template F, T */
    class Cache {
        /** @type {Map<F, T>} */
        #cache = new Map();
        /** @type {Map<F, {promise: Promise<T>, resolve: (T) => void, timer: number}>} */
        #promises = new Map();

        #type;
        #timeout;

        /**
         * @param {string} type
         * @param {number} [timeout]
         */
        constructor(type, timeout = 10000) {
            this.#type = type;
            this.#timeout = timeout;
        }

        /**
         * @param {F} id
         * @returns {Promise<T>}
         */
        get(id) {
            const result = this.#cache.get(id);
            if (result) return Promise.resolve(result);

            const promise_result = this.#promises.get(id);
            if (promise_result) return promise_result.promise;

            let resolve, timer;
            const promise = new Promise((res, reject) => {
                resolve = res;
                timer = setTimeout(() => {
                    this.#promises.delete(id);
                    reject(`Failed to get ${this.#type} for value ${id}`);
                }, this.#timeout);
            });
            this.#promises.set(id, { resolve, timer, promise });
            return promise;
        }

        /**
         * @param {F} id
         * @param {T} value
         */
        set(id, value) {
            this.#cache.set(id, value);
            const entry = this.#promises.get(id);
            if (entry) {
                clearTimeout(entry.timer);
                entry.resolve(value);
                this.#promises.delete(id);
            }
        }

        /**
         * @returns {Map<F, T>}
         */
        get cache() {
            return this.#cache;
        }
    }

    /**
     * @template T
     * @extends Cache<tweetId, T>
     */
    class NumberIdCache extends Cache {
        /**
         * @param {tweetId} id
         * @returns {Promise<T>}
         */
        get(id) {
            if (!Number.isFinite(+id) || +id <= 0) return Promise.reject("Invalid ID");
            return super.get(id);
        }
    }

    /** @type {NumberIdCache<MediaItem[]>} */
    const MediaCache = new NumberIdCache("media");
    /** @type {NumberIdCache<tweetId>} */
    const QuotesCache = new NumberIdCache("quoted tweet");
    /** @type {Cache<string, string>} */
    const UrlCache = new Cache("url");

    /** @param {InterceptedTweets} data */
    globalThis.ti_on_intercepted = (data) => {
        for (const [id, media] of /** @type {MediaTransfer[]}*/ data.media) MediaCache.set(id, media);
        for (const [parentId, quotedId] of data.quotes) QuotesCache.set(parentId, quotedId);
        for (const [twitURL, origURL] of data.urls) UrlCache.set(twitURL, origURL);
    };
    globalThis.ti_flush_intercepted?.();

    let ACCENT_COLOUR;

    let NEW_UI = false;

    const { vx: vx_button_path, download: download_button_path, thumbnail: thumbnail_path } = IconPaths;
    
    let isAndroid;
    const loadAndroid = () => GlobalBackground.get_android().then((r) => {isAndroid = r});

    const Downloaders = {
        /**
         * @param {MediaItem[] | MediaItem} media
         * @param {EventModifiers} modifiers
         * @param {boolean} [override]
         * @param {boolean} [softOverride]
         * @returns {void}
         */
        download_all: async (media, modifiers, {override=false, softOverride=false}={}) => {
            logInfo('Download_all called (media, modifiers, override, softOverride):', media, modifiers, override, softOverride);

            if (!media) {
                Notification.create('Error downloading, please try again in a second', 'error');
                return;
            }
            if (!Array.isArray(media)) media = [media];
            if (!override && Helpers.shouldPreventDuplicate()) {
                let newMedia;
                if (softOverride) {
                    newMedia = (await Promise.all(media.map(async (m) => [m, await GlobalBackground.download_history_has(m.save_id)])))
                        .filter(([_, saved]) => !saved).map(([m]) => m);
                }
                if (((newMedia && newMedia.length === 0) || (!softOverride)) &&
                    (await Promise.all(media.map(({save_id}) => GlobalBackground.download_history_has(save_id)))).some(Boolean)) {
                    const notif = Notification.create('Already downloaded\nClick here to save anyway', 'save_media_duplicate');
                    if (notif) {
                        notif.style.cursor = 'pointer';
                        notif.addEventListener('click', () => {
                            Button.triggerHaptics();
                            Downloaders.download_all(media, modifiers, {override: true});
                        });
                    }
                    return;
                }
                if (newMedia) media = newMedia;
            }
            if (media.length > 0) {
                for (const m of media) {
                    if (!(m.tweetURL)) {
                        Notification.create('Error downloading, no tweet url.\nPlease report to the extension developer!', 'error');
                        return;
                    }
                }

                void GlobalBackground.save_media(media, modifiers);
                Notification.create(`Downloading media${isAndroid ? '\n(This may take a second on android)' : ''}`, 'save_media');
            } else {
                Notification.create('No media to save', 'error');
            }
        }
    };

    const Tweet = { // Tweet functions
        /** @param {HTMLElement} article */
        addVXButton: (() => {
            const createButton = (article, anchor) => {
                const button = Button.newButton(anchor, vx_button_path, Tweet.vxButtonCallback, 'usy-copy');
                button.TI_RESPECTIVE_ARTICLE = article;

                anchor.after(button);
            }

            return (article) => {
                logInfo('Adding vx button onto:', article);
                try {
                    article.setAttribute('usy', '');
                    const a = Tweet.defaultAnchor(article);
                    createButton(article, a);

                    const altAnchor = Tweet.secondaryAnchor(article);
                    if (altAnchor) {
                        for (const copy of altAnchor.parentElement.querySelectorAll('[usy-copy]')) copy.remove();
                        createButton(article, altAnchor);
                    }
                    logInfo('Finished adding download button onto:', article);
                } catch (e) {
                    logError('Error during addVXButton:', e);
                    article.removeAttribute('usy');
                }
            }
        })(),

        /** @param {PointerEvent} e */
        vxButtonCallback: (e) => {
            try {
                navigator.clipboard.writeText(URLS.vxIfy(Tweet.url(e.currentTarget.TI_RESPECTIVE_ARTICLE))).then(() => {
                    Notification.create('Copied URL to clipboard', 'copied_url');
                });
            } catch (e) {
                logError('Error during vxButtonCallback:', e);
                Notification.create(`Failed to copy url, please report the issue along with the current url to twitter improvements: ${e}`, 'error');
            }
        },

        /**
         * @param {HTMLElement} article
         */
        addDownloadButton: (() => {
            const finishButton = (media, article, id) => {
                if (media?.length > 0 && !article.querySelector('.usybuttonclickdiv[usy-download]')) {
                    const a = Tweet.defaultAnchor(article);
                    const cb = Tweet.mediaDownloadCallback.bind(null, media);
                    const button = Button.newButton(a, download_button_path, cb, 'usy-download', cb);
                    const id_specific = `${id}-1`;
                    if (media.length === 1) {
                        button.setAttribute('ti-id', id_specific);
                        Image.addThumbnailSupport(button);
                    } else {
                        button.setAttribute('ti-id-vague', id);
                    }
                    a.after(button);

                    const buttons = [button];

                    const altAnchor = Tweet.secondaryAnchor(article);
                    if (altAnchor) {
                        for (const copy of altAnchor.parentElement.querySelectorAll('[usy-download]')) copy.remove();
                        const button = Button.newButton(altAnchor, download_button_path, cb, 'usy-download', cb);
                        if (media.length === 1) {
                            button.setAttribute('ti-id', id_specific);
                        } else {
                            button.setAttribute('ti-id-vague', id);
                        }
                        altAnchor.after(button);
                        buttons.push(button);
                    }

                    if (media.length > 1) void Tweet.downloadUpdateMarked(media, buttons);
                    else {
                        GlobalBackground.download_history_has(id_specific).then((response) => {
                            if (response === true) for (const button of buttons) Button.mark(button);
                        });
                    }
                }
            }
            return (article) => {
                try {
                    logInfo('Adding download button onto:', article);
                    article.setAttribute('usy-download', '');
                    const id = Helpers.id(Tweet.url(article));
                    MediaCache.get(id).then((media) => {
                        finishButton(media, article, id);
                        logInfo('Finished adding download button onto:', article);
                    }).catch((e) => {
                        logError('Error during addDownloadButton:', e);
                        article.removeAttribute('usy-download');
                    });
                } catch (e) {
                    logError('Error during addDownloadButton:', e);
                    article.removeAttribute('usy-download');
                }
            }
        })(),

        /**
         * @param {MediaItem[]} media
         * @param {Iterable<HTMLElement>} buttons
         */
        downloadUpdateMarked: async (media, buttons) => {
            // all saved
            if (await GlobalBackground.download_history_has_all(media.map(({save_id}) => save_id))) {
                for (const button of buttons) Button.mark(button);
            } else {
                for (const button of buttons) Button.unmark(button);
            }
        },

        /** @param {HTMLElement} article */
        copyBookmarkButton: (article) => {
            logInfo('Copying bookmark button onto:', article);
            try {
                article.setAttribute('usy-bookmarked', '');
                const a = Tweet.secondaryAnchor(article);
                if (a) {
                    // Clear all previous bookmark buttons to avoid stacking
                    for (const bk of a.parentElement.querySelectorAll('[usy-bookmark]')) bk.remove();

                    const bk = Tweet.respectiveBookmarkButton(article);
                    bk.addEventListener('click', () => {
                        setTimeout(() => {
                            a.parentElement.removeChild(a.parentElement.querySelector('[usy-bookmark]'));
                            article.removeAttribute('usy-bookmarked');
                        }, 100);
                    }, {once: true});
                    a.before(Button.newButton(bk, null, () => {
                        bk.firstElementChild.click();
                    }, 'usy-bookmark', null,
                        [{type: 'pointerout', listener: (e) => e.currentTarget.firstElementChild.firstElementChild.style.color = '#ffffff'}],
                        (btn) => btn.firstElementChild.firstElementChild.style.color = '#ffffff'));

                    logInfo('Finished copying bookmark button onto:', article);
                } else {
                    logInfo('Failed to copy bookmark button onto:', article);
                }
            } catch (e) {
                logError('Error during copyBookmarkButton:', e);
                article.removeAttribute('usy-bookmarked');
            }
        },

        /**
         * @param {HTMLElement} article
         * @returns {HTMLElement}
         */
        defaultAnchor: (() => {
            const selector = CommonSelectors.share.join(', ');
            return (article) => {
                return article.querySelector(selector);
            }
        })(),

        /**
         * @param {HTMLElement} article
         * @returns {boolean}
         */
        isFocused: (article) => {
            // checks for reply section, or "Who can reply?" on limited reply tweets
            return !!(article.parentElement.querySelector('[data-testid="inline_reply_offscreen"]') ||
                article.querySelector('div[aria-live="polite"][role="status"]'));
        },

        /**
         * @param {HTMLElement} article
         * @returns {HTMLElement}
         */
        respectiveBookmarkButton: (() => {
            const selector = CommonSelectors.bookmark.join(', ');
            return (article) => {
                return article.querySelector(selector);
            }
        })(),

        /**
         * @param {HTMLElement} article
         * @returns {string}
         */
        url: (article) => {
            for (const a of article.querySelectorAll('a')) if (a.querySelector('time')) return a.href.replace(/\/history$/, "");
            throw new TypeError("No URL Found");
        },

        /**
         * @param {HTMLElement} elem
         * @returns {HTMLElement | null}
         */
        nearestTweet: (elem) => {
            const c = elem.closest('article');
            if (c) return c;
            else if (Tweet.maximised()) {
                for (const article of elem.closest('#layers').querySelectorAll('article')) {
                    if (Tweet.isFocused(article)) return article;
                }
            } else {
                let anchor;
                while (elem) {
                    anchor = elem.querySelector('article');
                    if (anchor) return anchor;
                    elem = elem.parentElement;
                }
            }
        },

        /**
         * @param {MediaItem[]} media
         * @param {MouseEvent} ev
         */
        mediaDownloadCallback: (media, ev) => {
            if (ev.type === 'click') {
                const modifiers = Helpers.eventModifiers(ev);
                if (media.length === 1) {
                    Downloaders.download_all(media, modifiers);
                } else if (modifiers.download_all) {
                    Downloaders.download_all(media, modifiers,
                        GlobalSettings.download_preferences.download_all_override_saved ? {override: true} : {softOverride: true});
                } else {
                    Notification.createDownloadChoices(media, ev);
                }
            } else {
                if (media.length === 1) Button.handleClick(null, media[0].save_id, null);
                else Notification.create('Multi-media tweet\nClick download button first to modify history', 'error');
            }
        },

        /** @returns {boolean} */
        maximised: () => {
            const pathname = window.location.pathname;
            return pathname.includes('/photo/') || pathname.includes('/video/');
        },

        /** @returns {boolean} */
        inChatPage: () => {
            return window.location.pathname.includes('/i/chat/');
        },

        /** @returns {boolean} */
        previewing: () => window.location.pathname.includes('/status/'),

        /**
         * @param {HTMLElement} article
         * @returns {HTMLElement | null}
         */
        secondaryAnchor: (article) => {
            if (Tweet.maximised() && Tweet.isFocused(article))
                for (const b of document.querySelectorAll('button[aria-label="Share post"]:not([usy])'))
                    if (!b.closest('article')) return b.parentElement.parentElement;
        },
    };

    const Image = { // Image element functions
        /**
         * @param {HTMLElement | HTMLImageElement} media
         * @param {function} cb
         * @returns {HTMLElement}
         */
        genericButton: (media, cb) => {
            const button = Button.newButton(Image.createDownloadButton(), download_button_path, cb, "usy-media", cb);
            const {image_button_width_value, image_button_scale, image_button_position} = GlobalSettings.image_preferences;
            button.style.width = (image_button_width_value === GlobalDefaults.image_preferences.image_button_width_value.default)
                ? 'fit-content' : `${+image_button_width_value / +image_button_scale}%`;
            button.classList.add(...(Image.buttonModes[image_button_position] ?? []));
            button.style.transform = `scale(${image_button_scale})`;

            if (media.complete || !('complete' in media)) Image.setButtonHeight(media, button);
            else media.addEventListener('load', Image.setButtonHeight.bind(null, media, button), {once: true});
            media.after(button);
            return button;
        },

        /** @param {HTMLImageElement} image */
        addImageButton: (image) => {
            logInfo('Adding image button to:', image);

            if (image.nodeName === 'VIDEO' && !Tweet.inChatPage()) {
                logInfo('Skipping current image due to being video element in not chat');
                return;
            }

            let button;
            try {
                image.setAttribute('usy-media', '');

                const id = Helpers.idWithNumber(Image.respectiveURL(image));
                button = Image.genericButton(image, Image.downloadButtonCallback);

                button.setAttribute('ti-id', id);
                if (GlobalSettings.download_preferences.download_history_enabled) { // mark image
                    if (GlobalSettings.download_preferences.download_picker_on_media_page
                        && image.closest('a[href$="/photo/1"], a[href$="/video/1"]')?.querySelector(':scope > div + svg')) {
                        // is multi-media, and on media page
                        button.removeAttribute('ti-id');
                        const id_vague = id.split('-')[0];
                        button.setAttribute('ti-id-vague', id_vague);
                        MediaCache.get(id_vague).then((media) => {
                            void Tweet.downloadUpdateMarked(media, [button]);
                        });
                    } else {
                        GlobalBackground.download_history_has(id).then((response) => {
                            if (response === true) Button.mark(button);
                        });
                        Image.addThumbnailSupport(button);
                    }
                } else {
                    Image.addThumbnailSupport(button);
                }
                logInfo('Finished adding image button to:', image);
            } catch (e) {
                logError('Error during addImageButton:', e);
                image.removeAttribute('usy-media');
                button?.remove();
            }
        },

        /** @param {HTMLElement} video */
        addVideoButton: (video) => {
            logInfo('Adding video button to:', video);

            let button;

            const onError = (err) => {
                logError('Error during addVideoButton:', err);
                video.removeAttribute('usy-media');
                button?.remove();
            }

            try {
                video.setAttribute('usy-media', '');

                const article = Tweet.nearestTweet(video);
                const tweetUrl = Tweet.url(article);

                let saveId = Helpers.idWithNumber(tweetUrl, Image.videoRespectiveIndex(video, article));
                let [tweetId, mediaIndex] = saveId.split('-');

                const applyButton = () => {
                    MediaCache.get(tweetId).then((media) => {
                        const mark_button = (button) => {
                            button.setAttribute('ti-id', saveId);
                            if (GlobalSettings.download_preferences.download_history_enabled) { // mark image
                                GlobalBackground.download_history_has(saveId).then((response) => {
                                    if (response === true) Button.mark(button);
                                    else Button.unmark(button);
                                });
                            }
                        }

                        if (media[(+mediaIndex) - 1].isGif === true) {
                            button = Image.genericButton(video, Image.downloadButtonCallback);
                            mark_button(button);
                            Image.addThumbnailSupport(button);
                        } else {
                            const observerSettings = {childList: true, subtree: true};
                            const observer = new MutationObserver((_, observer) => {
                                const share = video.querySelector(Selectors.video_settings_button);
                                if (share && !video.querySelector('[usy-media]')) {
                                    button ??= Button.newButton(share.cloneNode(true), download_button_path, Image.downloadButtonCallback,
                                        "usy-media", Image.downloadButtonCallback, null,
                                        (btn) => {
                                            btn.firstElementChild.firstElementChild.style.color = '#ffffff';
                                            btn.classList.add('usy-inline');
                                        });
                                    // mark each time it comes into view to refresh state
                                    mark_button(button);
                                    observer.disconnect();
                                    share.previousElementSibling.previousElementSibling.before(button);
                                    observer.observe(video, observerSettings);
                                }
                            });
                            observer.observe(video, observerSettings);

                            const interval = setInterval(() => {
                                if (!video.isConnected) {
                                    observer.disconnect();
                                    clearInterval(interval);
                                }
                            }, 1000);
                        }
                    }).catch(onError);
                }

                const quotedTweetContainer = article.querySelector('div[id] > div[id]');
                // Check if this video is inside the quoted tweet. In this case, we have to rely on the mapping of
                // tweet IDs to the quoted tweet IDs, which are intercepted alongside the media URLs.
                if (quotedTweetContainer?.contains(video)) {
                    QuotesCache.get(tweetId).then((quotedTweetId) => {
                        tweetId = quotedTweetId;
                        mediaIndex = Image.videoRespectiveIndex(video, quotedTweetContainer);
                        saveId = [tweetId, mediaIndex].join('-');
                        applyButton();
                    }).catch(onError);
                } else {
                    applyButton();
                }

                logInfo('Finished adding video button to:', video);
            } catch (e) {
                onError(e);
            }
        },

        /**
         * @param {HTMLElement} element
         * @param {MediaItem} media
         * @param {Element} [eventTarget]
         * @param {string} [customSearch]
         * @param {boolean} [full_thumb]
         */
        showThumbnail: (element, media, {eventTarget, customSearch, full_thumb} = {}) => {
            for (const e of document.querySelectorAll('.usyNotificationOuter[data-usythumb]')) e.usyCloseThumb?.();

            const fullscreen = document.createElement('div');
            fullscreen.classList.add('usyNotificationOuter');
            fullscreen.dataset.usythumb = '';
            const thumb = document.createElement((media.type === 'Video') ? 'video' : 'img');
            fullscreen.appendChild(thumb);

            thumb.classList.add('usyVideoPreview');
            thumb.setAttribute('usy-media', '');
            thumb.setAttribute('usy-noscroll', '');
            if (media.type === 'Video') {
                thumb.autoplay = true;
                thumb.muted = false;
                thumb.loop = true;
                thumb.controls = false;
            }
            thumb.style.visibility = 'hidden';

            document.body.appendChild(fullscreen);

            const controller = new AbortController();

            const eventElem = eventTarget ?? element;

            let hiResShown = false;
            /** @type {(e: PointerEvent) => any} */
            const showHiRes = full_thumb ? (() => {}) : ((e) => {
                if ((e.pointerType === 'mouse') && (e.button === 1)) { // middle click
                    closeThumb();
                    e.preventDefault();
                    e.stopPropagation();
                    if (!hiResShown) {
                        hiResShown = true;
                        returnObj.closeThumb = Image.showThumbnail(element, media,
                            {eventTarget, customSearch, full_thumb: true})
                            .closeThumb;
                    }
                }
            });

            /** @param {PointerEvent | MouseEvent} [e] */
            const closeThumb = (e) => {
                if ((e?.pointerType === 'mouse') && (e.button === 1)) {
                    e.preventDefault();
                    return;
                }
                eventElem.removeEventListener('pointerleave', closeThumb);
                eventElem.removeEventListener('pointerdown', closeThumb, { capture: true });
                eventElem.removeEventListener('click', closeThumb, { capture: true });
                eventElem.removeEventListener('auxclick', showHiRes, { capture: true });
                window.removeEventListener('popstate', closeThumb, { capture: true });
                window.removeEventListener('scroll', closeThumb, { capture: true });
                fullscreen.remove();
                controller.abort();
            }
            const returnObj = {closeThumb};

            fullscreen.usyCloseThumb = closeThumb;

            thumb.addEventListener((media.type === 'Video') ? 'loadeddata' : 'load', async () => {
                if (media.type !== 'Video' && typeof thumb.decode === 'function') {
                    await thumb.decode().catch(() => {});
                }
                if (controller.signal.aborted || !fullscreen.isConnected) return;
                if (!isAndroid && !Array.from(Helpers.allHoveringElements()).includes(eventElem)) {
                    closeThumb();
                    return;
                }

                const {left, width, top, bottom} = element.getBoundingClientRect();
                const bottomDistance = window.innerHeight - bottom;

                if (bottomDistance > top) { // show on bottom
                    thumb.style.top = `${bottom}px`;
                    thumb.style.setProperty('--usy-max-height', `${bottomDistance}px`);
                } else { // show on top
                    thumb.style.bottom = `${window.innerHeight - top}px`;
                    thumb.style.setProperty('--usy-max-height', `${top}px`);
                }

                const {width: thumbwidth} = thumb.getBoundingClientRect();
                thumb.style.left = `${left + (width / 2) - (thumbwidth / 2)}px`;

                const {left: thumbleft, right: thumbright, top: thumbtop, bottom: thumbbottom} = thumb.getBoundingClientRect();
                if (thumbleft < 0) {
                    thumb.style.right = '';
                    thumb.style.left = `0px`;
                } else if (thumbright > window.innerWidth) {
                    thumb.style.left = '';
                    thumb.style.right = '0px';
                }

                if (thumbbottom > window.innerHeight) {
                    thumb.style.top = '';
                    thumb.style.bottom = '0px';
                } else if (thumbtop < 0) {
                    thumb.style.bottom = '';
                    thumb.style.top = '0px';
                }

                thumb.style.visibility = '';
            }, { once: true, signal: controller.signal });

            thumb.addEventListener('error', closeThumb);

            eventElem.addEventListener('pointerleave', closeThumb);
            eventElem.addEventListener('click', closeThumb, { capture: true });
            eventElem.addEventListener('auxclick', showHiRes, { capture: true });
            eventElem.addEventListener('pointerdown', closeThumb, { capture: true });
            window.addEventListener('popstate', closeThumb, { capture: true });
            window.addEventListener('scroll', closeThumb, { capture: true });

            if (full_thumb) {
                thumb.src = media.url;
            } else {
                if (media.type === 'Image') {
                    let baseUrl = media.url.split('?')[0];
                    const embedded = document.querySelector(`img[src^="${baseUrl}"]:not(.usyVideoPreview)`);
                    thumb.src = (embedded?.currentSrc || embedded?.src)
                        ?? ((customSearch) ? (baseUrl + customSearch) : (media.url.replaceAll('&name=orig', '&name=360x360')));
                } else {
                    thumb.src = media.url_lowres ?? media.url;
                }
            }
            return returnObj;
        },

        /** @param {HTMLElement} button */
        addThumbnailSupport: (button) => {
            const timeout = +GlobalSettings.download_preferences.hover_thumbnail_timeout;
            if (!(isAndroid) && (timeout >= 0)) {
                const id_specific = button.getAttribute('ti-id');
                if (id_specific) {
                    const [id, index] = id_specific.split('-');
                    MediaCache.get(id).then(/** @param {MediaItem[]} media*/(media) => {
                        let hoverTimeout;
                        let hoverActive = false;
                        const selected_media = media[(+index) - 1];
                        button.addEventListener('pointerenter', () => {
                            if (hoverActive) return;
                            hoverActive = true;
                            clearTimeout(hoverTimeout);
                            if (timeout === 0) {
                                Image.showThumbnail(button, selected_media);
                            } else {
                                hoverTimeout = setTimeout(Image.showThumbnail,
                                    timeout * 1000,
                                    button, selected_media);
                            }
                        });
                        const clearTimer = () => {
                            hoverActive = false;
                            clearTimeout(hoverTimeout);
                        };
                        // clear timer on click or mouse exit
                        button.addEventListener('pointerleave', clearTimer);
                        button.addEventListener('click', clearTimer, {capture: true});
                        button.addEventListener('pointerdown', clearTimer, {capture: true});
                    });
                }
            }
        },

        buttonModes: {
            0: ['usy-top', 'usy-left'],
            1: ['usy-top', 'usy-right'],
            2: ['usy-bottom', 'usy-left'],
            3: ['usy-bottom', 'usy-right'],
        },

        setButtonHeight: (image, button) => {
            const {image_button_height_value: ibh,image_button_height_value_small: ibhs,
                    small_image_size_threshold, image_button_scale} = GlobalSettings.image_preferences,
                {image_button_height_value: {default: dibh}, image_button_height_value_small: {default: dibhs}} = GlobalDefaults.image_preferences;

            if (ibh === dibh && ibhs === dibhs) return;

            const height = image.clientHeight;

            if (height <= 0 && image.isConnected) setTimeout(Image.setButtonHeight, 50, image, button);
            else if (height > +small_image_size_threshold) {
                if (ibh !== dibh) button.style.height = `${+ibh / +image_button_scale}%`;
            } else if (ibhs !== dibhs) button.style.height = `${+ibhs / +image_button_scale}%`;
        },

        /** @returns {HTMLElement} */
        createDownloadButton: (() => {
            const outer = document.createElement('div'),
                button = document.createElement('button'),
                svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
                g = document.createElementNS('http://www.w3.org/2000/svg', 'g'),
                path = document.createElementNS('http://www.w3.org/2000/svg', 'path');

            g.appendChild(path);
            svg.appendChild(g);
            button.appendChild(svg);
            outer.appendChild(button);

            svg.setAttributeNS(null, 'viewBox', '0 0 24 24');
            path.setAttributeNS(null, 'fill', 'currentColor');

            return () => outer.cloneNode(true);
        })(),

        /**
         * @param {HTMLImageElement} image
         * @returns {string}
         */
        respectiveURL: (image) => {
            let urlElem = image.closest('[href]');
            let url = urlElem?.href;

            const isInChat = url?.includes?.('/i/');

            if (url && !isInChat) return url;

            if (Tweet.maximised()) {
                url = window.location.href;
                const li = image.closest('li');
                if (li) {
                    const valid = li.parentElement.querySelectorAll('li:not(:has(img[alt="placeholder"])), video');
                    url = url.replace(/(\/(?:photo|video)\/)\d+([?#].*)?$/, `$1${Array.from(valid).indexOf(li) + 1}`);
                }
            } else if (url && isInChat) { // is chat? and who knows what else
                url = `${url.split('?')[0]}/photo/${Array.from(urlElem.querySelectorAll('img:not([alt="user avatar"]), video')).indexOf(image) + 1}`;
            }

            if (url) return url;
        },

        /**
         * @param {HTMLElement} video
         * @param {HTMLElement} [tweet]
         * @returns {tweetNum}
         */
        videoRespectiveIndex: (video, tweet) => {
            if (Tweet.maximised()) {
                const li = video.closest('li');
                if (li) {
                    const valid = li.parentElement.querySelectorAll('li:not(:has(img[alt="placeholder"]))');
                    return Array.from(valid).indexOf(li) + 1;
                } else {
                    return 1;
                }
            } else {
                if (!tweet) tweet = Tweet.nearestTweet(video);
                return Array.from(tweet.querySelectorAll('[data-testid="tweetPhoto"]'))
                    .indexOf(video.closest('[data-testid="tweetPhoto"]')) + 1;
            }
        },

        /**
         * @param {MouseEvent} ev
         */
        downloadButtonCallback: (ev) => {
            const save_id = ev.currentTarget.getAttribute('ti-id')
                ?? ev.currentTarget.getAttribute('ti-id-vague');
            const split = save_id.split('-');
            // - 1 is because indexes are 1-20
            const media = MediaCache.cache.get(split[0]);

            if (!media) {
                logError('Failed to get media for downloadButtonCallback with event:', ev);
                if (Tweet.inChatPage()) {
                    Notification.create('Downloading does not work in chat pages anymore due to the new chat system!', 'error');
                } else {
                    Notification.create('Failed to get media for tweet!', 'error');
                }
                return;
            }

            const modifiers = (ev.type === 'click') ? Helpers.eventModifiers(ev) : null;
            if (modifiers?.download_all && media.length > 1) {
                Downloaders.download_all(media, modifiers,
                    GlobalSettings.download_preferences.download_all_override_saved ? {override: true} : {softOverride: true});
            } else if (GlobalSettings.download_preferences.download_picker_on_media_page
                && media?.length > 1 && location.pathname.endsWith('/media')) {
                // if using ti-id-vague, this should always be true
                Notification.createDownloadChoices(media, ev);
            } else {
                const /** @type {MediaItem} */ exactMedia = media?.[(+split[1]) - 1];
                Button.handleClick(ev, save_id, () => {
                    if (exactMedia) {
                        Downloaders.download_all(exactMedia, modifiers ?? Helpers.eventModifiers(ev));
                    } else {
                        Notification.create('Error saving, try again', 'error');
                    }
                }, exactMedia.type.toLowerCase() ?? 'media');
            }
        },

        resetAll: () => {
            for (const button of document.querySelectorAll('[usy-media].usybuttonclickdiv, [usy-download].usybuttonclickdiv')) button.remove();
            for (const image of document.querySelectorAll('[usy-media]')) image.removeAttribute('usy-media');
            for (const image of document.querySelectorAll('[usy-download]')) image.removeAttribute('usy-download');
        },

        getButtons: (id) => document.querySelectorAll(`[ti-id="${id}"]`)
    };

    const URLS = { // URL modification functions
        vxIfy: (url) => {
            return `https://${URLS.getPrefix()}/${url.substring(14)}${URLS.getTranslationSuffix()}`;
        },

        getPrefix: () => {
            const {url_prefix, custom_url} = GlobalSettings.vx_preferences;
            return (url_prefix === 'x.com') ? custom_url : url_prefix;
        },
        getTranslationSuffix: () => {
            const {vx_append_translation} = GlobalSettings.vx_preferences;
            if (vx_append_translation === '') {
                return '';
            } else {
                return `/${vx_append_translation}`;
            }
        }
    };

    const Button = { // Button functions
        triggerHaptics: () => {
            if (GlobalSettings.setting?.button_haptics && isAndroid && ('vibrate' in navigator)) {
                try {
                    navigator.vibrate(20);
                } catch {}
            }
        },

        /**
         * @param {HTMLElement} shareButton
         * @param {string | null} [path]
         * @param {function} clickCallback
         * @param {string} attribute
         * @param {function} [rightClickCallback]
         * @param {EventListeners[]} [customListeners]
         * @param {function(HTMLElement): any} [extra]
         * @returns {HTMLElement}
         */
        newButton: (shareButton, path, clickCallback, attribute, rightClickCallback, customListeners, extra) => {
            shareButton = shareButton.cloneNode(true);
            shareButton.classList.add('usybuttonclickdiv');
            shareButton.setAttribute(attribute, "");
            const button = shareButton.querySelector('button');
            button.setAttribute('usy', '');
            button.disabled = false;
            button.classList.remove('r-icoktb'); // private tweet buttons more visible
            if (path) {
                shareButton.querySelector('path').setAttribute("d", path);
            }
            shareButton.addEventListener('pointerover', Button.onhover.bind(null, button.firstElementChild));
            shareButton.addEventListener('pointerout', Button.stophover.bind(null, button.firstElementChild, button.firstElementChild.style.color));
            shareButton.addEventListener('click', Button.triggerHaptics);
            shareButton.addEventListener('click', clickCallback);
            shareButton.addEventListener('click', Button.stopAllEvents);
            if (rightClickCallback) {
                shareButton.addEventListener('contextmenu', rightClickCallback);
                shareButton.addEventListener('contextmenu', Button.stopAllEvents);
            }
            if (customListeners) for (const {type, listener, options} of customListeners) {
                if (options) shareButton.addEventListener(type, listener, options);
                else shareButton.addEventListener(type, listener);
            }
            extra?.(shareButton);
            return shareButton;
        },

        stopAllEvents: (e) => {
            e.preventDefault();
            e.stopPropagation();
        },

        /** @param {HTMLElement} button */
        mark: (button) => button.classList.add('usyMarked'),
        /** @param {HTMLElement} button */
        unmark: (button) => button.classList.remove('usyMarked'),
        /** @param {HTMLElement} bc */
        onhover: (bc) => {
            bc.classList.add('r-1cvl2hr');
            bc.style.color = '';
            bc.firstElementChild.firstElementChild.classList.replace('r-1niwhzg', 'r-1peqgm7');
        },
        /**
         * @param {HTMLElement} bc
         * @param {string} origColour
         */
        stophover: (bc, origColour) => {
            bc.classList.remove('r-1cvl2hr');
            bc.style.color = origColour;
            bc.firstElementChild.firstElementChild.classList.replace('r-1peqgm7', 'r-1niwhzg');
        },

        resetAll: () => {
            for (const e of document.querySelectorAll('.usybuttonclickdiv,.usyScrollToTopButton')) e.remove();
            for (const attr of ['usy', 'usy-bookmarked', 'usy-download', 'usy-has-media', 'usy-media', 'usy-noscroll']) {
                for (const e of document.querySelectorAll(`[${attr}]`)) e.removeAttribute(attr);
            }
            for (const e of document.querySelectorAll('[usy-profile-url-media-adjusted]')) {
                if (e.dataset.usyOrigHref) e.setAttribute('href', e.dataset.usyOrigHref);
                e.removeAttribute('usy-profile-url-media-adjusted');
            }
            for (const e of document.querySelectorAll('[usy-profile-url-media]')) {
                e.removeAttribute('usy-profile-url-media');
            }
            for (const e of document.querySelectorAll('[usy-media-tab-adjusted]')) {
                if (e.dataset.usyOrigMediaHref) e.setAttribute('href', e.dataset.usyOrigMediaHref);
                e.removeAttribute('usy-media-tab-adjusted');
            }
        },

        /**
         * @param {HTMLElement} elem
         * @returns {HTMLElement | null}
         */
        closest: (elem) => elem.closest('.usybuttonclickdiv'),

        /**
         * @param {MouseEvent} ev
         * @param {saveId} save_id
         * @param {(...any) => any} func
         * @param {string} [type]
         */
        handleClick: (ev, save_id, func, type='media') => {
            if (ev?.type === 'click') {
                func();
            } else if (GlobalSettings.download_preferences.download_history_enabled) {
                GlobalBackground.download_history_has(save_id).then((r) => {
                    // buttons implicitly adjusted
                    if (r === true) {
                        Notification.create(`Removing ${type} from saved`, 'history_remove');
                        void GlobalBackground.download_history_remove(save_id);
                    } else {
                        Notification.create(`Adding ${type} to saved`, 'history_add');
                        void GlobalBackground.download_history_add(save_id);
                    }
                });
            }
        }
    };

    const Notification = {
        /**
         * @param {string} text
         * @param {NotificationTypes} type
         * @param {number} [timeout]
         * @returns {HTMLDivElement}
         */
        create: (text, type, timeout = 5000) => {
            if (!GlobalSettings.hidden_extension_notifications[type]) {
                document.querySelectorAll('div.usyDefaultNotification').forEach((e) => e.remove());
                const outer = document.createElement('div'), inner = document.createElement('div');
                outer.appendChild(inner);
                outer.classList.add('usyNotificationOuter', 'usyDefaultNotification');
                inner.classList.add('usyNotificationInner');
                inner.textContent = text;
                if (ACCENT_COLOUR) inner.style.backgroundColor = ACCENT_COLOUR;

                const fixInterval = setInterval(() => {
                    if (inner?.isConnected) {
                        if (Notification.getCurrentTwitterNotif()) inner.style.transform = 'translateY(-50px)';
                        else inner.style.transform = '';
                    } else clearInterval(fixInterval);
                }, 200);

                document.body.appendChild(outer);
                setTimeout(() => {
                    inner.classList.add('usyFadeOut');
                    inner.addEventListener('transitionend', (e) => {
                        if (e.target === e.currentTarget) {
                            outer.remove();
                            clearInterval(fixInterval);
                        }
                    });
                }, timeout);
                return inner;
            }
        },

        /**
         * @param {string} text
         * @param {MediaItem} media
         * @param {EventModifiers} modifiers
         */
        persistentError: (text, media, modifiers) => {
            const outer = document.querySelector('.usyErrorNotificationOuter')
                || document.createElement('div');
            const inner = document.createElement('div');
            outer.classList.add('usyNotificationOuter', 'usyErrorNotificationOuter');
            inner.classList.add('usyNotificationInner', 'usyErrorNotificationInner');
            const innerText = document.createElement('div');
            const innerChoices = document.createElement('div');
            const retryChoice = document.createElement('div');
            const viewChoice = document.createElement('a');
            const cancelChoice = document.createElement('div');

            innerText.textContent = text;
            innerChoices.style.cursor = 'pointer';

            retryChoice.textContent = 'Retry';
            viewChoice.textContent = 'View Tweet';
            cancelChoice.textContent = 'Cancel';

            const removeElement = () => {
                Button.triggerHaptics();
                if (outer.children.length === 2) outer.remove();
                else inner.remove();
            }

            retryChoice.addEventListener('click', () => {
                void Downloaders.download_all(media, modifiers);
                removeElement();
            });

            viewChoice.href = media.tweetURL;
            viewChoice.target = '_blank';

            viewChoice.addEventListener('click', removeElement);
            cancelChoice.addEventListener('click', removeElement);

            innerChoices.append(retryChoice, viewChoice, cancelChoice);
            inner.append(innerText, innerChoices);

            if (!outer.isConnected) {
                const clear = document.createElement('div');
                clear.classList.add('usyNotificationInner', 'usyErrorNotificationInner', 'usyErrorNotificationClear');
                clear.textContent = 'Clear all errors';
                clear.style.cursor = 'pointer';
                clear.addEventListener('click', () => {
                    Button.triggerHaptics();
                    outer.remove();
                });

                outer.append(inner, clear);

                document.body.appendChild(outer);
            } else {
                outer.lastElementChild.before(inner);
            }
        },

        /**
         * @param {string} text
         */
        informationalError: (text) => {
            const outer = document.querySelector('.usyErrorNotificationOuter')
                || document.createElement('div');
            const inner = document.createElement('div');
            outer.classList.add('usyNotificationOuter', 'usyErrorNotificationOuter');
            inner.classList.add('usyNotificationInner', 'usyErrorNotificationInner');
            const innerText = document.createElement('div');
            const innerChoices = document.createElement('div');
            const okChoice = document.createElement('div');

            innerText.textContent = text;
            innerChoices.style.cursor = 'pointer';

            okChoice.textContent = 'Ok';

            const removeElement = () => {
                Button.triggerHaptics();
                if (outer.children.length === 2) outer.remove();
                else inner.remove();
            }

            okChoice.addEventListener('click', async () => {
                removeElement();
                void extension.storage.local.set({
                    tmp: {
                        new_ui_message_accepted: true,
                        ...(((await extension.storage.local.get(['tmp'])) || {})?.tmp || {})
                    }
                });
            });

            innerChoices.append(okChoice);
            inner.append(innerText, innerChoices);

            if (!outer.isConnected) {
                const clear = document.createElement('div');
                clear.classList.add('usyNotificationInner', 'usyErrorNotificationInner', 'usyErrorNotificationClear');
                clear.textContent = 'Clear all errors';
                clear.style.cursor = 'pointer';
                clear.addEventListener('click', () => {
                    Button.triggerHaptics();
                    outer.remove();
                });

                outer.append(inner, clear);

                document.body.appendChild(outer);
            } else {
                outer.lastElementChild.before(inner);
            }
        },

        clearFullscreen: () => {
            document.querySelectorAll('div.usyNotificationOuter.usyFullscreen').forEach((e) => e.remove());
        },

        /**
         * @param {MediaItem[]} choices
         * @param {Event} event
         */
        createDownloadChoices: (choices, event) => {
            logInfo('Creating download choices for event:', choices, event);

            Notification.clearFullscreen();
            /** @type {EventListeners[]} */
            const notificationEventListeners = [];
            const fullscreen = document.createElement('div'),
                popup = document.createElement('div');

            const closestBtn = Button.closest(event.target);
            /** @type {DOMRect} */
            let btnRect;

            let lastPopupY = 0;
            let lastPopupX = 0;
            const setPopupX = (x) => {
                lastPopupX = x;
                popup.style.setProperty('--usy-x', `${lastPopupX}px`);
            };
            const setPopupY = (y) => {
                lastPopupY = y;
                popup.style.setProperty('--usy-y', `${lastPopupY}px`);
            };

            /** @type {number} */
            let originalScrollY = window.scrollY;
            let fixScrollPosition = () => setPopupY(btnRect.y - (window.scrollY - originalScrollY));
            let fixPopupX = () => setPopupX(btnRect.x);
            const originalFixPopupX = fixPopupX;
            const rightFixPopupX = () => setPopupX(btnRect.right - window.innerWidth);
            const leftFixPopupX = () => setPopupX(0);

            /** @type {DOMRect} */
            let rect;

            fullscreen.classList.add('usyNotificationOuter', 'usyFullscreen');
            popup.classList.add('usyDownloadChoicePopup');
            popup.style.top = '0px';

            const resizeListener = () => {
                btnRect = closestBtn.getBoundingClientRect();
                rect = popup.getBoundingClientRect();
                originalScrollY = window.scrollY;

                let right = rect.right;
                const styleAttr = popup.getAttribute('style');
                const hasRight = styleAttr.includes('right:');

                if (hasRight) right = rect.right + rect.width - btnRect.width;

                if (right > window.innerWidth) {
                    if (styleAttr.includes('left:')) popup.style.removeProperty('left');
                    if (!hasRight) popup.style.right = '0px';
                    fixPopupX = rightFixPopupX;
                } else {
                    if (hasRight) popup.style.removeProperty('right');
                    if (!styleAttr.includes('left:')) popup.style.left = '0px';
                    if (rect.left <= 0) fixPopupX = leftFixPopupX;
                    else fixPopupX = originalFixPopupX;
                }

                fixPopupX();
                fixScrollPosition();
            };

            notificationEventListeners.push({
                type: 'resize',
                listener: resizeListener
            });

            const bgColor = window.getComputedStyle(document.body).backgroundColor;
            popup.style.backgroundColor = bgColor;
            popup.style.setProperty('--usy-bg', bgColor);

            let closeThumbnail;
            fullscreen.addEventListener('click', () => {
                for (const {type, listener, options} of notificationEventListeners) {
                    if (options) window.removeEventListener(type, listener, options);
                    else window.removeEventListener(type, listener);
                }
                Notification.clearFullscreen();
                closeThumbnail?.closeThumb?.();
            });

            const isScrollable = choices.length > 5;
            const choiceParent = isScrollable ? document.createElement('div') : popup;
            let listWrapper;
            if (isScrollable) {
                listWrapper = document.createElement('div');
                listWrapper.classList.add('usyDownloadChoiceListWrapper');
                choiceParent.classList.add('usyDownloadChoiceList');
                listWrapper.appendChild(choiceParent);
                popup.appendChild(listWrapper);
            }

            for (const {index, type, save_id} of choices) {
                const btn = Notification.getChoiceButton(`${type} ${index}`, true);
                btn.dataset.index = index.toString();
                btn.setAttribute('ti-id', save_id);

                if (GlobalSettings.download_preferences.download_history_enabled) {
                    GlobalBackground.download_history_has(save_id).then((r) => r && Button.mark(btn));
                }

                choiceParent.appendChild(btn);
            }
            popup.appendChild(Notification.getChoiceButton('Download All'));
            popup.addEventListener('click', (e) => {
                const choiceBtn = e.target.closest('.usyDownloadChoiceButton');
                if (!choiceBtn) {
                    e.stopPropagation();
                    return;
                }
                Button.triggerHaptics();
                const choice = +choiceBtn.dataset.index - 1;
                const modifiers = Helpers.eventModifiers(e);
                if (!Number.isInteger(choice) || modifiers.download_all) {
                    Downloaders.download_all(choices, modifiers,
                        GlobalSettings.download_preferences.download_all_override_saved ? {override: true} : {softOverride: true});
                } else Downloaders.download_all(choices[choice], modifiers);
            });
            popup.addEventListener('contextmenu', (e) => {
                const btn = e.target.closest('.usyDownloadChoiceButton'), save_id = btn?.getAttribute('ti-id');
                if (save_id) {
                    e.preventDefault();
                    Button.handleClick(null, save_id, null);
                }
            });

            { // thumbnails
                let lastIndex;
                let index = 0;
                let customSearch;
                for (const m of choices) {
                    if (m.type === 'Image') {
                        const embedded = document.querySelector(`img[src^="${m.url.split('?')[0]}"]:not(.usyVideoPreview)`);
                        const url = embedded?.currentSrc || embedded?.src;
                        if (url) {
                            customSearch = '?' + url.split('?')[1];
                        }
                        break;
                    }
                }
                for (const button of popup.querySelectorAll('.usyThumbnailDiv')) {
                    const currentIndex = index;
                    const choice = choices[currentIndex];
                    const showThumbnail = () => {
                        if (currentIndex !== lastIndex) {
                            closeThumbnail = Image.showThumbnail(popup, choice, {eventTarget: button, customSearch});
                        }
                        lastIndex = currentIndex;
                    }
                    const pointerEvent = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        Button.triggerHaptics();
                        lastIndex = null;
                        showThumbnail();
                    }
                    button.addEventListener('pointerdown', pointerEvent);
                    button.addEventListener('click', pointerEvent);
                    button.addEventListener('pointermove', showThumbnail);
                    button.addEventListener('pointerleave', () => {
                        lastIndex = null;
                    });
                    ++index;
                }
            }

            fullscreen.appendChild(popup);
            document.body.appendChild(fullscreen);

            if (isScrollable) {
                const fifth = choiceParent.children[4];
                if (fifth) {
                    choiceParent.style.maxHeight = `${fifth.offsetTop + (fifth.offsetHeight / 2)}px`;
                }
                const updateScrollBlur = () => {
                    const { scrollTop, scrollHeight, clientHeight } = choiceParent;
                    listWrapper.classList.toggle('usyCanScrollUp', scrollTop > 1);
                    listWrapper.classList.toggle('usyCanScrollDown', scrollTop + clientHeight < scrollHeight - 1);
                };
                choiceParent.addEventListener('scroll', updateScrollBlur, { passive: true });
                updateScrollBlur();
            }

            resizeListener();
            resizeListener(); // twice on purpose here
            if (rect.bottom > window.innerHeight) {
                popup.style.removeProperty('top');
                popup.style.bottom = '0px';
                fixScrollPosition = () => setPopupY(btnRect.y + btnRect.height - window.innerHeight - (window.scrollY - originalScrollY));
                fixScrollPosition();
            } else if (GlobalSettings.download_preferences.download_all_near_click) {
                popup.firstElementChild.before(popup.lastElementChild);
            }

            notificationEventListeners.push({type: 'scroll', listener: fixScrollPosition, options: { passive: false }});
            popup.classList.add('animate');

            for (const {type, listener, options} of notificationEventListeners) {
                if (options) window.addEventListener(type, listener, options);
                else window.addEventListener(type, listener);
            }

            logInfo('Finished creating download choices for event:', choices, event);
        },

        /**
         * @param {string} text
         * @param {boolean} [thumbnail]
         * @returns {HTMLButtonElement}
         */
        getChoiceButton: (text, thumbnail = false) => {
            const b = document.createElement('button'),
                t = document.createElement('b');
            b.classList.add('usyDownloadChoiceButton');
            t.textContent = text;
            b.appendChild(t);
            if (thumbnail) {
                const thumb = document.createElement('div');
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                svg.appendChild(path);
                svg.setAttributeNS(null, 'viewBox', '0 0 14 14');
                path.setAttributeNS(null, 'd', thumbnail_path);
                path.setAttributeNS(null, 'fill', '#ffffff');
                thumb.classList.add('usyThumbnailDiv');
                thumb.appendChild(svg);
                b.appendChild(thumb);
            }
            return b;
        },

        getCurrentTwitterNotif: () => document.body.querySelector('[data-testid="toast"]'),

        /**
         * @returns {{downloadFinished: (function(string): Promise<void>), onProgress: function(number | null, number), downloadError: function(string, MediaItem, EventModifiers)}}
         */
        createMobileDownloadPopup: () => {
            const outer = document.querySelector('.usyDownloadNotificationOuter')
                || document.createElement('div');
            const inner = document.createElement('div');
            const progressBar = document.createElement('div');
            const textBox = document.createElement('div');
            outer.classList.add('usyNotificationOuter', 'usyDownloadNotificationOuter');
            inner.classList.add('usyNotificationInner', 'usyDownloadNotificationInner');
            progressBar.classList.add('usyDownloadProgressBar');
            textBox.classList.add('usyDownloadTextBox');
            inner.append(progressBar, textBox);

            if (!outer.isConnected) {
                // create collapse element
                const collapse = document.createElement('div');
                collapse.classList.add('usyNotificationInner', 'usyDownloadNotificationInner');
                const textBox = document.createElement('div');
                textBox.classList.add('usyDownloadTextBox');
                collapse.appendChild(textBox);
                collapse.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    Button.triggerHaptics();
                    textBox.textContent = (outer.classList.toggle('usyNotificationOuterCollapsed')) ?
                        'Show download queue' : 'Hide download queue';
                });
                collapse.click();

                outer.append(inner, collapse);
                document.body.appendChild(outer);
            } else {
                outer.prepend(inner);
            }

            return {
                downloadFinished: (filename) => new Promise(resolve => {
                    textBox.textContent = `Click here to download\n${filename}`;
                    progressBar.style.width = '100%';
                    inner.style.cursor = 'pointer';
                    inner.addEventListener('click', () => {
                        Button.triggerHaptics();
                        resolve();
                        if (outer.children.length === 2) outer.remove();
                        else inner.remove();
                    });
                }),

                onProgress: (totalBytes, receivedBytes) => {
                    if (totalBytes) {
                        progressBar.style.width = `${(receivedBytes / totalBytes) * 100}%`;
                    }
                    textBox.textContent = `Downloaded: ${receivedBytes} / ${totalBytes ? totalBytes : 'Unknown'} Bytes`;
                },

                downloadError: (text, media, modifiers) => {
                    inner.classList.add('usyErrorNotificationInner');
                    inner.classList.remove('usyDownloadNotificationInner');
                    inner.style.cursor = 'pointer';

                    const innerText = document.createElement('div');
                    const innerChoices = document.createElement('div');
                    const retryChoice = document.createElement('div');
                    const viewChoice = document.createElement('a');
                    const cancelChoice = document.createElement('div');

                    innerText.textContent = text;
                    innerChoices.style.cursor = 'pointer';

                    retryChoice.textContent = 'Retry';
                    viewChoice.textContent = 'View Tweet';
                    cancelChoice.textContent = 'Cancel';

                    const removeElement = () => {
                        Button.triggerHaptics();
                        if (outer.children.length === 2) outer.remove();
                        else inner.remove();
                    }

                    retryChoice.addEventListener('click', () => {
                        void Downloaders.download_all(media, modifiers);
                        removeElement();
                    });

                    viewChoice.href = media.tweetURL;
                    viewChoice.target = '_blank';

                    viewChoice.addEventListener('click', removeElement);
                    cancelChoice.addEventListener('click', removeElement);

                    innerChoices.append(retryChoice, viewChoice, cancelChoice);
                    textBox.remove();
                    progressBar.remove();
                    inner.append(innerText, innerChoices);
                }
            }
        }
    };

    const Extras = {
        /**
         * @param {HTMLElement} bar
         */
        hideBottomBar: (bar) => {
            const style = bar.getAttribute('style');
            if (!style) return;

            const notifs = bar.parentElement?.parentElement?.previousElementSibling;
            const par = notifs?.parentElement;
            if (par && !(par.style.transition)) par.style.transition = 'transform 300ms ease-in-out, opacity 300ms ease-in-out';
            if (style.includes('opacity: 1')) {
                if (par) {
                    par.style.transform = '';
                    par.style.opacity = '';
                }
            } else {
                if (notifs && par) {
                    const match = notifs.style.transform.match(/translateY\((.*)\)/);
                    if (match) par.style.transform = `translateY(calc(-1 * ${match[1]}))`;
                    else par.style.opacity = '0';
                }
            }
        },

        /**
         * @param {HTMLAnchorElement} link
         */
        replaceURL: (link) => {
            const tcoUrl = link.href.split('?')[0];
            if (link.getAttribute('usy-url-replaced') === tcoUrl) return;
            link.setAttribute('usy-url-replaced', tcoUrl);
            UrlCache.get(tcoUrl)
                .then((r) => {
                    if (link.href.split('?')[0] === tcoUrl) {
                        link.href = r;
                        if (!r.startsWith('https://t.co/')) link.removeAttribute('usy-url-replaced');
                    }
                })
                .catch((err) => console.warn(`Failed to replace URL for ${tcoUrl}: ${err}`));
        },

        /**
         * @param {HTMLLinkElement} link
         */
        makeURLMedia: (link) => {
            link.setAttribute('usy-profile-url-media', '');
            const href = link.getAttribute('href');
            if ((Helpers.countChar(href, '/') === 1) &&
                (link.role !== 'tab') &&
                !Helpers.builtInPaths.has(href)) {
                const suffix = GlobalSettings.listeners.replace_user_urls_with_media_type || 'media?filter=photo';
                link.dataset.usyOrigHref = href;
                if (link.href.endsWith('/')) link.href += suffix;
                else link.href += `/${suffix}`;
                link.setAttribute('usy-profile-url-media-adjusted', '');
            }
        },

        /**
         * Rewrite the old UI profile Media tab href to match the configured default_media_tab_mode.
         * @param {HTMLAnchorElement} link
         */
        adjustMediaTabURL: (link) => {
            const mode = GlobalSettings.listeners.default_media_tab_mode;
            if (!mode) return;
            const href = link.getAttribute('href');
            if (!href || Helpers.countChar(href, '/') !== 2 || !href.endsWith('/media')) return;
            const userBase = href.slice(0, -'/media'.length);
            if (!userBase || Helpers.builtInPaths.has(userBase)) return;

            const targetHref = `${userBase}/${mode}`;
            if (href === targetHref) return;
            link.dataset.usyOrigMediaHref = href;
            link.setAttribute('href', targetHref);
            link.setAttribute('usy-media-tab-adjusted', '');
        },

        /**
         * @param {HTMLVideoElement} video
         */
        preventAutoScroll: (video) => {
            video.setAttribute('usy-noscroll', '');
            video.addEventListener('ended', (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();

                /** @type {HTMLVideoElement} */
                const video = e.currentTarget;

                video.currentTime = 0;
                void video.play();
            }, {capture: true});
        },
    };

    const Helpers = {
        /**
         * @param {string} url
         * @param {function(number, number)} progressCallback
         * @returns {Promise<Uint8Array>}
         */
        progressDownload: async (url, progressCallback) => {
            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const totalBytes = parseInt(response.headers.get('Content-Length'), 10);
            const reader = response.body.getReader();
            let receivedBytes = 0;
            const chunks = [];

            while (true) {
                const { done, value } = await reader.read();

                if (done) break;

                chunks.push(value);
                receivedBytes += value.length;
                progressCallback(totalBytes, receivedBytes);
            }

            const finalResult = new Uint8Array(receivedBytes);
            let position = 0;
            for (const chunk of chunks) {
                finalResult.set(chunk, position);
                position += chunk.length;
            }

            return finalResult;
        },

        /**
         * @param {Blob} blob
         * @param {string} filename
         */
        downloadFromBlob: (blob, filename) => {
            const link = document.createElement('a'),
                objectURL = URL.createObjectURL(blob);
            link.href = objectURL;
            link.download = filename;
            link.click();
            setTimeout(() => {
                URL.revokeObjectURL(objectURL);
            }, 5000);
        },

        /**
         * Basic download fallback for android where the downloads.download API isn't supported
         * @param {string} url
         * @param {string} filename
         * @param {MediaItem} media
         * @param {EventModifiers} modifiers
         */
        download: async (url, filename, media, modifiers) => {
            let onError = Notification.persistentError;
            try {
                if (GlobalSettings.download_preferences.use_download_progress) {
                    const {downloadFinished, onProgress, downloadError} = Notification.createMobileDownloadPopup();
                    onError = downloadError;
                    onProgress(null, 0);
                    const binary_data = await Helpers.progressDownload(url, onProgress);
                    await downloadFinished(filename);
                    Helpers.downloadFromBlob(new Blob([binary_data], {type: 'application/octet-stream'}), filename);
                } else {
                    const r = await fetch(url);
                    if (r.ok) {
                        Helpers.downloadFromBlob(await r.blob(), filename);
                    } else {
                        throw new Error(`HTTP error! status: ${r.status}`);
                    }
                }
            } catch (e) {
                logError('Error during download:', e);
                void GlobalBackground.download_history_remove(media.save_id);
                onError(`Error downloading: ${filename}`, media, modifiers);
            }
        },

        /**
         * @param {string} url
         * @param {tweetNum} [override]
         * @returns {saveId}
         */
        idWithNumber: (url, override) => {
            const a = url.split("/");
            if (!(a[5])) {
                const msg = `Unable to get id from url: ${url}`;
                logError(msg);
                throw Error(msg);
            }
            if (!(a[7]) && !override) {
                const msg = `Unable to get index from url: ${url}`;
                logError(msg);
                throw Error(msg);
            }
            return `${a[5]}-${override ?? a[7]}`;
        },

        /**
         * @param {string} url
         * @returns {tweetId}
         */
        id: (url) => url.split("/")[5],

        /** @returns {boolean} */
        shouldPreventDuplicate: () => {
            return GlobalSettings.download_preferences.download_history_enabled && GlobalSettings.download_preferences.download_history_prevent_download;
        },

        /**
         * @param {MouseEvent} e
         * @returns {EventModifiers}
         */
        eventModifiers: (e) => {
            const keys = KeyTracker.getActiveKeys(e);
            const matched = DownloadModifiers.match(keys, GlobalSettings.download_preferences.download_modifiers);
            return {
                keys,
                download_all: Boolean(matched?.download_all),
            };
        },

        allHoveringElements: () => document.querySelectorAll(':hover'),

        countChar: (str, char) => {
            let count = 0
            for (const c of str) if (c === char) ++count;
            return count;
        },

        // these are probably non exhaustive and have many that don't actually exist
        builtInPaths: new Set([
            '/notifications', '/home', '/explore', '/settings', '/lists', '/communities',
            '/search', '/hashtag', '/trending', '/account', '/profile', '/business', '/ads-get-started',
            '/help', '/tos', '/privacy', '/rules', '/cookies', '/contact', '/about', '/i', '/intent', '/share',
            '/logout', '/login', '/signup', '/welcome', '/download', '/follower_requests'
        ]),

        showScrollToTop: (() => {
            const listener = (e) => {
                Button.triggerHaptics();
                window.scrollTo({top: 0, left: 0, behavior: 'instant'});
                e.currentTarget.remove();
            }
            return () => {
                if (document.querySelector('.usyScrollToTopButton')) return;
                const btn = document.createElement('div');
                btn.classList.add('usyScrollToTopButton');
                btn.textContent = '⬆️';
                btn.addEventListener('click', listener);
                document.body.appendChild(btn);
            }
        })()
    };

    let XwebUI = null;

    const getXwebUI = () => {
        if (!XwebUI && typeof globalThis.TI_createXwebUI === 'function') {
            XwebUI = globalThis.TI_createXwebUI({
                MediaCache,
                QuotesCache,
                Downloaders,
                Notification,
                URLS,
                Helpers,
                Button,
                Image,
                Tweet,
                Extras,
                PATHS: {
                    vx: vx_button_path,
                    download: download_button_path,
                    thumbnail: thumbnail_path
                }
            });
        }
        return XwebUI;
    };

    const Observer = {
        /** @type {(MutationObserver | null)} */ observer: null,
        lastTimer: null,

        /** @type {Record<string, [string, function(HTMLElement): *, ((url: string) => boolean)?][]>} */ callbackMappings: {
            vx_button: [['article:not([usy])', Tweet.addVXButton]],
            bookmark_on_photo_page: [['article:not([usy-bookmarked])', Tweet.copyBookmarkButton]],
            inline_download_button: [['article:not([usy-download])', Tweet.addDownloadButton]],
            media_download_button: [
                [`img[src^="https://pbs.twimg.com/media/"]:not([usy-media]),
                img[src^="https://pbs.twimg.com/ext_tw_video_thumb/"]:not([usy-media]),
                img[src^="https://pbs.twimg.com/amplify_video_thumb/"]:not([usy-media]),
                img[src^="https://pbs.twimg.com/tweet_video_thumb/"]:not([usy-media]),
                video[src^="https://video.twimg.com/tweet_video/"]:not([usy-media]),
                video[src^="https://video.twimg.com/amplify_video/"]:not([usy-media]),
                img[src^="https://pbs.twimg.com/card_img/"]:not([usy-media])`, Image.addImageButton],
                [`div[data-testid="videoComponent"]:not([usy-media]), 
                img[alt="Embedded video"]:not([usy-media])`, Image.addVideoButton]],
            hide_bottom_bar_completely: [['div[data-testid="BottomBar"]', Extras.hideBottomBar]],
            replace_tweet_urls: [['a[href^="https://t.co/"]', Extras.replaceURL]],
            replace_user_urls_with_media: [['a[href^="/"]:not([usy-profile-url-media])', Extras.makeURLMedia]],
            default_media_tab_mode: [['[role="tablist"] a[role="tab"][href$="/media"]', Extras.adjustMediaTabURL]],
            prevent_video_autoscroll: [[
                'video:not([usy-noscroll])', Extras.preventAutoScroll, (url) => url.includes('/mediaViewer?')
            ]]
        },

        start: () => {
            logInfo('Starting main observer loop');
            Observer.disable();

            Button.resetAll();
            const observerSettings = {subtree: true, childList: true};
            let lastRoot;
            let activeUiMode = null; // 'xweb' | 'rweb'
            /** @type {[string, function(HTMLElement): *][]} */
            let callbacks = [];
            /** @type {[string, function(HTMLElement): *, ((url: string) => boolean)][]} */
            let conditionalCallbacks = [];
            let conditionalCallbacksExists = false;

            const buildCallbacks = (mappings) => {
                callbacks = [];
                conditionalCallbacks = [];
                const settings = {...GlobalSettings.setting, ...GlobalSettings.listeners};
                for (const m in mappings) if (settings[m]) {
                    for (const cb of mappings[m]) {
                        if (cb.length === 2) callbacks.push(cb);
                        else conditionalCallbacks.push(cb);
                    }
                }
                conditionalCallbacksExists = conditionalCallbacks.length > 0;
                logInfo(`Main observer loop callbacks (${activeUiMode}):`, callbacks);
            };

            const getCallback = () => {
                const update = () => {
                    if (!extension.runtime?.id) {
                        Observer.disable();
                        return;
                    }
                    const isXweb = Boolean(globalThis.TI_isXweb?.());
                    const nextMode = isXweb ? 'xweb' : (document.getElementById('react-root') ? 'rweb' : null);
                    if (!nextMode) return;

                    if (nextMode !== activeUiMode) {
                        activeUiMode = nextMode;
                        NEW_UI = (activeUiMode === 'xweb');
                        const mappings = NEW_UI ? (getXwebUI()?.callbackMappings ?? Observer.callbackMappings) : Observer.callbackMappings;
                        buildCallbacks(mappings);
                        lastRoot = null;
                    }

                    if (!(lastRoot?.isConnected)) {
                        lastRoot = NEW_UI ? (getXwebUI()?.getRoot() ?? document.body) : document.getElementById('react-root');
                    }

                    if (lastRoot && (callbacks.length > 0 || conditionalCallbacksExists)) {
                        if (!ACCENT_COLOUR) {
                            const colourElement = document.querySelector('a[href="/explore/tabs/for-you"]')?.firstElementChild;
                            if (colourElement) {
                                const bg = window.getComputedStyle(colourElement).color;
                                if (!bg.includes('(0, 0, 0')) ACCENT_COLOUR = bg;
                            }
                        }
                        // uses this rather than called with observer to make sure it isn't re-started
                        Observer.observer?.disconnect();
                        for (const [s, f] of callbacks) for (const a of lastRoot.querySelectorAll(s)) f(a);
                        let href;
                        if (conditionalCallbacksExists) href = window.location.href;
                        for (const [s, f, cond] of conditionalCallbacks) if (cond(href)) for (const a of lastRoot.querySelectorAll(s)) f(a);
                        Observer.observer?.observe(document.body, observerSettings);
                    }
                };

                update();
                if (GlobalSettings.setting.performance_mode) {
                    let ticking = false;
                    const updateWrapper = () => {
                        update();
                        ticking = false;
                    };
                    return () => {
                        if (!ticking) {
                            Observer.lastTimer = setTimeout(updateWrapper, 250);
                            ticking = true;
                        }
                    };
                } else {
                    return update;
                }
            };
            Observer.observer = new MutationObserver(getCallback());
            Observer.observer?.observe(document.body, observerSettings);
            logInfo('Finished starting main observer loop');
        },

        disable: () => {
            logInfo('Disabling main observer loop');
            clearTimeout(Observer.lastTimer);
            Observer.observer?.disconnect();
            Observer.observer = null;
            XwebUI?.reset?.();
        }
    };

    const ChatHelpers = {
        getDeepActiveElement: () => {
            let el = document.activeElement;
            while (el && el.shadowRoot && el.shadowRoot.activeElement) {
                el = el.shadowRoot.activeElement;
            }
            return el;
        },
        preventAutoFocus: () => {
            let count = 0;
            const MAX = 30;

            const blurIfNeeded = ()=> {
                const el = ChatHelpers.getDeepActiveElement();
                if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable)) el.blur();
                count++;
                if (count < MAX) requestAnimationFrame(blurIfNeeded);
            }

            requestAnimationFrame(blurIfNeeded);

            const handler = (e) => {
                const t = e.composedPath ? e.composedPath()[0] : e.target;
                if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) t.blur();
            };
            document.addEventListener('focus', handler, {capture: true});
            setTimeout(() => {
                document.removeEventListener('focus', handler, {capture: true});
            }, 2000);
        },
        cleanupCurrentRestore: null,
        cancelRestore: () => {
            if (!ChatHelpers.cleanupCurrentRestore) return;
            ChatHelpers.cleanupCurrentRestore();
            ChatHelpers.cleanupCurrentRestore = null;
        },
        getScroller: () => {
            const list = document.querySelector('[data-testid="dm-message-list"]');
            if (!list) return;
            return list.querySelector(':scope > div[style*="overflow"]') || list.closest('[style*="overflow"]');
        },
        validLinkHosts: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
        spaNavigate: (to, extraState = {}) => {
            logInfo("Navigating to: ", to, " With extra state: ", extraState);
            window.history.pushState({
                key: Math.random().toString(36).substring(2, 8),
                state: {
                    ...extraState,
                    previousPath: window.location.pathname
                }
            }, '', to);
            window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
            logInfo("Dispatched pop state event with state", window.history.state);
        }
    };

    /**
     * @template {keyof WindowEventMap} T
     * @typedef {Object} EventConfig
     * @property {T} event
     * @property {() => Window} target
     * @property {(e: WindowEventMap[T]) => void} listener
     * @property {AddEventListenerOptions} [options]
     */

    const Listeners = {
        /** @type {Record<string, EventConfig<any>[]>} */
        listeners: {
            vx_copy_shortcut: [{
                event: 'keydown',
                target: () => window,
                /** @param {KeyboardEvent} e */
                listener: (e) => {
                    if (e.ctrlKey && e.key.toLowerCase() === 'c' && Tweet.previewing() && window.getSelection().isCollapsed) {
                        const id = Helpers.id(window.location.href);
                        const tweetApi = NEW_UI ? (getXwebUI()?.Tweet ?? Tweet) : Tweet;
                        for (const elem of document.querySelectorAll('[usy-copy]')) {
                            try {
                                const nearest = tweetApi.nearestTweet(elem);
                                if (nearest && Helpers.id(tweetApi.url(nearest)) === id) {
                                    elem.click();
                                    break;
                                }
                            } catch {}
                        }
                    }
                }
            }],
            dont_open_new_tab_from_chat: [{
                event: 'click',
                target: () => window,
                /** @param {PointerEvent} e */
                listener: (e) => {
                    const a = e.target.closest('a');
                    const href = a?.href;
                    let host;
                    try {
                        host = (new URL(a.href)).hostname;
                    } catch {}
                    logInfo("Clicked element", a, "with href and host", href, host);
                    if (!a || !href || a.target !== '_blank' ||
                        !a.closest('[data-testid="dm-container"]') ||
                        !(ChatHelpers.validLinkHosts.includes(host))) return;

                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();

                    const scroller = ChatHelpers.getScroller();
                    const state = ((typeof window.history.state !== 'object') || !(window.history.state) ? ({}) : (window.history.state));
                    if (scroller) {
                        state.ti__chat_bottom_dist = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
                        window.history.replaceState(state, '', window.location.href);
                    }

                    ChatHelpers.spaNavigate(a.href, state.state || {});
                    ChatHelpers.preventAutoFocus();
                },
                options: {
                    capture: true,
                }
            },
                {
                    event: 'popstate',
                    target: () => window,
                    listener: () => {
                        ChatHelpers.preventAutoFocus();
                        if (window.history.state && Object.hasOwn(window.history.state, 'ti__chat_bottom_dist')) {
                            const offset = window.history.state.ti__chat_bottom_dist;

                            ChatHelpers.cancelRestore();
                            let observer;
                            let timeoutId;
                            let stopped;

                            const applyScroll = () => {
                                if (stopped) return;
                                const scroller = ChatHelpers.getScroller();
                                if (!scroller) return;
                                scroller.style.scrollBehavior = 'auto';
                                scroller.scrollTop = Math.max(0, scroller.scrollHeight - offset - scroller.clientHeight);
                            }

                            const cleanup = () => {
                                stopped = true;
                                ChatHelpers.cleanupCurrentRestore = null;
                                if (observer) {
                                    observer.disconnect();
                                    observer = null;
                                }
                                if (timeoutId) {
                                    clearTimeout(timeoutId);
                                    timeoutId = null;
                                }
                            }

                            ChatHelpers.cleanupCurrentRestore = cleanup;

                            let waitCount = 0;
                            const waitForChat = ()=> {
                                if (stopped) return;
                                if (ChatHelpers.getScroller()) {
                                    const container = document.querySelector('[data-testid="dm-message-list-container"]');
                                    if (container) {
                                        observer = new MutationObserver(applyScroll);
                                        observer.observe(container, {childList: true, subtree: true, attributes: true});
                                    }

                                    let frameCount = 0;
                                    const frame = () => {
                                        if (stopped) return;
                                        applyScroll();
                                        ++frameCount;
                                        if (frameCount < 120) requestAnimationFrame(frame);
                                        else cleanup();
                                    }
                                    requestAnimationFrame(frame);

                                    timeoutId = setTimeout(cleanup, 5000);
                                }
                                else if (waitCount < 40) {
                                    ++waitCount;
                                    setTimeout(waitForChat, 50);
                                }
                            }

                            setTimeout(waitForChat, 100);
                        }
                    }
                },
                {
                    event: 'wheel',
                    target: () => document,
                    listener: ChatHelpers.cancelRestore,
                    options: {capture: true}
                },
                {
                    event: 'touchstart',
                    target: () => document,
                    listener: ChatHelpers.cancelRestore,
                    options: {capture: true}
                },
                {
                    event: 'keydown',
                    target: () => document,
                    /** @param {KeyboardEvent} e */
                    listener: (e) => {
                        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
                            ChatHelpers.cancelRestore();
                        }
                    },
                    options: {capture: true}
                }],
            fix_click_selection_bug: [{
                event: 'pointerdown',
                target: () => window,
                listener: () => window.getSelection().removeAllRanges(),
                options: {capture: true}
            }],
            replace_user_urls_with_media: [{
                event: 'click',
                target: () => window,
                /** @param {PointerEvent} e */
                listener: (e) => {
                    const link = e.target.closest('[usy-profile-url-media-adjusted]');
                    if (!link) return;

                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();

                    const targetUrl = link.href;
                    const extraState = window.history.state?.state || {};
                    if (NEW_UI && targetUrl.includes('?')) {
                        const baseUrl = targetUrl.split('?')[0];
                        ChatHelpers.spaNavigate(baseUrl, extraState);
                        setTimeout(() => {
                            if (window.location.href.split('?')[0] !== baseUrl) return;
                            window.history.replaceState(window.history.state, '', targetUrl);
                            window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
                        }, 100);
                    } else {
                        ChatHelpers.spaNavigate(targetUrl, extraState);
                    }
                },
                options: {capture: true}
            }],
            default_media_tab_mode: [{
                event: 'click',
                target: () => window,
                /** @param {PointerEvent} e */
                listener: (e) => {
                    const mode = GlobalSettings.listeners.default_media_tab_mode;
                    if (!mode) return;
                    if (NEW_UI) {
                        getXwebUI()?.handleMediaTabClick?.(e, mode);
                        return;
                    }
                    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;

                    const tab = e.target?.closest?.('[role="tablist"] a[role="tab"][href*="/media"]');
                    if (!tab || tab.getAttribute('aria-selected') === 'true') return;

                    const origHref = tab.dataset.usyOrigMediaHref || tab.getAttribute('href')?.split('?')[0];
                    if (!origHref || !origHref.endsWith('/media') || Helpers.countChar(origHref, '/') !== 2) return;
                    const userBase = origHref.slice(0, -'/media'.length);
                    if (!userBase || Helpers.builtInPaths.has(userBase)) return;

                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();

                    const targetUrl = `${window.location.origin}${userBase}/${mode}`;
                    const extraState = window.history.state?.state || {};
                    ChatHelpers.spaNavigate(targetUrl, extraState);
                },
                options: {capture: true}
            }],
            scroll_to_top_button: (() => {
                let previousScrollY = window.scrollY;
                let ticking = false;
                let disabled = false;

                const remove = (e) => e.currentTarget.remove();
                const removeElements = () => {
                    for (const elem of document.querySelectorAll('.usyScrollToTopButton')) {
                        elem.classList.add('exit');
                        setTimeout(() => elem?.remove(), 100);
                        elem.addEventListener('animationend', remove);
                    }
                };

                return [{
                    event: 'scroll',
                    target: () => window,
                    listener: (() => {
                        const wrapper = () => {
                            if (!disabled) Helpers.showScrollToTop();
                            ticking = false;
                            disabled = false;
                        };
                        let mainTick = false;

                        const main = () => {
                            const currentScrollY = window.scrollY;
                            if (currentScrollY !== 0) {
                                if (currentScrollY <= previousScrollY) {
                                    if (!document.querySelector('.usyScrollToTopButton')) {
                                        if (!ticking) {
                                            setTimeout(wrapper, 250);
                                            ticking = true;
                                            disabled = false;
                                        } else {
                                            disabled = false;
                                        }
                                    }
                                } else {
                                    if (ticking) disabled = true;
                                    removeElements();
                                }
                            }
                            previousScrollY = currentScrollY;
                            mainTick = false;
                        };

                        return () => {
                            if (!mainTick) {
                                setTimeout(main, 250);
                                mainTick = true;
                            }
                        }
                    })()
                },
                    {
                        event: 'popstate',
                        target: () => window,
                        listener: () => {
                            disabled = true;
                            removeElements();
                        },
                        options: {capture: true}
                    }];
            })(),
        },

        start: () => {
            const settings = GlobalSettings.listeners;
            for (const setting in Listeners.listeners) {
                for (const {event, target, listener, options=null} of Listeners.listeners[setting]) {
                    const t = target?.();
                    if (t) {
                        t.removeEventListener(event, listener, options);
                        if (settings[setting]) {
                            logInfo('Adding listener to event on target with options:', listener, event, t, options);
                            t.addEventListener(event, listener, options);
                        }
                    }
                }
            }
        }
    };

    const KeyTracker = (() => {
        const pressedKeys = new Set();
        let active = false;

        const onKeyDown = (e) => {
            const key = DownloadModifiers.normalizeKey(e);
            if (key) pressedKeys.add(key);
        };
        const onKeyUp = (e) => {
            const key = DownloadModifiers.normalizeKey(e);
            if (key) pressedKeys.delete(key);
        };
        const clear = () => pressedKeys.clear();
        const onVisibilityChange = () => {
            if (document.hidden) pressedKeys.clear();
        };

        const needsTracking = () => {
            if (isAndroid) return false;
            const rules = GlobalSettings.download_preferences?.download_modifiers;
            if (!Array.isArray(rules) || rules.length === 0) return false;
            return rules.some((r) => Array.isArray(r?.keys) && r.keys.some((k) => !DownloadModifiers.MODIFIER_ORDER.includes(k)));
        };

        const sync = () => {
            const shouldTrack = needsTracking();
            if (shouldTrack && !active) {
                window.addEventListener('keydown', onKeyDown, { capture: true, passive: true });
                window.addEventListener('keyup', onKeyUp, { capture: true, passive: true });
                window.addEventListener('blur', clear, { passive: true });
                window.addEventListener('contextmenu', clear, { capture: true, passive: true });
                document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
                active = true;
            } else if (!shouldTrack && active) {
                window.removeEventListener('keydown', onKeyDown, { capture: true });
                window.removeEventListener('keyup', onKeyUp, { capture: true });
                window.removeEventListener('blur', clear);
                window.removeEventListener('contextmenu', clear, { capture: true });
                document.removeEventListener('visibilitychange', onVisibilityChange);
                pressedKeys.clear();
                active = false;
            }
        };

        /**
         * @param {MouseEvent} ev
         * @returns {string[]}
         */
        const getActiveKeys = (ev) => {
            const keys = new Set();
            for (const k of pressedKeys) {
                if (!DownloadModifiers.MODIFIER_ORDER.includes(k)) keys.add(k);
            }
            if (ev?.ctrlKey) keys.add('Ctrl');
            if (ev?.altKey) keys.add('Alt');
            if (ev?.shiftKey) keys.add('Shift');
            if (ev?.metaKey) keys.add('Meta');
            return DownloadModifiers.normalizeCombo(keys);
        };

        return { sync, getActiveKeys };
    })();

    const syncMainWorldSettings = () => {
        const payload = JSON.stringify({
            remove_tracking_links: Boolean(GlobalSettings.listeners?.remove_tracking_links),
            dont_open_keyboard_on_dm_return: Boolean(GlobalSettings.listeners?.dont_open_keyboard_on_dm_return)
        });
        try { localStorage.setItem('ti_main_settings', payload); } catch {}
        window.dispatchEvent(new CustomEvent('ti-settings-sync', {
            detail: payload,
            bubbles: false,
            cancelable: false,
            composed: false
        }));
    };

    const start = () => {
        Observer.start();
        Listeners.start();
        KeyTracker.sync();
        syncMainWorldSettings();
    }

    Promise.all([
        GlobalDefaults.onReady.promise, GlobalSettings.onReady.promise, GlobalTmpSettings.onReady.promise,
        loadAndroid(), GlobalTabId.onReady.promise, GlobalLogging.onReady.promise]).then(start);

    GlobalSettings.onUpdate.addListener((changes) => {
        // only need to reload for vx setting change
        if (Object.hasOwn(changes, 'setting') || Object.hasOwn(changes, 'listeners')) Observer.start();
        // update on image pref or download pref change
        else if (Object.hasOwn(changes, 'image_preferences') || Object.hasOwn(changes, 'download_preferences')) Image.resetAll();

        if (Object.hasOwn(changes, 'listeners')) {
            Listeners.start();
            syncMainWorldSettings();
        }
        if (Object.hasOwn(changes, 'download_preferences')) KeyTracker.sync();
    });

    extension.runtime.onMessage.addListener((message) => {
        logInfo('Received message from background page:', message);
        switch (message.type) {
            case 'history_change_add': {
                for (const button of Image.getButtons(message.id)) Button.mark(button);

                const id = message.id.split('-')[0];
                const multi_media_buttons = /** @type {NodeListOf<HTMLElement>} */ document.querySelectorAll(`[ti-id-vague="${id}"]`);
                if (multi_media_buttons.length > 0) {
                    MediaCache.get(id).then((media) => {
                        void Tweet.downloadUpdateMarked(media, multi_media_buttons);
                    });
                }
                break;
            }
            case 'history_change_remove': {
                for (const button of Image.getButtons(message.id)) Button.unmark(button);
                for (const button of document.querySelectorAll(`[ti-id-vague="${message.id.split('-')[0]}"]`)) Button.unmark(button);
                break;
            }
            case 'history_change': {
                // inherently calls observer
                Image.resetAll();
                break;
            }
            case 'image_saved': {
                Notification.create(`Saving Image${isAndroid ? '\n(This may take a second on android)' : ''}`, 'save_media');
                break;
            }
            case 'download': {
                void Helpers.download(message.url, message.filename, message.media, message.modifiers);
                break;
            }
            case 'error': {
                Notification.persistentError(message.message, message.media, message.modifiers);
                break;
            }
        }
    });
})();