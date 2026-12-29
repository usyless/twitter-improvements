'use strict';

if (typeof globalThis.chromeMode === 'undefined') { // is chrome, common not loaded yet
    importScripts(chrome.runtime.getURL('/common.js'));
}

globalThis.enableIsBackgroundPage();

const base91ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!#$%&()*+,-./:;<=>?@[]^_`{|}~";
// const base91BASE = BigInt(base91ALPHABET.length); -> THIS IS 91n
const base91LOOKUP = new Uint8Array(256);
for (let i = 0; i < base91ALPHABET.length; i++) {
    base91LOOKUP[base91ALPHABET.charCodeAt(i)] = i;
}

const base91CHAR_CODES = new Uint8Array(
    base91ALPHABET.split('').map(char => char.charCodeAt(0))
);

const base91BYTE_BUFFER = new Uint8Array(10);
const asciiDecoder = new TextDecoder('ascii', {fatal: false});
/**
 * @param {string} value
 * @returns {string}
 */
const base91Encode = (value) => {
    let b = BigInt(value);
    if (b === 0n) return "0";

    let index = 10;
    while (b > 0n) {
        base91BYTE_BUFFER[--index] = base91CHAR_CODES[Number(b % 91n)];
        b /= 91n;
    }

    return asciiDecoder.decode(base91BYTE_BUFFER.subarray(index, 10));
}

const BASE91_POW8 = 4702525276151521n; // 91n ** 8n

/**
 * @param {string} str
 * @returns {bigint}
 */
const base91DecodeBigInt = (str) => {
    const size = str.length;
    if (size <= 8) {
        let acc = 0;
        for (let i = 0; i < size; ++i) acc = acc * 91 + base91LOOKUP[str.charCodeAt(i)];
        return BigInt(acc);
    }
    if (size <= 16) {
        const split = size - 8;
        let hi = 0;
        for (let i = 0; i < split; ++i) hi = hi * 91 + base91LOOKUP[str.charCodeAt(i)];
        let lo = 0;
        for (let i = split; i < size; ++i) lo = lo * 91 + base91LOOKUP[str.charCodeAt(i)];
        return BigInt(hi) * BASE91_POW8 + BigInt(lo);
    }
    let acc = 0n;
    for (let i = 0; i < size; ++i) acc = acc * 91n + BigInt(base91LOOKUP[str.charCodeAt(i)]);
    return acc;
}

/**
 * @param {string} str
 * @returns {string}
 */
const base91Decode = (str) => base91DecodeBigInt(str).toString(10);

const isAndroid = /Android/.test(navigator.userAgent);
const isEdgeAndroid = /EdgA\//.test(navigator.userAgent);

const CONSTRAINTS = {
    BOOLEAN: a => typeof a === 'boolean',
    NUMBERLIKE: a => typeof a === 'string' && Number.isFinite(+a),
    STRING: a => typeof a === 'string',
    VALUES: (...v) => a => v.includes(a),
    ALL_OF: (...v) => a => v.every(f => f(a)),
    ANY_OF: (...v) => a => v.some(f => f(a)),
    GT: v => a => +a > v,
    GTE: v => a => +a >= v,
    LT: v => a => +a < v,
    LTE: v => a => +a <= v,
    MOBILE: () => isAndroid,
    DESKTOP: () => !isAndroid,
    MUST_INCLUDE: (...v) => a => v.every(i => a.includes(i)),
    MUST_ONLY_INCLUDE: (...v) => a => v.reduce((s, i) => s.replace(i, ''), a).length === 0,
}

const defaultSettings = {
    setting: {
        vx_button: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        media_download_button: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        inline_download_button: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        bookmark_on_photo_page: {
            default: false,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.DESKTOP)
        },
        hide_bottom_bar_completely: {
            default: false,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.MOBILE)
        },
        replace_tweet_urls: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        prevent_video_autoscroll: {
            default: false,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.MOBILE)
        },
        button_haptics: {
            default: true,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.MOBILE)
        },
        performance_mode: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        settings_background_effect: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        }
    },

    listeners: {
        vx_copy_shortcut: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        remove_tracking_links: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        dont_open_new_tab_from_chat: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        dont_open_keyboard_on_dm_return: {
            default: false,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.MOBILE)
        },
        fix_click_selection_bug: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        replace_user_urls_with_media: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        replace_user_urls_with_media_type: {
            default: 'media?filter=photo',
            validate: CONSTRAINTS.VALUES('media', 'media?filter=photo', 'media?filter=live')
        },
        default_media_tab_mode: {
            default: '',
            validate: CONSTRAINTS.VALUES('', 'media', 'media?filter=photo', 'media?filter=live')
        },
        scroll_to_top_button: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        }
    },

    contextmenu: {
        save_image: {
            default: true,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.DESKTOP)
        }
    },

    vx_preferences: {
        url_prefix: {
            default: 'fixvx.com',
            validate: CONSTRAINTS.VALUES('fixvx.com', 'fixupx.com', 'x.com')
        },
        custom_url: {
            default: '',
            validate: CONSTRAINTS.STRING
        },
        vx_append_translation: {
            default: '',
            validate: CONSTRAINTS.VALUES('sq', 'am', 'ar', 'hy', 'az', 'bn', 'be', 'bi', 'bs', 'bg', 'my', 'ca', 'zh', 'hr', 'cs', 'da', 'dv', 'nl', 'en', 
                'et', 'fi', 'fr', 'ka', 'de', 'el', 'he', 'hi', 'hu', 'is', 'id', 'it', 'ja', 'kk', 'km', 'rw', 'ko', 'ky', 'lo', 'lv', 'lb', 'mk', 'mg', 
                'ms', 'mt', 'mn', 'ne', 'no', 'ps', 'fa', 'pl', 'pt', 'ro', 'ru', 'sm', 'sr', 'si', 'sk', 'sl', 'so', 'es', 'sw', 'sv', 'tg', 'th', 'ti', 
                'to', 'tr', 'tk', 'uk', 'ur', 'uz', 'vi')
        },
    },

    image_preferences: {
        image_button_position: {
            default: '0',
            validate: CONSTRAINTS.VALUES('0', '1', '2', '3')
        },
        image_button_scale: {
            default: '1',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.NUMBERLIKE, CONSTRAINTS.GT(0))
        },
        image_button_height_value: {
            default: '1',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.NUMBERLIKE, CONSTRAINTS.GT(0), CONSTRAINTS.LTE(100))
        },
        image_button_height_value_small: {
            default: '1',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.NUMBERLIKE, CONSTRAINTS.GT(0), CONSTRAINTS.LTE(100))
        },
        small_image_size_threshold: {
            default: '350',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.NUMBERLIKE, CONSTRAINTS.GT(0))
        },
        image_button_width_value: {
            default: '1',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.NUMBERLIKE, CONSTRAINTS.GT(0), CONSTRAINTS.LTE(100))
        }
    },

    download_preferences: {
        save_as_prompt: {
            default: 'browser',
            validate: CONSTRAINTS.VALUES('browser', 'off', 'on')
        },
        save_directory: {
            default: '',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.STRING, CONSTRAINTS.DESKTOP)
        },
        download_modifiers: {
            default: [],
            validate: CONSTRAINTS.ALL_OF(
                CONSTRAINTS.DESKTOP,
                (a) => Array.isArray(a) && a.every((m) =>
                    m != null && typeof m === 'object'
                    && Array.isArray(m.keys) && m.keys.every((k) => typeof k === 'string' && k.length > 0)
                    && typeof m.save_directory === 'string'
                    && ['inherit', 'browser', 'off', 'on'].includes(m.save_as_prompt)
                    && typeof m.download_all === 'boolean'
                )
            )
        },
        save_format: {
            default: '[twitter] {username} - {tweetId} - {tweetNum}',
            validate: CONSTRAINTS.STRING
        },
        download_all_near_click: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        download_all_override_saved: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        download_history_enabled: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        download_history_prevent_download: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },

        use_download_progress: {
            default: false,
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.BOOLEAN, CONSTRAINTS.MOBILE)
        },
        download_picker_on_media_page: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        hover_thumbnail_timeout: {
            default: "-1",
            validate: CONSTRAINTS.NUMBERLIKE
        },

        disable_cancelled_download_notification: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        }
    },

    style: {
        hide_grok: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_premium: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_post_reply_sections: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_subscribe_buttons: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_tweet_view_count: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_tweet_share_button: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_replies_button_tweet: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_retweet_button_tweet: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_like_button_tweet: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_bookmark_button_tweet: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_discover_more: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_ads: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_notifications: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_messages: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_chat: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_jobs: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_lists: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_communities: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_connect_people: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_calls: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_money: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_create_your_space: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_articles_sidebar: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_post_button: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_creator_studio: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_follower_requests: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_verified_orgs: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_ads_button: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_todays_news: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_whats_happening: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_who_to_follow: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_relevant_people: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_live_on_x: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        hide_sidebar_footer: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },

        tweet_button_positions: {
            default: '{replies}{retweets}{likes}{views}{grok}{bookmark}{share}{download}{copy}',
            validate: CONSTRAINTS.ALL_OF(CONSTRAINTS.STRING, CONSTRAINTS.MUST_ONLY_INCLUDE(
                '{replies}', '{retweets}', '{likes}', '{views}', '{grok}', '{bookmark}', '{share}', '{download}', '{copy}'
            ))
        },
        more_media_icon_visible: {
            default: true,
            validate: CONSTRAINTS.BOOLEAN
        }
    },

    hidden_extension_notifications: {
        save_media: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        save_media_duplicate: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        history_remove: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        history_add: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        copied_url: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
    },

    extension_icon: {
        custom: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
    },

    logging: {
        info: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        },
        error: {
            default: false,
            validate: CONSTRAINTS.BOOLEAN
        }
    }
}

const defaultSettingToSetting = (set) => {
    const out = {};
    for (const s in set) {
        const val = set[s].default;
        out[s] = (val != null && typeof val === 'object') ? structuredClone(val) : val;
    }
    return out;
}

const isEqualToDefault = (defVal, val) => {
    if (defVal === val) return true;
    if (Array.isArray(defVal) && Array.isArray(val) && defVal.length === 0 && val.length === 0) return true;
    return false;
}

let migrationPromise = null;
let settingsLoadSeq = 0;

const Settings = { // Setting handling
    defaults: defaultSettings,

    getSettings: (() => {
        let settings_promise;
        return () => {
            if (migrationPromise) return migrationPromise;
            if (!settings_promise) settings_promise = Settings.loadSettings({ prune: false });
            return settings_promise;
        }
    })(),

    loadSettings: ({ prune = true } = {}) => new Promise(resolve => {
        const seq = ++settingsLoadSeq;
        extension.storage.local.get().then((storage) => {
            if (seq !== settingsLoadSeq) {
                resolve();
                return;
            }
            let updateStorage = false;
            storage ||= {};
            const keysToDelete = [];

            for (const category in defaultSettings) {
                const defaults = defaultSettings[category];
                const settingsCategory = Settings[category] = defaultSettingToSetting(defaults);

                if (storage[category] == null) {
                    continue;
                } else if (typeof storage[category] !== 'object') {
                    updateStorage = true;
                    keysToDelete.push(category);
                    delete storage[category];
                    continue;
                }

                const storageCategory = storage[category];

                for (const setting in storageCategory) {
                    if (Object.hasOwn(defaults, setting)
                        && defaults[setting].validate(storageCategory[setting])
                        && !isEqualToDefault(defaults[setting].default, storageCategory[setting])) {
                        settingsCategory[setting] = storageCategory[setting];
                    } else {
                        updateStorage = true;
                        delete storageCategory[setting];
                    }
                }
            }

            for (const setting in storage) {
                if ((!Object.hasOwn(defaultSettings, setting) && setting !== 'tmp')
                    || (typeof storage[setting] !== 'object')
                    || ((typeof storage[setting] === 'object') && (Object.keys(storage[setting]).length <= 0))) {
                    updateStorage = true;
                    keysToDelete.push(setting);
                    delete storage[setting];
                }
            }

            if (prune && updateStorage) {
                extension.storage.onChanged.removeListener(onSettingsChangeListener);
                Promise.allSettled([
                    extension.storage.local.remove(keysToDelete),
                    extension.storage.local.set(storage)
                ]).then(() => {
                    if (!migrationPromise && !extension.storage.onChanged.hasListener(onSettingsChangeListener)) {
                        extension.storage.onChanged.addListener(onSettingsChangeListener);
                    }
                    resolve();
                });
            }
            else resolve();
        });
    }),
}

/** @typedef {typeof defaultSettings} Settings */

/** @typedef {Settings & {
 *      load: () => Promise<void>,
 *      [onUpdate]: BasicEventListener,
 *      onReady: ReadyObject,
 *      [loadFrom]: (r: Object) => void
 * }} LoadedSettings */

const DOWNLOAD_DB_VERSION = 2;

const getHistoryDB = (() => {
    const openDB = () => new Promise((resolve, reject) => {
        const request = indexedDB.open('download_history', DOWNLOAD_DB_VERSION);

        request.onsuccess = (e) => resolve(e.target.result);

        request.onerror = (e) => {
            const error = e.target.error;
            console.error("Error opening downloads database: ", error);
            reject(error);
        };

        request.onupgradeneeded = async (event) => {
            const db = event.target.result;
            const transaction = event.target.transaction;

            // remove unnecessary index
            if (event.oldVersion <= 1) {
                if (db.objectStoreNames.contains('download_history')) {
                    // update to new version
                    const keys = [];
                    await new Promise((resolve) => {
                        transaction.objectStore('download_history')
                            .getAllKeys().addEventListener('success', (e) => {
                            for (const saveId of e.target.result) keys.push(saveId);
                            resolve();
                        });
                    });
                    db.deleteObjectStore('download_history');
                    const objectStore = db.createObjectStore('download_history');
                    for (const key of keys) objectStore.put(true, key);
                } else {
                    // just create without the update process
                    db.createObjectStore('download_history');
                }
            }
        };
    });

    let db_promise;
    const on_err = (err) => {
        db_promise = null;
        throw err;
    };
    return () => {
        if (!db_promise) db_promise = openDB().catch(on_err);
        return db_promise;
    };
})();

const onSettingsChangeListener = (changes, namespace) => {
    if (namespace === 'local') {
        const changedKeys = Object.keys(changes);
        if (changedKeys.length === 0 || changedKeys.every((k) => k === 'tmp')) return;
        if (migrationPromise) return;
        Settings.loadSettings().then(() => {
            const settings = {};
            for (const setting in defaultSettings) settings[setting] = Settings[setting];

            send_to_all_tabs({type: 'settings_update', changes, settings});
            if (Object.hasOwn(changes, 'contextmenu')) void setupContextMenus();
            if (Object.hasOwn(changes, 'extension_icon')) setIcon();
        });
    }
}
extension.storage.onChanged.addListener(onSettingsChangeListener);

/**
 * @type {Record<string, (any, (any) => void, browser.runtime.MessageSender) => void>}
 */
const requestMap = {
    save_media: download_media,
    download_history_has: download_history_has,
    download_history_has_all: download_history_has_all,
    download_history_remove: download_history_remove,
    download_history_clear: download_history_clear,
    download_history_add: ({id}, sendResponse) => {
        download_history_add(id).then(() => {
            sendResponse(true);
        });
    },
    download_history_add_all: download_history_add_all,
    download_history_get_all: download_history_get_all,
    download_history_export_binary: download_history_export_binary,
    download_history_export_text: download_history_export_text,
    download_history_count: download_history_count,

    get_settings: (_, sendResponse) => {
        Settings.getSettings().then(() => {
            const data = {};
            for (const setting in defaultSettings) data[setting] = Settings[setting];
            sendResponse(data);
        });
    },
    get_default_settings: (_, sendResponse) => {
        sendResponse(defaultSettings);
    },

    get_android: (_, sendResponse) => {
        sendResponse(isAndroid);
    },

    open_tab: ({url}, sendResponse) => {
        extension.tabs.create({url}).then(() => {
            sendResponse(true);
        });
    },

    validate_setting: ({category, setting, value}, sendResponse) => sendResponse(!!(defaultSettings[category]?.[setting]?.validate(value))),

    get_tab_id: (_, sendResponse, sender) => sendResponse(sender.tab.id),
};

const requestMapPorts = {
    /** @type {function(extension.runtime.Port): void} */ download_history_add_all: (port) => {
        port.onMessage.addListener((request) => {
            download_history_add_all(request, (ok) => {
                if (ok === false) port.postMessage({ error: true });
                port.disconnect();
            }, (message) => {
                port.postMessage(message);
            });
        });
    }
}

extension.runtime.onMessage.addListener((request, sender, sendResponse) => {
    requestMap[request.type]?.(request, sendResponse, sender);
    return true;
});

extension.runtime.onConnect.addListener((port) => {
    requestMapPorts[port.name]?.(port);
});

extension.runtime.onInstalled?.addListener((details) => {
    if (details.reason === 'update' && details.previousVersion != null && details.previousVersion !== '0.0.0.1') {
        extension.storage.onChanged.removeListener(onSettingsChangeListener);
        const p = getHistoryDB()
            .then(() => migrateSettings(details.previousVersion))
            .catch((e) => console.error('Migration failed:', e))
            .then(() => Settings.loadSettings({ prune: true }))
            .finally(() => {
                if (migrationPromise === p) migrationPromise = null;
                if (!extension.storage.onChanged.hasListener(onSettingsChangeListener)) {
                    extension.storage.onChanged.addListener(onSettingsChangeListener);
                }
            });
        migrationPromise = p;
        p.then(() => {
            const settings = {};
            for (const setting in defaultSettings) settings[setting] = Settings[setting];
            send_to_all_tabs({type: 'settings_update', changes: {}, settings});
            void setupContextMenus();
            setIcon();
        });
        return;
    }

    // updates it if needed
    getHistoryDB().then(() => {
        if (details.reason === 'install') void extension.tabs.create({url: extension.runtime.getURL('/settings/settings.html?installed=true')});
        else if (details.reason === 'update' && details.previousVersion === '0.0.0.1') {
            console.warn("Ignoring migrations due to dev version");
        }
    });
});

extension.runtime.onStartup?.addListener(setIcon);

// context menus
const setupContextMenus = (() => {
    if (isAndroid) return async () => {};

    const contextMenusListener = (info) => {
        if (info.menuItemId === "save-image") saveImage(info.linkUrl ?? info.pageUrl, info.srcUrl);
    }

    if (extension.contextMenus?.onClicked?.hasListener?.(contextMenusListener) === false) {
        extension.contextMenus?.onClicked?.addListener?.(contextMenusListener);
    }

    const removeAllContextMenus = () => {
        if (!extension.contextMenus?.removeAll) return Promise.resolve();
        if (globalThis.chromeMode) {
            return new Promise((resolve) => extension.contextMenus.removeAll(() => {
                void extension.runtime?.lastError;
                resolve();
            }));
        }
        return Promise.resolve(extension.contextMenus.removeAll()).catch(() => {});
    };

    const setContextMenus = () => {
        try {
            extension.contextMenus?.create?.(
                {
                    id: "save-image",
                    title: "Save Image",
                    contexts: ["image", "link"],
                    documentUrlPatterns: ['https://x.com/*'],
                    targetUrlPatterns: ['https://pbs.twimg.com/*']
                },
                () => {
                    void extension.runtime?.lastError;
                }
            );
        } catch {} // already added
    }

    // do initial setup incase of delays
    setContextMenus();

    let menuQueue = Promise.resolve();
    return () => {
        menuQueue = menuQueue.then(async () => {
            await Settings.getSettings();
            if (Settings.contextmenu.save_image) {
                setContextMenus();
            } else {
                // this is fine for now as theres just one
                await removeAllContextMenus();
            }
        }).catch(() => {});
        return menuQueue;
    };
})();
void setupContextMenus();

const /** @type {Map<number, (string) => *>} */ DOWNLOAD_MAP = new Map();
extension.downloads?.onChanged?.addListener?.(({error, state, id}) => {
    if (DOWNLOAD_MAP.has(id)) {
        if (state?.current === 'complete') {
            DOWNLOAD_MAP.delete(id);
        } else if (error?.current) {
            DOWNLOAD_MAP.get(id)(error.current);
            DOWNLOAD_MAP.delete(id);
        }
    }
});

/**
 * @param {string} url
 * @param {string} filename
 * @param {EventModifiers} [modifiers]
 * @param {MediaItem} [media]
 * @param {NameParts} [parts]
 * @param {number} [tabId]
 * @return {Promise<number>}
 */
function download(url, filename, modifiers={keys: []}, {media, parts}={}, tabId) {
    if (isAndroid && !isEdgeAndroid) {
        sendToTab({ type: 'download', url, filename, media, modifiers }, tabId);
        return Promise.resolve(-1);
    } else {
        return Settings.getSettings().then(() => {
            const {
                save_as_prompt,
                save_directory,
                download_modifiers
            } = Settings.download_preferences;

            const activeKeys = Array.isArray(modifiers?.keys) ? modifiers.keys : [];
            const matched = DownloadModifiers.match(activeKeys, download_modifiers);
            const rawDirectory = (matched && matched.save_directory !== '') ? matched.save_directory : save_directory;
            const save_as = (matched && matched.save_as_prompt !== 'inherit') ? matched.save_as_prompt : save_as_prompt;

            const directory = (rawDirectory && parts) ? formatTemplate(parts, rawDirectory) : (rawDirectory || '');
            let fullPath = sanitisePath((directory?.length > 0 ? `${directory}/` : '') + filename);
            if (!fullPath || fullPath.endsWith('/')) {
                fullPath = (fullPath || '') + (parts?.tweetId ? `${parts.tweetId}.${parts?.extension || ''}` : filename || 'download');
                fullPath = sanitisePath(fullPath);
            }

            return extension.downloads.download({
                url, saveAs: (save_as === 'on') ? true : (save_as === 'off') ? false : undefined,
                filename: fullPath
            });
        });
    }
}

const singleTabQuery = {active: true, currentWindow: true, discarded: false, url: '*://*.x.com/*'};
function sendToTab(message, tabId) {
    if (tabId != null) {
        void extension.tabs.sendMessage(tabId, message);
    } else {
        extension.tabs.query(singleTabQuery).then((tabs) => {
            if (tabs.length <= 0) console.error("Cannot find any tab to send message to! Please report this issue to the developer");
            else void extension.tabs.sendMessage(tabs[0].id, message);
        });
    }
}

const tabQuery = {discarded: false, url: '*://*.x.com/*'};
function send_to_all_tabs(message) {
    extension.tabs.query(tabQuery).then((tabs) => { // sends to content scripts
        for (const tab of tabs) void extension.tabs.sendMessage(tab.id, message);
    });
    extension.runtime.sendMessage(message).catch(() => {}); // sends to extension pages
}

/**
 * @param {string} url
 * @returns {Pick<NameParts, 'username' | 'tweetId' | 'tweetNum'>}
 */
function getNamePartsGeneric(url) {
    const parts = url.split("/");
    return {
        username: parts[3],
        tweetId: parts[5],
        tweetNum: parts[7],
    }
}

/**
 * @param {string} url
 * @param {string} sourceURL
 * @returns {NameParts}
 */
function getNamePartsImage(url, sourceURL) {
    return {
        ...getNamePartsGeneric(url),
        extension: sourceURL.match(/format=(\w+)/)[1],
        mediaFilename: sourceURL.substring(sourceURL.lastIndexOf('/') + 1).split('?')[0],
    }
}

/**
 * @param {string} url
 * @param {string} sourceURL
 * @returns {NameParts}
 */
function getNamePartsVideo(url, sourceURL) {
    return {
        ...getNamePartsGeneric(url),
        extension: sourceURL.includes(".mp4") ? "mp4" : "gif",
        mediaFilename: sourceURL.substring(sourceURL.lastIndexOf('/') + 1).split('?')[0].split('.')[0]
    }
}

/**
 * @param {NameParts} parts
 * @returns {saveId}
 */
function formatPartsForStorage(parts) {
    return `${parts.tweetId}-${parts.tweetNum}`
}

/**
 * @param {tweetId} id
 * @returns {Date}
 */
function dateTimeFromTweetId(id) {
    try {
        if (!id) return new Date();
        return new Date(Number((BigInt(id) >> 22n) + 1288834974657n));
    } catch {
        return new Date();
    }
}

const formatCustomDate_pad = (num) => String(num).padStart(2, '0');

/**
 * @param {Date} date
 * @param {string} formatStr
 * @returns {string}
 */
function formatCustomDate(date, formatStr) {
    const tokens = {
        'YYYY': date.getUTCFullYear(),
        'YY': String(date.getUTCFullYear()).slice(-2),
        'MM': formatCustomDate_pad(date.getUTCMonth() + 1),
        'DD': formatCustomDate_pad(date.getUTCDate()),
        'HH': formatCustomDate_pad(date.getUTCHours()),
        'mm': formatCustomDate_pad(date.getUTCMinutes()),
        'ss': formatCustomDate_pad(date.getUTCSeconds())
    };

    return formatStr.replace(/YYYY|YY|MM|DD|HH|mm|ss/g, (match) => tokens[match]);
}

/**
 * Sanitises an individual path segment (folder name or file name).
 * @param {string} segment
 * @returns {string}
 */
function sanitisePathSegment(segment) {
    return segment
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
        .replace(/^\.+$/, (m) => '-'.repeat(m.length))
        .trim()
        .replace(/[\s.]+$/, '');
}

/**
 * Sanitises a relative path, preserving forward slashes for folder structure.
 * @param {string} path
 * @returns {string}
 */
function sanitisePath(path) {
    if (!path) return '';
    const normalized = path.replace(/\\/g, '/');
    const segments = normalized.split('/');
    const sanitizedSegments = [];

    for (let i = 0; i < segments.length; ++i) {
        const cleaned = sanitisePathSegment(segments[i]);
        if (cleaned.length > 0) {
            sanitizedSegments.push(cleaned);
        }
    }

    return sanitizedSegments.join('/');
}

/**
 * Formats a template string using tweet/media parts.
 * @param {NameParts} parts
 * @param {string} template
 * @returns {string}
 */
function formatTemplate(parts, template) {
    if (!template) return '';
    const dateObj = dateTimeFromTweetId(parts?.tweetId);

    return template
        .replaceAll('{username}', parts?.username ?? '')
        .replaceAll('{tweetId}', parts?.tweetId ?? '')
        .replaceAll('{tweetNum}', parts?.tweetNum ?? '')
        .replaceAll('{mediaFilename}', parts?.mediaFilename ?? '')
        .replaceAll('{imageId}', parts?.mediaFilename ?? '')
        .replaceAll('{extension}', parts?.extension ?? '')
        .replaceAll('{dateTime}', formatCustomDate(dateObj, 'YYYY-MM-DD_HH-mm-ss'))
        .replace(/\{dateTime:([^}]+)}/g, (_, customFormat) => {
            return formatCustomDate(dateObj, customFormat);
        });
}

/**
 * @param {NameParts} parts
 * @param {string} save_format
 * @returns {string}
 */
function formatFilename(parts, save_format) {
    const formatted = formatTemplate(parts, save_format);
    const withExt = parts?.extension ? `${formatted}.${parts.extension}` : formatted;
    const sanitised = sanitisePath(withExt);
    return sanitised || (parts?.tweetId ? `${parts.tweetId}.${parts?.extension || ''}` : 'download');
}

const USER_CANCELED = ["download canceled by the user", "user_canceled"];

/**
 * @param {string | {message: string}} error
 * @returns {Promise<boolean>}
 */
async function checkErrorAllowed(error) {
    await Settings.getSettings();
    error = error.message || error;

    return !((USER_CANCELED.includes(error?.toLowerCase()?.trim()))
        && Settings.download_preferences.disable_cancelled_download_notification);
}

/**
 * @param {MediaItem[]} media
 * @param {EventModifiers} modifiers
 * @param {number} [tabId]
 * @param {function(any)} sendResponse
 */
function download_media({media, modifiers, tabId}, sendResponse) {
    Settings.getSettings().then(() => {
        const {save_format, download_history_enabled} = Settings.download_preferences;
        for (const m of media) {
            const parts = ((m.type === 'Video') ? getNamePartsVideo : getNamePartsImage)(m.tweetURL, m.url);
            parts.tweetNum = m.index;
            if (download_history_enabled) void download_history_add(m.save_id);
            const onError = (error) => download_history_remove({id: m.save_id},
                () => checkErrorAllowed(error).then((r) => r && sendToTab({type: 'error', message: `Failed to download with error ${error}`, media: m, modifiers}, tabId)));
            download(m.url, formatFilename(parts, save_format), modifiers, {media: m, parts}, tabId)
                .then((downloadId) => {
                    if (downloadId === undefined) onError("Failed to start download");
                    else if (downloadId === -1) void 0; // android, ignore it
                    else DOWNLOAD_MAP.set(downloadId, onError);
                }, onError);
        }
        sendResponse({status: 'success'});
    });
}

// only used for right click menu
/**
 * @param {string} url
 * @param {string} sourceURL
 */
function saveImage(url, sourceURL) {
    const parts = getNamePartsImage(url, sourceURL);
    download_media( {media: [{
            index: parts.tweetNum,
            save_id: formatPartsForStorage(parts),
            url: sourceURL.replace(/name=[^&]*/, "name=orig"),
            tweetURL: url,
            type: 'Image'
        }], modifiers: {keys: []}}, () => sendToTab({type: 'image_saved'}))
}

// migrating to new settings format
/** @param {string} previousVersion */
async function migrateSettings(previousVersion) {
    const migrations = [
        ['1.11.3', async () => {
            /** @type {Settings} */
            const s = await extension.storage.local.get('style');
            const positions = s?.style?.tweet_button_positions;
            if (typeof positions !== 'string' || positions.includes('{grok}')) return;

            if (positions.includes('{bookmark}')) {
                s.style.tweet_button_positions = positions.replace('{bookmark}', '{grok}{bookmark}');
            } else {
                s.style.tweet_button_positions = `${positions}{grok}`;
            }
            return extension.storage.local.set(s);
        }],
        ['1.11.0', async () => {
            if (isAndroid) return;
            /** @type {Settings} */
            const s = await extension.storage.local.get('download_preferences');
            const prefs = s?.download_preferences;
            if (!prefs || typeof prefs !== 'object') return;

            const legacyModifiers = [
                ['Shift', 'save_directory_shift', 'save_as_prompt_shift'],
                ['Ctrl', 'save_directory_ctrl', 'save_as_prompt_ctrl'],
                ['Alt', 'save_directory_alt', 'save_as_prompt_alt'],
            ];

            if (prefs.download_modifiers == null) {
                const migrated = [];
                for (const [key, dirKey, promptKey] of legacyModifiers) {
                    const dir = typeof prefs[dirKey] === 'string' ? prefs[dirKey] : '';
                    const prompt = ['browser', 'off', 'on'].includes(prefs[promptKey]) ? prefs[promptKey] : 'browser';
                    if (dir !== '' || prompt !== 'browser') {
                        migrated.push({
                            keys: [key],
                            save_directory: dir,
                            save_as_prompt: (prompt !== 'browser') ? prompt : 'inherit',
                            download_all: false,
                        });
                    }
                }
                if (migrated.length > 0) prefs.download_modifiers = migrated;
            }

            let hadLegacy = false;
            for (const [, dirKey, promptKey] of legacyModifiers) {
                if (Object.hasOwn(prefs, dirKey)) {
                    delete prefs[dirKey];
                    hadLegacy = true;
                }
                if (Object.hasOwn(prefs, promptKey)) {
                    delete prefs[promptKey];
                    hadLegacy = true;
                }
            }

            if (hadLegacy) return extension.storage.local.set(s);
        }],
        ['1.7.8', () => new Promise((resolve, reject) => {
            getHistoryDB().then((db) => {
                const transaction = db.transaction('download_history', 'readwrite');
                const objectStore = transaction.objectStore('download_history');

                transaction.addEventListener('complete', resolve);

                objectStore.getAllKeys().addEventListener('success', (e) => {
                    const valid = [];
                    for (const /** @type {saveId} */ saveId of e.target.result) { // old db system
                        const [tweetId, tweetNum] = saveId.split('-');
                        if (tweetId && tweetNum) valid.push(saveId);
                    }

                    objectStore.clear().addEventListener('success', () => {
                        const accumulator = new Map();

                        for (const saved_image of valid) {
                            const [id_proc, num] = process_id(saved_image);
                            if (!id_proc) continue;
                            const val = (accumulator.get(id_proc) || 0) | num;
                            accumulator.set(id_proc, val);
                            objectStore.put(val, id_proc);
                        }
                    });
                });
            }).catch(reject);
        })],
        ['1.6.8', async () => {
            /** @type {Settings} */
            const s = await extension.storage.local.get('download_preferences');
            /** @type {String} */
            let save_format = s?.download_preferences?.save_format;
            if (!save_format) return;

            s.download_preferences.save_format = save_format.replaceAll('{imageId}', '{mediaFilename}');
            return extension.storage.local.set(s);
        }],
        ['1.4', async () => {
            /** @type {Settings} */
            const s = await extension.storage.local.get();
            const setting = s?.setting;
            if (setting != null) {
                if (setting.image_button != null) {
                    setting.media_download_button = setting.image_button;
                    delete setting.image_button;
                }

                if (setting.inline_image_button != null) {
                    setting.inline_download_button = setting.inline_image_button;
                    delete setting.inline_image_button;
                }

                if (setting.video_button != null) {
                    setting.inline_download_button ||= setting.video_button;
                    delete setting.video_button;
                }
            }
            delete s.video_preferences;
            delete s.video_details;

            const notifs = s?.hidden_extension_notifications;
            if (notifs != null) {
                if (notifs.save_image != null) {
                    notifs.save_media = notifs.save_image;
                    delete notifs.save_image;
                }
                if (notifs.save_video != null) {
                    notifs.save_media ||= notifs.save_video;
                    delete notifs.save_video;
                }

                if (notifs.save_image_duplicate != null) {
                    notifs.save_media_duplicate = notifs.save_image_duplicate;
                    delete notifs.save_image_duplicate;
                }
                if (notifs.save_video_duplicate != null) {
                    notifs.save_media_duplicate ||= notifs.save_video_duplicate;
                    delete notifs.save_video_duplicate;
                }
            }

            const image = s?.image_preferences;
            if (image != null) {
                if (image.long_image_button != null) {
                    if (image.long_image_button === true) {
                        image.image_button_width_value = '100';
                    }
                    delete image.long_image_button;
                }
                if (image.download_history_enabled != null) {
                    s.download_preferences ||= {};
                    s.download_preferences.download_history_enabled = image.download_history_enabled;
                    delete image.download_history_enabled;
                }
                if (image.download_history_prevent_download != null) {
                    s.download_preferences ||= {};
                    s.download_preferences.download_history_prevent_download = image.download_history_prevent_download;
                    delete image.download_history_prevent_download;
                }
            }

            return extension.storage.local.set(s);
        }],
        ['1.1.1.4', async () => {
            /** @type {Settings} */
            const r = await extension.storage.local.get('download_history')
            const history = r.download_history ?? {};
            return Promise.all([
                new Promise((res) => download_history_add_all({saved_images: Object.keys(history)}, res)),
                extension.storage.local.remove('download_history')
            ]);
        }],
        ['1.1.1.1', async () => {
            /** @type {Settings} */
            const s = await extension.storage.local.get()
            const {
                // styles
                hide_notifications, hide_messages, hide_grok, hide_jobs, hide_lists, hide_communities,
                hide_premium, hide_verified_orgs, hide_monetization, hide_ads_button, hide_whats_happening,
                hide_who_to_follow, hide_relevant_people, hide_create_your_space, hide_post_button,
                hide_follower_requests, hide_live_on_x, hide_post_reply_sections, hide_sidebar_footer,
                // settings
                vx_button, video_button, image_button, show_hidden,
                // preferences
                url_prefix, long_image_button, custom_url, download_history_enabled,
                download_history_prevent_download, download_history,
            } = s;

            const newSettings = {style: {}, setting: {}, vx_preferences: {}, image_preferences: {}};

            if (hide_notifications != null) newSettings.style.hide_notifications = hide_notifications;
            if (hide_messages != null) newSettings.style.hide_messages = hide_messages;
            if (hide_grok != null) newSettings.style.hide_grok = hide_grok;
            if (hide_jobs != null) newSettings.style.hide_jobs = hide_jobs;
            if (hide_lists != null) newSettings.style.hide_lists = hide_lists;
            if (hide_communities != null) newSettings.style.hide_communities = hide_communities;
            if (hide_premium != null) newSettings.style.hide_premium = hide_premium;
            if (hide_verified_orgs != null) newSettings.style.hide_verified_orgs = hide_verified_orgs;
            if (hide_monetization != null) newSettings.style.hide_monetization = hide_monetization;
            if (hide_ads_button != null) newSettings.style.hide_ads_button = hide_ads_button;
            if (hide_whats_happening != null) newSettings.style.hide_whats_happening = hide_whats_happening;
            if (hide_who_to_follow != null) newSettings.style.hide_who_to_follow = hide_who_to_follow;
            if (hide_relevant_people != null) newSettings.style.hide_relevant_people = hide_relevant_people;
            if (hide_create_your_space != null) newSettings.style.hide_create_your_space = hide_create_your_space;
            if (hide_post_button != null) newSettings.style.hide_post_button = hide_post_button;
            if (hide_follower_requests != null) newSettings.style.hide_follower_requests = hide_follower_requests;
            if (hide_live_on_x != null) newSettings.style.hide_live_on_x = hide_live_on_x;
            if (hide_post_reply_sections != null) newSettings.style.hide_post_reply_sections = hide_post_reply_sections;
            if (hide_sidebar_footer != null) newSettings.style.hide_sidebar_footer = hide_sidebar_footer;

            if (vx_button != null) newSettings.setting.vx_button = vx_button;
            if (video_button != null) newSettings.setting.video_button = video_button;
            if (image_button != null) newSettings.setting.image_button = image_button;
            if (show_hidden != null) newSettings.setting.show_hidden = show_hidden;

            if (url_prefix != null) {
                if (url_prefix === 'vx') newSettings.vx_preferences.url_prefix = 'fixvx.com';
                else if (url_prefix === 'fx') newSettings.vx_preferences.url_prefix = 'fixupx.com';
                else newSettings.vx_preferences.url_prefix = url_prefix;
            }
            if (custom_url != null) newSettings.vx_preferences.custom_url = custom_url;

            if (download_history_prevent_download != null) newSettings.image_preferences.download_history_prevent_download = download_history_prevent_download;
            if (long_image_button != null) newSettings.image_preferences.long_image_button = long_image_button;
            if (download_history_enabled != null) newSettings.image_preferences.download_history_enabled = download_history_enabled;

            if (download_history != null) newSettings.download_history = download_history;

            return extension.storage.local.clear().then(() => extension.storage.local.set(newSettings));
        }]
    ];

    const prevParts = (previousVersion?.match?.(/\d+/g) ?? []).map(Number);
    /**
     * @param {string} maxVersion
     * @returns {boolean}
     */
    const previousIsBelow = (maxVersion) => {
        const maxParts = (maxVersion?.match?.(/\d+/g) ?? []).map(Number);
        const length = Math.max(prevParts.length, maxParts.length);
        for (let i = 0; i < length; ++i) {
            const p = prevParts[i] ?? 0;
            const m = maxParts[i] ?? 0;
            if (p !== m) return p < m;
        }
        return false;
    }

    const m = [];
    for (const [version, migration] of migrations) {
        if (previousIsBelow(version)) m.push(migration);
        else break;
    }
    for (let i = m.length - 1; i >= 0; --i) {
        try {
            await m[i]();
        } catch (e) {
            console.error('Migration failed:', m[i], '\nWith error:', e);
        }
    }
}

const MAX_MEDIA_INDEX = HISTORY_FORMAT.MAX_MEDIA_INDEX;
const MEDIA_BITMASK = ((1 << MAX_MEDIA_INDEX) - 1) << 1;

/**
 * @param {saveId} id
 * @returns {[string, number]}
 */
function process_id(id) {
    try {
        const [id_proc, num] = id.split('-');
        const num_num = Number(num);
        if (id_proc && Number.isInteger(num_num) && (num_num >= 1) && (num_num <= MAX_MEDIA_INDEX)) {
            return [base91Encode(id_proc), 1 << num_num];
        }
        else return ["", 0];
    } catch {
        return ["", 0];
    }
}

/**
 * @param {saveId} id
 * @param {function(any): any} [sendResponse]
 */
function download_history_has({id}, sendResponse) {
    getHistoryDB().then((db) => {
        const [id_proc, num] = process_id(id);
        if (!id_proc) {
            sendResponse?.(false);
            return;
        }
        db.transaction('download_history', 'readonly').objectStore('download_history')
            .get(id_proc).addEventListener('success', (e) => {
                sendResponse?.((((e.target.result || 0) & num) !== 0));
        });
    });
}

/**
 * @param {saveId[]} ids
 * @param {function(any): any} [sendResponse]
 */
function download_history_has_all({ids}, sendResponse) {
    if (ids.length === 0) {
        sendResponse?.(false);
        return;
    }

    const baseIds = ids.map(process_id);
    const firstId = baseIds[0][0];
    if (!firstId) {
        sendResponse?.(false);
        return;
    }
    for (const [id, _] of baseIds) {
        if (id !== firstId) {
            sendResponse?.(false);
            return;
        }
    }

    getHistoryDB().then((db) => {
        db.transaction('download_history', 'readonly').objectStore('download_history')
            .get(firstId).addEventListener('success', (e) => {
                const result = e.target.result || 0;
                if (result === 0) {
                    sendResponse?.(false);
                    return;
                }

                for (const [_, num] of baseIds) {
                    if ((result & num) === 0) {
                        sendResponse?.(false);
                        return;
                    }
                }
                sendResponse?.(true);
        });
    });
}

/**
 * @param {saveId} saved_image
 */
function download_history_add(saved_image) {
    return new Promise((resolve) => {
        getHistoryDB().then((db) => {
            const [id_proc, num] = process_id(saved_image);
            if (!id_proc) {
                resolve();
                return;
            }

            const os = db.transaction('download_history', 'readwrite').objectStore('download_history');
            os.get(id_proc).addEventListener('success', (e) => {
                if (((e.target.result || 0) & num) === 0) {
                    os.put((e.target.result || 0) | num, id_proc).addEventListener('success', () => {
                        send_to_all_tabs({type: 'history_change_add', id: saved_image});
                        resolve();
                    });
                } else {
                    // send_to_all_tabs({type: 'history_change_add', id: saved_image});
                    resolve();
                }
            });
        });
    });
}

/**
 * @param {saveId} id
 * @param {function(any): any} [sendResponse]
 */
function download_history_remove({id}, sendResponse) {
    getHistoryDB().then((db) => {
        const [id_proc, num] = process_id(id);
        if (!id_proc) {
            sendResponse?.(true);
            return;
        }

        const os = db.transaction('download_history', 'readwrite').objectStore('download_history');
        os.get(id_proc).addEventListener('success', (e) => {
            const current_value = (e.target.result || 0);
            if ((current_value & num) !== 0) {
                let success;
                if ((current_value & ~num) === 0) {
                    success = os.delete(id_proc);
                } else {
                    success = os.put(current_value & ~num, id_proc);
                }
                success.addEventListener('success', () => {
                    send_to_all_tabs({type: 'history_change_remove', id});
                    sendResponse?.(true);
                });
            } else {
                // send_to_all_tabs({type: 'history_change_remove', id});
                sendResponse?.(true);
            }
        });
    });
}

function download_history_clear(_, sendResponse) {
    getHistoryDB().then((db) => {
        db.transaction('download_history', 'readwrite').objectStore('download_history')
            .clear().addEventListener('success', () => {
                send_to_all_tabs({type: 'history_change'});
                sendResponse(true);
        });
    })
}

/**
 * @param {Map<string, number>} accumulator
 * @param {Set<string>} dirtyKeys
 * @param {string} id_proc
 * @param {number} mask
 */
function mergeHistoryMask(accumulator, dirtyKeys, id_proc, mask) {
    if (!id_proc || mask === 0) return;
    const oldVal = accumulator.get(id_proc) || 0;
    const newVal = oldVal | mask;
    if (newVal !== oldVal) {
        accumulator.set(id_proc, newVal);
        dirtyKeys.add(id_proc);
    }
}

/**
 * Parses a v2 binary history buffer (header + 12-byte tweetId/mask records) into the accumulator.
 * @param {Uint8Array} bytes
 * @param {Map<string, number>} accumulator
 * @param {Set<string>} dirtyKeys
 */
function addV2BufferToAccumulator(bytes, accumulator, dirtyKeys) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const headerSize = HISTORY_FORMAT.HEADER_SIZE;
    const recSize = HISTORY_FORMAT.V2_RECORD_SIZE;
    const max = bytes.byteLength - ((bytes.byteLength - headerSize) % recSize);

    for (let offset = headerSize; offset < max; offset += recSize) {
        const mask = (view.getUint32(offset + 8, true) << 1) & MEDIA_BITMASK;
        if (mask === 0) continue;
        mergeHistoryMask(accumulator, dirtyKeys, base91Encode(view.getBigUint64(offset, true)), mask);
    }
}

/**
 * Parses a v1 binary history buffer (9-byte tweetId/index records) into the accumulator.
 * @param {Uint8Array} bytes
 * @param {Map<string, number>} accumulator
 * @param {Set<string>} dirtyKeys
 */
function addV1BufferToAccumulator(bytes, accumulator, dirtyKeys) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const recSize = HISTORY_FORMAT.V1_RECORD_SIZE;
    const max = bytes.byteLength - (bytes.byteLength % recSize);
    let lastTweetId = -1n;
    let lastIdProc = '';

    for (let offset = 0; offset < max; offset += recSize) {
        const num = view.getUint8(offset + 8);
        if (num < 1 || num > MAX_MEDIA_INDEX) continue;

        const tweetId = view.getBigUint64(offset, true);
        let id_proc;
        if (tweetId === lastTweetId) {
            id_proc = lastIdProc;
        } else {
            id_proc = base91Encode(tweetId);
            lastTweetId = tweetId;
            lastIdProc = id_proc;
        }
        mergeHistoryMask(accumulator, dirtyKeys, id_proc, 1 << num);
    }
}

/**
 * Parses whitespace-delimited "{tweetId}-{index}" ASCII bytes directly without string splitting.
 * @param {Uint8Array} bytes
 * @param {Map<string, number>} accumulator
 * @param {Set<string>} dirtyKeys
 */
function addTextBufferToAccumulator(bytes, accumulator, dirtyKeys) {
    const len = bytes.length;
    let i = (len >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) ? 3 : 0;
    let lastTweetId = -1n;
    let lastIdProc = '';

    while (i < len) {
        while (i < len && bytes[i] <= 32) ++i;
        if (i >= len) break;

        let tweetId = 0n;
        let chunk = 0;
        let chunkMul = 1;
        let hasId = false;

        while (i < len) {
            const b = bytes[i];
            if (b >= 48 && b <= 57) {
                chunk = chunk * 10 + (b - 48);
                chunkMul *= 10;
                hasId = true;
                if (chunkMul === 1000000000) {
                    tweetId = tweetId * 1000000000n + BigInt(chunk);
                    chunk = 0;
                    chunkMul = 1;
                }
                ++i;
            } else {
                break;
            }
        }

        if (!hasId || i >= len || bytes[i] !== 45) {
            while (i < len && bytes[i] > 32) ++i;
            continue;
        }
        ++i;

        if (chunkMul > 1) {
            tweetId = tweetId * BigInt(chunkMul) + BigInt(chunk);
        }

        let num = 0;
        let hasNum = false;
        while (i < len) {
            const b = bytes[i];
            if (b >= 48 && b <= 57) {
                if (num <= MAX_MEDIA_INDEX) num = num * 10 + (b - 48);
                hasNum = true;
                ++i;
            } else {
                break;
            }
        }

        if (i < len && bytes[i] > 32) {
            while (i < len && bytes[i] > 32) ++i;
            continue;
        }

        if (hasNum && num >= 1 && num <= MAX_MEDIA_INDEX) {
            let id_proc;
            if (tweetId === lastTweetId) {
                id_proc = lastIdProc;
            } else {
                id_proc = base91Encode(tweetId);
                lastTweetId = tweetId;
                lastIdProc = id_proc;
            }
            mergeHistoryMask(accumulator, dirtyKeys, id_proc, 1 << num);
        }
    }
}

/**
 * Reads all keys and values from the download_history object store in parallel.
 * @param {IDBObjectStore} store
 * @returns {Promise<[string[], number[]]>}
 */
function readAllHistory(store) {
    return Promise.all([
        new Promise((res, rej) => {
            const req = store.getAllKeys();
            req.onsuccess = e => res(e.target.result);
            req.onerror = e => rej(e.target.error);
        }),
        new Promise((res, rej) => {
            const req = store.getAll();
            req.onsuccess = e => res(e.target.result);
            req.onerror = e => rej(e.target.error);
        })
    ]);
}

function download_history_add_all(request, sendResponse, progressCallback) {
    getHistoryDB().then(async (db) => {
        const transaction = db.transaction('download_history', 'readwrite');
        const objectStore = transaction.objectStore('download_history');

        transaction.addEventListener('complete', () => {
            send_to_all_tabs({type: 'history_change'});
            sendResponse?.(true);
        });
        transaction.addEventListener('error', () => sendResponse?.(false));
        transaction.addEventListener('abort', () => sendResponse?.(false));

        const [keys, values] = await readAllHistory(objectStore);

        const accumulator = new Map();
        const keys_len = keys.length;
        for (let i = 0; i < keys_len; ++i) accumulator.set(keys[i], values[i]);

        const dirtyKeys = new Set();

        if (request.format === 'v2') {
            addV2BufferToAccumulator(decodeBytesFromIPC(request.data), accumulator, dirtyKeys);
        } else if (request.format === 'v1') {
            addV1BufferToAccumulator(decodeBytesFromIPC(request.data), accumulator, dirtyKeys);
        } else if (request.format === 'text') {
            addTextBufferToAccumulator(decodeBytesFromIPC(request.data), accumulator, dirtyKeys);
        } else if (request.saved_images) {
            for (const saved_image of request.saved_images) {
                const [id_proc, num] = process_id(saved_image);
                mergeHistoryMask(accumulator, dirtyKeys, id_proc, num);
            }
        }

        const total = dirtyKeys.size;
        let progress = 0;
        for (const id_proc of dirtyKeys) {
            objectStore.put(accumulator.get(id_proc), id_proc);

            if (progressCallback && ((++progress % 1000) === 0)) {
                progressCallback({ progress, total });
            }
        }

        if (progressCallback) {
            progressCallback({ text: 'Finished importing, waiting...' });
        }
    }).catch(() => sendResponse?.(false));
}

const SUFFIX_LOOKUP = [
    [],                      // 0: 0000
    ['-1'],                  // 1: 0001
    ['-2'],                  // 2: 0010
    ['-1', '-2'],            // 3: 0011
    ['-3'],                  // 4: 0100
    ['-1', '-3'],            // 5: 0101
    ['-2', '-3'],            // 6: 0110
    ['-1', '-2', '-3'],      // 7: 0111
    ['-4'],                  // 8: 1000
    ['-1', '-4'],            // 9: 1001
    ['-2', '-4'],            // 10: 1010
    ['-1', '-2', '-4'],      // 11: 1011
    ['-3', '-4'],            // 12: 1100
    ['-1', '-3', '-4'],      // 13: 1101
    ['-2', '-3', '-4'],      // 14: 1110
    ['-1', '-2', '-3', '-4'] // 15: 1111
];

const SUFFIXES = Array.from({ length: MAX_MEDIA_INDEX }, (_, i) => `-${i + 1}`);

/**
 * Expands DB key/bitmask pairs into "{tweetId}-{index}" strings.
 * @param {string[]} keys
 * @param {number[]} values
 * @returns {string[]}
 */
function collectHistoryStrings(keys, values) {
    const valid = [];
    const len = keys.length;

    for (let i = 0; i < len; ++i) {
        let mask = (values[i] & MEDIA_BITMASK) >> 1;
        if (mask === 0) continue;
        const key = base91Decode(keys[i]);

        if (mask < 16) {
            for (const s of SUFFIX_LOOKUP[mask]) valid.push(key + s);
        } else {
            while (mask !== 0) {
                const bit = 31 - Math.clz32(mask & -mask);
                valid.push(key + SUFFIXES[bit]);
                mask &= mask - 1;
            }
        }
    }

    return valid;
}

function download_history_get_all(_, sendResponse) {
    getHistoryDB().then(async (db) => {
        const store = db.transaction('download_history', 'readonly').objectStore('download_history');

        try {
            const [keys, values] = await readAllHistory(store);
            sendResponse(collectHistoryStrings(keys, values));
        } catch {
            sendResponse([]);
        }
    });
}

function download_history_export_text(_, sendResponse) {
    getHistoryDB().then(async (db) => {
        const store = db.transaction('download_history', 'readonly').objectStore('download_history');

        try {
            const [keys, values] = await readAllHistory(store);
            sendResponse(collectHistoryStrings(keys, values).join(' '));
        } catch {
            sendResponse('');
        }
    });
}

function download_history_export_binary(_, sendResponse) {
    getHistoryDB().then(async (db) => {
        const store = db.transaction('download_history', 'readonly').objectStore('download_history');

        try {
            const [keys, values] = await readAllHistory(store);
            const len = keys.length;
            const headerSize = HISTORY_FORMAT.HEADER_SIZE;
            const recSize = HISTORY_FORMAT.V2_RECORD_SIZE;
            const out = new Uint8Array(headerSize + len * recSize);
            const view = new DataView(out.buffer);

            out.set(HISTORY_FORMAT.MAGIC, 0);
            view.setUint16(6, HISTORY_FORMAT.VERSION, true);

            let offset = headerSize;
            for (let i = 0; i < len; ++i) {
                const mask = (values[i] & MEDIA_BITMASK) >>> 1;
                if (mask === 0) continue;
                const tweetId = base91DecodeBigInt(keys[i]);
                if (tweetId > 0xFFFFFFFFFFFFFFFFn) continue;
                view.setBigUint64(offset, tweetId, true);
                view.setUint32(offset + 8, mask, true);
                offset += recSize;
            }

            let payload = (offset === out.byteLength) ? out : out.subarray(0, offset);
            let gzipped = false;
            if ('CompressionStream' in globalThis) {
                const compressed = await new Response(
                    new Blob([payload]).stream().pipeThrough(new CompressionStream('gzip'))
                ).arrayBuffer();
                payload = new Uint8Array(compressed);
                gzipped = true;
            }

            sendResponse({ data: encodeBytesForIPC(payload), gzipped });
        } catch {
            sendResponse({ error: true });
        }
    });
}

const BIT_COUNT_LOOKUP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
function download_history_count(_, sendResponse) {
    getHistoryDB().then(async (db) => {
        const store = db.transaction('download_history', 'readonly').objectStore('download_history');

        try {
            const values = await new Promise(res => store.getAll().onsuccess = e => res(e.target.result))
            let valid = 0
            const len = values.length;

            for (let i = 0; i < len; ++i) {
                const mask = (values[i] & MEDIA_BITMASK) >> 1;
                valid += BIT_COUNT_LOOKUP[mask & 15]
                    + BIT_COUNT_LOOKUP[(mask >> 4) & 15]
                    + BIT_COUNT_LOOKUP[(mask >> 8) & 15]
                    + BIT_COUNT_LOOKUP[(mask >> 12) & 15]
                    + BIT_COUNT_LOOKUP[(mask >> 16) & 15];
            }

            sendResponse(valid);
        } catch {
            sendResponse(0);
        }
    });
}

// icon changing
function setIcon() {
    Settings.getSettings().then(() => {
        void ((chromeMode) ? extension.action : extension.browserAction).setIcon((Settings.extension_icon.custom)
            ? ((chromeMode) ? {
                path: {
                    "16": "/icons/alt/icon-16.png",
                    "32": "/icons/alt/icon-32.png",
                    "48": "/icons/alt/icon-48.png",
                    "96": "/icons/alt/icon-96.png",
                    "128": "/icons/alt/icon-128.png"
                }
            } : { path: "/icons/alt/icon.svg" }) // firefox
            : ((chromeMode) ? {
                path: {
                    "16": "/icons/icon-16.png",
                    "32": "/icons/icon-32.png",
                    "48": "/icons/icon-48.png",
                    "96": "/icons/icon-96.png",
                    "128": "/icons/icon-128.png"
                }
            } : { path: "/icons/icon.svg" }) // firefox
        );
    });
}
setIcon();

// opening settings page
((chromeMode) ? extension.action : extension.browserAction)?.onClicked?.addListener(() => {
    void extension.runtime.openOptionsPage();
});