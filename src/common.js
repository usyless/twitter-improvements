(() => {
    globalThis.chromeMode = false;
    // set browser to chrome if not in firefox
    /** @type {typeof browser} */
    globalThis.extension = (Number((browser || chrome).runtime.getManifest().manifest_version) === 2) ? browser : (() => {
        globalThis.chromeMode = true;
        return chrome;
    })();

    const XWEB = 'body:not(:has(#react-root))';

    globalThis.CommonSelectors = {
        views: [
            `${XWEB} [data-engagement-action="generic"]:has(> [aria-label="View count"])`, // new ui
            `${XWEB} [data-engagement-action="generic"]:has(> button:only-child > span:only-child > svg > use[href="#icon-bar-chart"])`, // new ui
            `${XWEB} [role="group"] > div:has(> a[href$="/analytics"])`, // new ui
            `${XWEB} div:has(> a.x-engagement-button[href$="/analytics"])`, // new ui
            '#react-root div:has(> a[href$="/analytics"])',
            '#react-root div:has(> button[aria-label="View post analytics"])'
        ],
        share: [
            `${XWEB} [data-engagement-action="share"]`, // new ui
            '#react-root div:has(> div > button[aria-label="Share post"]:not([usy]))',
            '#react-root div:has(> div > button > div > div > svg > g > path[d^="M17 4c-1.1 0-2 .9-2 2 0 .33.08.65.22.92C15.56 7.56"])',
            '#react-root div:has(> div > button > div > div > svg > g > path[d^="M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41l-3.3 3.3-1.41-1.42L12"])',
        ],
        replies: [
            `${XWEB} [data-engagement-action="reply"]`, // new ui
            '#react-root div:has(> button[data-testid="reply"])'
        ],
        retweets: [
            `${XWEB} [data-engagement-action="retweet"]`, // new ui
            `${XWEB} [data-engagement-action="unretweet"]`, // new ui
            '#react-root div:has(> button[data-testid="retweet"])',
            '#react-root div:has(> button[data-testid="unretweet"])'
        ],
        likes: [
            `${XWEB} [data-engagement-action="like"]`, // new ui
            `${XWEB} [data-engagement-action="unlike"]`, // new ui
            '#react-root div:has(> button[data-testid="like"])',
            '#react-root div:has(> button[data-testid="unlike"])'
        ],
        bookmark: [
            `${XWEB} [data-engagement-action="bookmark"]`, // new ui
            `${XWEB} [data-engagement-action="bookmark"] > button`, // new ui (span.contents makes button the flex item)
            `${XWEB} [data-engagement-action="removeBookmark"]`, // new ui
            `${XWEB} [data-engagement-action="removeBookmark"] > button`, // new ui
            '#react-root div:has(> button[data-testid="bookmark"])',
            '#react-root div:has(> button[data-testid="removeBookmark"])'
        ],

        copy: ['#react-root div[usy-copy]', `${XWEB} [usy-copy]`],
        download: ['#react-root div[usy-download]', `${XWEB} [usy-download]`]
    };

    globalThis.Selectors = {
        video_settings_button: 'div:has(> div > [aria-label="Video Settings"]:not([usy])), div:has(> div > button:not([usy]) > div > svg > g > path[d^="M10.54 1.75h2.92l1.57 2.36c.11.17.32.25.53.21l2.53-.59"])',
    };

    globalThis.GlobalBackground = {
        /** @param {saveId} id */
        download_history_has: (id) => extension.runtime.sendMessage({type: 'download_history_has', id}),
        /** @param {saveId[]} ids */
        download_history_has_all: (ids) => extension.runtime.sendMessage({type: 'download_history_has_all', ids}),
        /** @param {saveId} id */
        download_history_remove: (id) => extension.runtime.sendMessage({type: 'download_history_remove', id}),
        /** @param {saveId} id */
        download_history_add: (id) => extension.runtime.sendMessage({type: 'download_history_add', id}),

        /**
         * Needs GlobalTabId to be ready to be used
         * @param {MediaItem[]} media
         * @param {EventModifiers} modifiers
         */
        save_media: (media, modifiers) => extension.runtime.sendMessage({ type: 'save_media', media, modifiers, tabId: GlobalTabId.value }),

        /** @returns {Promise<Settings>} */
        get_settings: () => extension.runtime.sendMessage({type: 'get_settings'}),
        /** @returns {Promise<Settings>} */
        get_default_settings: () => extension.runtime.sendMessage({type: 'get_default_settings'}),
        /** @returns {Promise<boolean>} */
        get_android: () => extension.runtime.sendMessage({type: 'get_android'}),

        /** @param {string} url */
        open_tab: (url) => extension.runtime.sendMessage({type: 'open_tab', url}),

        /** @returns {Promise<Number>} */
        get_tab_id: () => extension.runtime.sendMessage({type: 'get_tab_id'}),

        // for the settings page
        /** @returns {Promise<void>} */
        clear_download_history: () => extension.runtime.sendMessage({type: 'download_history_clear'}),
        /** @returns {Promise<Array<saveId>>} */
        download_history_get_all: () => extension.runtime.sendMessage({type: 'download_history_get_all'}),
        /** @returns {Promise<{data: string | Uint8Array, gzipped: boolean}>} */
        download_history_export_binary: () => extension.runtime.sendMessage({type: 'download_history_export_binary'}),
        /** @returns {Promise<string>} */
        download_history_export_text: () => extension.runtime.sendMessage({type: 'download_history_export_text'}),
        /** @returns {Promise<Number>} */
        download_history_count: () => extension.runtime.sendMessage({type: 'download_history_count'}),
        /** @returns {Promise<boolean>} */
        validate_setting: (category, setting, value) => extension.runtime.sendMessage({type: 'validate_setting', category, setting, value})
    };

    const HISTORY_MAGIC = [0x54, 0x57, 0x49, 0x4D, 0x50, 0x00]; // "TWIMP\0"
    globalThis.HISTORY_FORMAT = {
        MAGIC: HISTORY_MAGIC,
        VERSION: 2,
        HEADER_SIZE: 8,
        V2_RECORD_SIZE: 12,
        V1_RECORD_SIZE: 9,
        MAX_MEDIA_INDEX: 20,
        GZIP_MAGIC_0: 0x1F,
        GZIP_MAGIC_1: 0x8B,
    };

    /**
     * @param {Uint8Array} bytes
     * @returns {string | Uint8Array}
     */
    globalThis.encodeBytesForIPC = (bytes) => {
        if (!chromeMode) {
            return (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) ? bytes : bytes.slice();
        }
        let binary = '';
        const chunkSize = 0x4000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        return btoa(binary);
    };

    /**
     * @param {string | Uint8Array | ArrayBuffer} payload
     * @returns {Uint8Array}
     */
    globalThis.decodeBytesFromIPC = (payload) => {
        if (typeof payload === 'string') {
            const binary = atob(payload);
            const len = binary.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; ++i) bytes[i] = binary.charCodeAt(i);
            return bytes;
        }
        if (ArrayBuffer.isView(payload)) {
            return new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
        }
        return new Uint8Array(payload);
    };

    /**
     * @param {Uint8Array} bytes
     * @returns {boolean}
     */
    globalThis.hasHistoryMagic = (bytes) => {
        if (bytes.length < HISTORY_FORMAT.HEADER_SIZE) return false;
        for (let i = 0; i < HISTORY_MAGIC.length; ++i) {
            if (bytes[i] !== HISTORY_MAGIC[i]) return false;
        }
        return true;
    };

    /** @typedef {{
     *      _resolve: () => void,
     *      ready: boolean,
     *      setReady: () => void,
     *      promise: Promise<void>
     * }} ReadyObject */

    /**
     * @returns {ReadyObject}
     */
    const getReadyObject = () => {
        const obj = {
            _resolve: undefined,
            ready: false,
            setReady: () => {
                obj.ready = true;
                obj._resolve();
            },
            promise: undefined
        };
        obj.promise = new Promise(resolve => {
            obj._resolve = resolve;
        });
        return obj;
    };

    /** @typedef {{
     *      fireListeners: (any) => void,
     *      removeListener: (f: (any) => *) => void,
     *      addListener: (f: (any) => *) => void
     * }} BasicEventListener */

    /**
     * @returns {BasicEventListener}
     */
    const getListenersObject = () => {
        const listeners = [];
        return {
            addListener: (f) => listeners.push(f),
            removeListener: (f) => {
                const idx = listeners.indexOf(f);
                if (idx >= 0) listeners.splice(idx, 1);
            },
            fireListeners: (e) => {
                for (const listener of listeners) {
                    try {
                        listener(e);
                    } catch {}
                }
            }
        }
    };

    /** @type {LoadedSettings} */
    globalThis.GlobalDefaults = {
        load: async () => {
            const r = await GlobalBackground.get_default_settings();
            for (const def in r) GlobalDefaults[def] = r[def];
        },
        onReady: getReadyObject(),
    };
    /** @type {LoadedSettings} */
    globalThis.GlobalSettings = {
        loadFrom: (r) => {
            for (const setting in r) GlobalSettings[setting] = r[setting];
        },
        load: async () => {
            GlobalSettings.loadFrom(await GlobalBackground.get_settings());
        },
        onUpdate: getListenersObject(),
        onReady: getReadyObject(),
    };

    // This is only really temporary
    globalThis.GlobalTmpSettings = {
        load: async () => {
            globalThis.GlobalTmpSettings.tmp = (await extension.storage.local.get(['tmp']))?.tmp || {};
        },
        onReady: getReadyObject(),
    };

    globalThis.GlobalTabId = {
        load: async () => {
            GlobalTabId.value = await GlobalBackground.get_tab_id();
        },
        onReady: getReadyObject(),
    }

    globalThis.emptyFunction = () => {};

    // updated in the native onMessageListener
    globalThis.GlobalLogging = {
        logInfo: (...a) => console.log(...a),
        logError: (...a) => console.error(...a),

        setup: () => {
            if (GlobalSettings.logging.info) globalThis.logInfo = GlobalLogging.logInfo;
            else globalThis.logInfo = emptyFunction;
            if (GlobalSettings.logging.error) globalThis.logError = GlobalLogging.logError;
            else globalThis.logError = emptyFunction;
        },

        onReady: getReadyObject(),
    };

    // enabled by default, must be explicitly turned off when settings load
    globalThis.logInfo = GlobalLogging.logInfo;
    globalThis.logError = GlobalLogging.logError;

    GlobalDefaults.load().then(GlobalDefaults.onReady.setReady).catch(() => {
        console.log('Unable to load global defaults, if this is from the background page you can ignore it')
    });

    GlobalSettings.load().then(GlobalSettings.onReady.setReady).then(() => {
        GlobalLogging.setup();
        GlobalLogging.onReady.setReady();
    }).catch(() => {
        console.log('Unable to load global settings, if this is from the background page you can ignore it')
    });

    GlobalTmpSettings.load().then(GlobalTmpSettings.onReady.setReady);

    GlobalTabId.load().then(GlobalTabId.onReady.setReady).catch(() => {
        console.log('Unable to load global tab id, if this is from the background page you can ignore it')
    });

    const onMessageListener = (message) => {
        if (message.type === 'settings_update') {
            GlobalSettings.loadFrom(message.settings);

            if (Object.hasOwn(message.changes, 'logging')) GlobalLogging.setup();

            GlobalSettings.onUpdate.fireListeners(message.changes);
        }
    };

    // this should do nothing in the bg page i believe
    extension.runtime.onMessage.addListener(onMessageListener);
    globalThis.enableIsBackgroundPage = () => {
        extension.runtime.onMessage.removeListener(onMessageListener);
    }
})();