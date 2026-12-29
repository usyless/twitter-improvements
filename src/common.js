(() => {
    globalThis.chromeMode = false;
    // set browser to chrome if not in firefox
    /** @type {typeof browser} */
    globalThis.extension = (Number((globalThis.browser || chrome).runtime.getManifest().manifest_version) === 2) ? globalThis.browser : (() => {
        globalThis.chromeMode = true;
        return chrome;
    })();

    const XWEB = 'body:not(:has(#react-root))';

    globalThis.CommonSelectors = {
        views: [
            `${XWEB} [data-engagement-action="generic"]:has(> [aria-label="View count"])`, // new ui
            `${XWEB} [data-engagement-action="generic"]:has(> button:only-child > span:only-child > svg > use[href="#icon-bar-chart"])`, // new ui
            `${XWEB} [role="group"] > div:has(> a[href$="/analytics"])`, // new ui
            `${XWEB} [role="group"] > div:not(:has([data-engagement-action])):has(a.x-engagement-button[href$="/analytics"])`, // new ui (expanded media preview)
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
        grok: [
            `${XWEB} :is([role="group"], div:has(> [data-engagement-action="reply"], > [data-engagement-action="like"], > [data-engagement-action="unlike"])) button:has([data-icon="icon-logo-grok"])`, // new ui
            '#react-root [role="group"] > div:has(> div > button[aria-label="Grok actions"])'
        ],
        bookmark: [
            `${XWEB} [data-engagement-action="bookmark"]`, // new ui
            `${XWEB} [data-engagement-action="bookmark"] > button`, // new ui (span.contents makes button the flex item)
            `${XWEB} [data-engagement-action="removeBookmark"]`, // new ui
            `${XWEB} [data-engagement-action="removeBookmark"] > button`, // new ui
            `${XWEB} [usy-bookmark]`, // new ui (copied bookmark button on enlarged photo page)
            '#react-root div:has(> button[data-testid="bookmark"])',
            '#react-root div:has(> button[data-testid="removeBookmark"])'
        ],

        copy: ['#react-root div[usy-copy]', `${XWEB} [usy-copy]`],
        download: ['#react-root div[usy-download]', `${XWEB} [usy-download]`]
    };

    globalThis.Selectors = {
        video_settings_button: 'div:has(> div > [aria-label="Video Settings"]:not([usy])), div:has(> div > button:not([usy]) > div > svg > g > path[d^="M10.54 1.75h2.92l1.57 2.36c.11.17.32.25.53.21l2.53-.59"])',
    };

    globalThis.IconPaths = {
        vx: "M 18.36 5.64 c -1.95 -1.96 -5.11 -1.96 -7.07 0 l -1.41 1.41 l -1.42 -1.41 l 1.42 -1.42 c 2.73 -2.73 7.16 -2.73 9.9 0 c 2.73 2.74 2.73 7.17 0 9.9 l -1.42 1.42 l -1.41 -1.42 l 1.41 -1.41 c 1.96 -1.96 1.96 -5.12 0 -7.07 z m -2.12 3.53 z m -12.02 0.71 l 1.42 -1.42 l 1.41 1.42 l -1.41 1.41 c -1.96 1.96 -1.96 5.12 0 7.07 c 1.95 1.96 5.11 1.96 7.07 0 l 1.41 -1.41 l 1.42 1.41 l -1.42 1.42 c -2.73 2.73 -7.16 2.73 -9.9 0 c -2.73 -2.74 -2.73 -7.17 0 -9.9 z m 1 5 l 1.2728 -1.2728 l 2.9698 1.2728 l -1.4142 -2.8284 l 1.2728 -1.2728 l 2.2627 6.2225 l -6.364 -2.1213 m 4.9497 -4.9497 l 3.182 1.0607 l 1.0607 3.182 l 1.2728 -1.2728 l -0.7071 -2.1213 l 2.1213 0.7071 l 1.2728 -1.2728 l -3.182 -1.0607 l -1.0607 -3.182 l -1.2728 1.2728 l 0.7071 2.1213 l -2.1213 -0.7071 l -1.2728 1.2728",
        download: "M 12 17.41 l -5.7 -5.7 l 1.41 -1.42 L 11 13.59 V 4 h 2 V 13.59 l 3.3 -3.3 l 1.41 1.42 L 12 17.41 zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z",
        thumbnail: "M2 2C0 2 0 2 0 4v6c0 2 0 2 2 2H12c2 0 2 0 2-2V4c0-2 0-2-2-2H2ZM2 3H12c1 0 1 0 1 1v6c0 1 0 1-1 1H2c-1 0-1 0-1-1V4C1 3 1 3 2 3Zm0 7L4.264 5.01c.432-.978.812-.939 1.43-.038L9 10Zm8-6a1 1 0 000 4 1 1 0 000-4Z",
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

    { // Shared download modifier key utilities
        const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'];
        const MODIFIER_MAP = {
            ControlLeft: 'Ctrl', ControlRight: 'Ctrl', Control: 'Ctrl', Ctrl: 'Ctrl',
            AltLeft: 'Alt', AltRight: 'Alt', Alt: 'Alt',
            ShiftLeft: 'Shift', ShiftRight: 'Shift', Shift: 'Shift',
            MetaLeft: 'Meta', MetaRight: 'Meta', Meta: 'Meta', OSLeft: 'Meta', OSRight: 'Meta',
        };
        const KEY_LABELS = {
            Space: 'Space',
            Backquote: '`',
            Minus: '-',
            Equal: '=',
            BracketLeft: '[',
            BracketRight: ']',
            Backslash: '\\',
            Semicolon: ';',
            Quote: "'",
            Comma: ',',
            Period: '.',
            Slash: '/',
            ArrowUp: '↑',
            ArrowDown: '↓',
            ArrowLeft: '←',
            ArrowRight: '→',
            Escape: 'Esc',
            Backspace: 'Backspace',
            Delete: 'Del',
            Insert: 'Ins',
            PageUp: 'PgUp',
            PageDown: 'PgDn',
            CapsLock: 'CapsLock',
            NumpadAdd: 'Num +',
            NumpadSubtract: 'Num -',
            NumpadMultiply: 'Num *',
            NumpadDivide: 'Num /',
            NumpadDecimal: 'Num .',
            NumpadEnter: 'Num Enter',
        };
        const TWITTER_SINGLE_HOTKEYS = {
            KeyJ: 'next post',
            KeyK: 'previous post',
            KeyG: 'navigation prefix',
            KeyN: 'new post',
            KeyL: 'like post',
            KeyR: 'reply to post',
            KeyT: 'repost',
            KeyM: 'direct message / mute video',
            KeyB: 'bookmark',
            KeyU: 'mute account',
            KeyX: 'block account',
            KeyO: 'expand photo',
            KeyI: 'open details',
            KeyS: 'share post',
            Slash: 'search (/)',
            Period: 'load new posts (.)',
            Space: 'scroll / pause video',
            Enter: 'open post',
            Escape: 'close dialog',
            ArrowLeft: 'previous media / seek',
            ArrowRight: 'next media / seek',
        };

        /**
         * @param {KeyboardEvent | string} keyOrEvent
         * @returns {string}
         */
        const normalizeKey = (keyOrEvent) => {
            if (!keyOrEvent) return '';
            const raw = (typeof keyOrEvent === 'string')
                ? keyOrEvent
                : (keyOrEvent.code || keyOrEvent.key || '');
            if (!raw || raw === 'Unidentified') return '';
            return MODIFIER_MAP[raw] ?? raw;
        };

        /**
         * @param {Iterable<string>} keys
         * @returns {string[]}
         */
        const normalizeCombo = (keys) => {
            if (!keys) return [];
            const seen = new Set();
            for (const k of keys) {
                const norm = normalizeKey(k);
                if (norm) seen.add(norm);
            }
            const mods = [];
            const rest = [];
            for (const m of MODIFIER_ORDER) {
                if (seen.has(m)) {
                    mods.push(m);
                    seen.delete(m);
                }
            }
            for (const k of seen) rest.push(k);
            rest.sort();
            return mods.concat(rest);
        };

        /**
         * @param {string} key
         * @returns {string}
         */
        const formatKey = (key) => {
            if (!key) return '';
            if (MODIFIER_ORDER.includes(key)) return key;
            if (Object.hasOwn(KEY_LABELS, key)) return KEY_LABELS[key];
            if (key.startsWith('Key') && key.length === 4) return key.slice(3);
            if (key.startsWith('Digit') && key.length === 6) return key.slice(5);
            if (key.startsWith('Numpad') && key.length === 7) return `Num ${key.slice(6)}`;
            return key;
        };

        /**
         * @param {string[]} keys
         * @returns {string}
         */
        const formatCombo = (keys) => normalizeCombo(keys).map(formatKey).join(' + ');

        /**
         * Returns a short description if the combo conflicts with a built-in X/Twitter hotkey, or null.
         * @param {string[]} keys
         * @returns {string | null}
         */
        const getTwitterHotkeyConflict = (keys) => {
            const norm = normalizeCombo(keys);
            if (norm.length === 1 && Object.hasOwn(TWITTER_SINGLE_HOTKEYS, norm[0])) {
                return `${formatKey(norm[0])} (${TWITTER_SINGLE_HOTKEYS[norm[0]]})`;
            }
            if (norm.length === 2 && norm[0] === 'Shift' && norm[1] === 'Slash') {
                return 'Shift + / (keyboard shortcuts modal)';
            }
            if (norm.length === 2 && norm[0] === 'Ctrl' && norm[1] === 'Enter') {
                return 'Ctrl + Enter (submit post)';
            }
            return null;
        };

        /**
         * Matches currently held keys against configured modifier rules.
         * Prefers the most specific matching rule (most keys), tie-breaking by list order.
         * @param {Iterable<string> | null | undefined} activeKeys
         * @param {DownloadModifierRule[] | null | undefined} rules
         * @returns {DownloadModifierRule | null}
         */
        const match = (activeKeys, rules) => {
            if (!activeKeys || !Array.isArray(rules) || rules.length === 0) return null;
            const held = new Set();
            for (const k of activeKeys) {
                const norm = normalizeKey(k);
                if (norm) held.add(norm);
            }
            if (held.size === 0) return null;

            let best = null;
            let bestLen = 0;
            for (const rule of rules) {
                if (!rule || !Array.isArray(rule.keys) || rule.keys.length === 0) continue;
                const combo = normalizeCombo(rule.keys);
                if (combo.length <= bestLen) continue;
                if (combo.every((k) => held.has(k))) {
                    best = rule;
                    bestLen = combo.length;
                }
            }
            return best;
        };

        globalThis.DownloadModifiers = {
            MODIFIER_ORDER,
            normalizeKey,
            normalizeCombo,
            formatKey,
            formatCombo,
            getTwitterHotkeyConflict,
            match,
        };
    }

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