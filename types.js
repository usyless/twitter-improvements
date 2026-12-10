/**
 * @typedef {Object} MediaItem
 * @property {tweetNum} index
 * @property {saveId} save_id
 * @property {string} url
 * @property {string} [url_lowres]
 * @property {string} tweetURL
 * @property {('Image' | 'Video')} type
 * @property {boolean} [isGif]
 */

// could have stuff like likes and retweets but not needed for now
/**
 * @typedef {Object} Tweet
 * @property {MediaItem[]} media
 * @property {string} text
 */

/**
 * @typedef {[tweetId, MediaItem[]]} MediaTransfer
 */

/**
 * @typedef {('error' | 'copied_url' | 'history_remove'
 * | 'save_media_duplicate' | 'save_media' | 'history_add')} NotificationTypes
 */

/** @typedef {string} tweetId */
/** @typedef {(1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20')} tweetNum */
/** @typedef {string} saveId */

/**
 * @typedef {Object} NameParts
 * @property {string} username
 * @property {tweetId} tweetId
 * @property {tweetNum} tweetNum
 * @property {string} extension
 * @property {string} mediaFilename
 */

/**
 * @typedef {Object} EventListeners
 * @property {string} type
 * @property {function} listener
 * @property {AddEventListenerOptions} [options]
 */

/**
 * @typedef {Object} DownloadModifierRule
 * @property {string[]} keys
 * @property {string} save_directory
 * @property {('inherit' | 'browser' | 'off' | 'on')} save_as_prompt
 * @property {boolean} download_all
 */

/**
 * @typedef {Object} EventModifiers
 * @property {string[]} keys
 * @property {boolean} [download_all]
 */

/**
 * @typedef {Object} option
 * @property {string} [name]
 * @property {string} [description]
 * @property {string} [button]
 * @property {string} [category]
 * @property {({ name: string, type: string })[]} [choices]
 * @property {('text' | 'choice' | 'button' | 'number' | 'quickPick' | 'break' | 'downloadModifiers')} [type]
 * @property {[string, string][]} [quickPicks]
 * @property {function(HTMLElement): *} [post]
 * @property {Record<string, string>} [attributes]
 * @property {function(): *} [onclick]
 * @property {string[]} [class]
 * @property {function(): *} [init]
 * @property {boolean} [noDefaultListener]
 * @property {{id: string, values: (string | boolean)[]}[]} [dependsUpon]
 *
 * @property {HTMLElement} valueElement
 * @property {HTMLElement} element
 */
