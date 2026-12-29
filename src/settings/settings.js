(() => {
    'use strict';

    (async () => {
        document.getElementById('versionDisplay').textContent += extension.runtime.getManifest().version || "Unknown";
    })();

    GlobalBackground.get_android().then((r) => {
        if (r) document.body.classList.add('mobile');
    });

    const BackgroundPorts = {
        download_history_add_all: (payload, progressCallback) => new Promise((resolve, reject) => {
            const port = extension.runtime.connect({ name: 'download_history_add_all' });
            let failed = false;
            port.onMessage.addListener((msg) => {
                if (msg?.error) failed = true;
                else progressCallback(msg);
            });
            port.onDisconnect.addListener(() => (failed ? reject(new Error('Import failed')) : resolve()));
            port.postMessage(Array.isArray(payload) ? { saved_images: payload } : payload);
        })
    }

    const makeScreenOverlay = (text, progressBar) => {
        const full = document.createElement('div');
        full.classList.add('fullscreenOverlay', 'loading');
        const t = document.createElement('h1');
        t.textContent = text;
        full.appendChild(t);
        document.body.appendChild(full);
        full.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { delay: 400, duration: 200, easing: 'ease-in-out', fill: 'forwards' }
        );
        let bar, barText;
        if (progressBar) {
            bar = document.createElement('div');
            barText = document.createElement('span');
            bar.classList.add('progressBar');
            barText.textContent = `Progress: 0/0`;
            bar.appendChild(barText);
            full.appendChild(bar);
        }
        return {
            removeOverlay: () => full.remove(),
            progressCallback: (progress, total,  text) => {
                if (bar) {
                    if (text) {
                        bar.style.setProperty('--progress-width', '100%');
                        barText.textContent = text;
                    } else {
                        bar.style.setProperty('--progress-width', `${(progress / total) * 100}%`);
                        barText.textContent = `Progress: ${progress}/${total}`;
                    }
                }
            }
        }
    }

    let dependency_style_text = "";
    let br_id = 0;

    const valueLoadedEvent = new CustomEvent('valueLoaded');
    const changeEvent = new Event('change');
    const resizeEvent = new Event('resize');

    const settingsElem = document.getElementById('settings').cloneNode(true);
    const panes = settingsElem.querySelector('#settings-panes');
    const header = settingsElem.querySelector('#settings-header');
    const pageWrapper = document.querySelector('.wrapper');

    const PLATFORMS = {
        DESKTOP_ONLY: 'desktop-only',
        MOBILE_ONLY: 'mobile-only'
    };

    // Make sure category is set for updatable objects
    const /** @type {Record<string, Record<string, option[]>>} */ options = {
        'Settings': {
            'Link Copying': [
                {
                    name: 'vx_button',
                    category: 'setting',
                    description: 'Show Copy Tweet as VX Button',
                },
                {
                    name: 'url_prefix',
                    category: 'vx_preferences',
                    description: 'URL prefix provider',
                    type: 'choice',
                    choices: [{name: 'VXTwitter', type: 'fixvx.com'}, {name: 'FXTwitter', type: 'fixupx.com'}, {name: 'Custom', type: 'x.com'}],
                    dependsUpon: [{
                        id: 'vx_button',
                        values: [true]
                    }]
                },
                {
                    name: 'custom_url',
                    category: 'vx_preferences',
                    description: 'Custom copy URL (Set prefix to \'Custom\')',
                    type: 'text',
                    dependsUpon: [{
                        id: 'vx_button',
                        values: [true]
                    }, {
                        id: 'url_prefix',
                        values: ["x.com"]
                    }]
                },
                {
                    name: 'vx_copy_shortcut',
                    category: 'listeners',
                    description: 'Allow Ctrl+C to copy the url of the currently maximised tweet',
                    dependsUpon: [{
                        id: 'vx_button',
                        values: [true]
                    }]
                },
                {
                    name: 'remove_tracking_links',
                    category: 'listeners',
                    description: 'Remove tracking parameters (anything from ? onwards) when copying x.com / twitter.com links'
                },
                {
                    name: 'vx_append_translation',
                    category: 'vx_preferences',
                    description: 'Embed Translation language',
                    type: 'choice',
                    choices: [ // List of languages and their language codes loosely based off ISO 639-1.
                        {name: 'None', type: ''},
                        {name: 'Albanian', type: 'sq'},
                        {name: 'Amharic', type: 'am'},
                        {name: 'Arabic', type: 'ar'},
                        {name: 'Armenian', type: 'hy'},
                        {name: 'Azerbaijani', type: 'az'},
                        {name: 'Bengali', type: 'bn'},
                        {name: 'Belarusian', type: 'be'},
                        {name: 'Bislama', type: 'bi'},
                        {name: 'Bosnian', type: 'bs'},
                        {name: 'Bulgarian', type: 'bg'},
                        {name: 'Burmese', type: 'my'},
                        {name: 'Catalan', type: 'ca'},
                        {name: 'Chinese', type: 'zh'},
                        {name: 'Croatian', type: 'hr'},
                        {name: 'Czech', type: 'cs'},
                        {name: 'Danish', type: 'da'},
                        {name: 'Dhivehi', type: 'dv'},
                        {name: 'Dutch', type: 'nl'},
                        {name: 'English', type: 'en'},
                        {name: 'Estonian', type: 'et'},
                        {name: 'Finnish', type: 'fi'},
                        {name: 'French', type: 'fr'},
                        {name: 'Georgian', type: 'ka'},
                        {name: 'German', type: 'de'},
                        {name: 'Greek', type: 'el'},
                        {name: 'Hebrew', type: 'he'},
                        {name: 'Hindi', type: 'hi'},
                        {name: 'Hungarian', type: 'hu'},
                        {name: 'Icelandic', type: 'is'},
                        {name: 'Indonesian', type: 'id'},
                        {name: 'Italian', type: 'it'},
                        {name: 'Japanese', type: 'ja'},
                        {name: 'Kazakh', type: 'kk'},
                        {name: 'Khmer', type: 'km'},
                        {name: 'Kinyarwanda', type: 'rw'},
                        {name: 'Korean', type: 'ko'},
                        {name: 'Kyrgyz', type: 'ky'},
                        {name: 'Lao', type: 'lo'},
                        {name: 'Latvian', type: 'lv'},
                        {name: 'Luxembourgish', type: 'lb'},
                        {name: 'Macedonian', type: 'mk'},
                        {name: 'Malagasy', type: 'mg'},
                        {name: 'Malay', type: 'ms'},
                        {name: 'Maltese', type: 'mt'},
                        {name: 'Mongolian', type: 'mn'},
                        {name: 'Nepali', type: 'ne'},
                        {name: 'Norwegian', type: 'no'},
                        {name: 'Pashto', type: 'ps'},
                        {name: 'Persian', type: 'fa'},
                        {name: 'Polish', type: 'pl'},
                        {name: 'Portuguese', type: 'pt'},
                        {name: 'Romanian', type: 'ro'},
                        {name: 'Russian', type: 'ru'},
                        {name: 'Samoan', type: 'sm'},
                        {name: 'Serbian', type: 'sr'},
                        {name: 'Sinhala', type: 'si'},
                        {name: 'Slovak', type: 'sk'},
                        {name: 'Slovenian', type: 'sl'},
                        {name: 'Somali', type: 'so'},
                        {name: 'Spanish', type: 'es'},
                        {name: 'Swahili', type: 'sw'},
                        {name: 'Swedish', type: 'sv'},
                        {name: 'Tajik', type: 'tg'},
                        {name: 'Thai', type: 'th'},
                        {name: 'Tigrinya', type: 'ti'},
                        {name: 'Tonga', type: 'to'},
                        {name: 'Turkish', type: 'tr'},
                        {name: 'Turkmen', type: 'tk'},
                        {name: 'Ukrainian', type: 'uk'},
                        {name: 'Urdu', type: 'ur'},
                        {name: 'Uzbek', type: 'uz'},
                        {name: 'Vietnamese', type: 'vi'}
                    ],
                    dependsUpon: [{
                        id: 'vx_button',
                        values: [true]
                    }]
                }
            ],
            'Media Saving': [
                {
                    name: 'media_download_button',
                    category: 'setting',
                    description: 'Show download buttons on media',
                },
                {
                    name: 'inline_download_button',
                    category: 'setting',
                    description: 'Show download buttons within tweet bottom panel',
                },
                {
                    name: 'save_image',
                    category: 'contextmenu',
                    description: 'Show image download button in right click context menu',
                    class: [PLATFORMS.DESKTOP_ONLY]
                },
                {
                    name: 'hover_thumbnail_timeout',
                    category: 'download_preferences',
                    description: 'Hover over download button duration to show thumbnail (negative for disabled)',
                    type: 'number',
                    post: (elem) => elem.appendChild(document.createTextNode(' seconds')),
                    attributes: {step: '0.1'}
                },
                {
                    type: 'break'
                },
                {
                    name: 'download_all_near_click',
                    category: 'download_preferences',
                    description: 'Show "Download All" in the download popup as the choice closest to your click',
                },
                {
                    name: 'download_all_override_saved',
                    category: 'download_preferences',
                    description: '"Download All" ignores saved files and downloads everything'
                },
                {
                    type: 'break',
                },
                {
                    name: 'disable_cancelled_download_notification',
                    category: 'download_preferences',
                    description: "Don't show the download error when cancelling a download from save as"
                },
                {
                    type: 'break',
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'image_button_position',
                    category: 'image_preferences',
                    description: 'Media download button position',
                    type: 'choice',
                    choices: [{name: 'Top Left', type: '0'}, {name: 'Top Right', type: '1'}, {name: 'Bottom Left', type: '2'}, {name: 'Bottom right', type: '3'}],
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'image_button_scale',
                    category: 'image_preferences',
                    description: 'Media download button scale',
                    type: 'number',
                    attributes: {step: '0.1'},
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    type: 'break',
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'image_button_width_value',
                    category: 'image_preferences',
                    description: 'Media download button width (1 for default)',
                    type: 'number',
                    post: (elem) => elem.appendChild(document.createTextNode('% (of Media width)')),
                    attributes: {step: '5'},
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'image_button_height_value',
                    category: 'image_preferences',
                    description: 'Media download button height (1 for default)',
                    type: 'number',
                    post: (elem) => elem.appendChild(document.createTextNode('% (of Media height)')),
                    attributes: {step: '5'},
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'image_button_height_value_small',
                    category: 'image_preferences',
                    description: 'Media download button height -> small images (1 for default)',
                    type: 'number',
                    post: (elem) => elem.appendChild(document.createTextNode('% (of Media height)')),
                    attributes: {step: '5'},
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'small_image_size_threshold',
                    category: 'image_preferences',
                    description: 'Height threshold in pixels for media to be considered small',
                    type: 'number',
                    post: (elem) => elem.appendChild(document.createTextNode('px')),
                    attributes: {step: '20'},
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    type: 'break',
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
                {
                    name: 'download_picker_on_media_page',
                    category: 'download_preferences',
                    description: 'Show download picker for multi-media tweets in the media page',
                    dependsUpon: [{
                        id: 'media_download_button',
                        values: [true]
                    }]
                },
            ],
            'Download History': [
                {
                    name: 'download_history_enabled',
                    category: 'download_preferences',
                    description: 'Enable download history (To remove: right click on a download or popup button)',
                },
                {
                    name: 'download_history_prevent_download',
                    category: 'download_preferences',
                    description: 'Prevent downloading of previously downloaded items',
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }]
                },
                {
                    type: 'break',
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }]
                },
                {
                    name: 'clear_download_history',
                    type: 'button',
                    button: 'Clear download history',
                    onclick: () => {
                        customPopup('Are you sure you want to clear your media download history?', true).then((result) => {
                            if (result) {
                                const {removeOverlay} = makeScreenOverlay('Deleting, please wait...');
                                GlobalBackground.clear_download_history().then(() => {
                                    removeOverlay();
                                    void customPopup('Successfully cleared media download history');
                                });
                            }
                        });
                    },
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }]
                },
                {
                    name: 'import_download_history',
                    type: 'button',
                    button: 'Import download history from export',
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }],
                    onclick: () => {
                        document.getElementById('download_history_input').click();
                    },
                    init: () => {
                        const i = document.createElement('input');
                        i.type = 'file';
                        i.id = 'download_history_input';
                        i.hidden = true;
                        i.accept = '.twitterimprovements,.twitterimprovementsbin,.twitterimprovementsbin2,.twitterimprovementsgz,.twitterimprovementsgz2';
                        i.addEventListener('change', async () => {
                            const file = i.files[0];
                            if (!file) return;

                            const {removeOverlay, progressCallback} = makeScreenOverlay("Importing, please wait...", true);
                            try {
                                const {format, bytes, total: fallbackTotal} = await parseHistoryImportFile(file);
                                if (format !== 'empty') {
                                    await BackgroundPorts.download_history_add_all(
                                        { format, data: encodeBytesForIPC(bytes) },
                                        ({progress, total, text}) => {
                                            progressCallback(progress, total || fallbackTotal, text);
                                        }
                                    );
                                }
                                removeOverlay();
                                i.value = ''; // fix for double identical file inputs
                                void customPopup('Successfully imported!');
                            } catch (err) {
                                removeOverlay();
                                i.value = '';
                                void customPopup(err?.message?.startsWith('Failed to import!') ? err.message : 'Failed to import! Bad file.');
                            }
                        });
                        document.body.appendChild(i);
                    }
                },
                {
                    name: 'import_download_history_from_files',
                    type: 'button',
                    button: 'Import download history from saved files\n(File names must contain tweet id, then any character, then the tweet number)',
                    onclick: () => {
                        document.getElementById('download_history_files_input').click();
                    },
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }],
                    init: () => {
                        const i = document.createElement('input');
                        i.type = 'file';
                        i.id = 'download_history_files_input';
                        i.hidden = true;
                        i.multiple = true;
                        i.accept = 'image/*, video/*';
                        const validNums = new Set(Array.from({ length: 20 }, (_, idx) => idx + 1));
                        i.addEventListener('change', () => {
                            const {removeOverlay, progressCallback} = makeScreenOverlay("Importing, please wait...", true);
                            const saved_images = [];
                            for (const {name} of i.files) {
                                const id = name.match(/\d+/g)?.reduce((longest, current) => current.length > longest.length ? current : longest, '') ?? '';
                                if (id.length > 10) {
                                    const num = name.slice(name.indexOf(id) + id.length).match(/\d+/);
                                    if (validNums.has(+num)) saved_images.push(`${id}-${+num}`);
                                }
                            }
                            const length = saved_images.length;
                            BackgroundPorts.download_history_add_all(saved_images, ({progress, total, text}) => {
                                progressCallback(progress, total || length, text);
                            }).then(() => {
                                removeOverlay();
                                i.value = ''; // fix for double identical file inputs
                                void customPopup(`Successfully imported ${saved_images.length} files!`);
                            });
                        });
                        document.body.appendChild(i);
                    }
                },
                {
                    name: 'export_download_history',
                    type: 'button',
                    button: 'Export download history\nExports as {tweet id}-{media number}',
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }],
                    onclick: () => {
                        const {removeOverlay} = makeScreenOverlay("Exporting, please wait...");
                        GlobalBackground.download_history_export_text().then((r) => {
                            removeOverlay();
                            const url = URL.createObjectURL(new Blob([r], { type: 'application/octet-stream' }));
                            download(url, 'export.twitterimprovements');
                            URL.revokeObjectURL(url);
                        });
                    }
                },
                {
                    name: 'saved_image_count',
                    type: 'button',
                    button: 'Get saved media count',
                    dependsUpon: [{
                        id: 'download_history_enabled',
                        values: [true]
                    }],
                    onclick: () => {
                        const {removeOverlay} = makeScreenOverlay("Calculating, please wait...");
                        GlobalBackground.download_history_count().then((r) => {
                            removeOverlay();
                            void customPopup(`You have downloaded approximately ${r} unique media`);
                        });
                    }
                }
            ],
            'Extras': [
                {
                    name: 'bookmark_on_photo_page',
                    category: 'setting',
                    description: 'Show bookmark button on the enlarged photo page',
                    class: [PLATFORMS.DESKTOP_ONLY]
                },
                {
                    name: 'replace_tweet_urls',
                    category: 'setting',
                    description: "Replace URL's with their original URL's rather than the shortened ones"
                },
                {
                    name: 'replace_user_urls_with_media',
                    category: 'listeners',
                    description: "Navigate directly to user media pages when clicking profile URL's"
                },
                {
                    name: 'replace_user_urls_with_media_type',
                    category: 'listeners',
                    description: 'Media tab to navigate to',
                    type: 'choice',
                    choices: [
                        {name: 'Images', type: 'media?filter=photo'},
                        {name: 'Videos', type: 'media'},
                        {name: 'Livestreams', type: 'media?filter=live'}
                    ],
                    dependsUpon: [{
                        id: 'replace_user_urls_with_media',
                        values: [true]
                    }]
                },
                {
                    name: 'default_media_tab_mode',
                    category: 'listeners',
                    description: 'Default mode when clicking the Media tab on a user profile',
                    type: 'choice',
                    choices: [
                        {name: 'Default', type: ''},
                        {name: 'Video', type: 'media'},
                        {name: 'Image', type: 'media?filter=photo'},
                        {name: 'Livestreams', type: 'media?filter=live'}
                    ]
                },
                {
                    name: 'more_media_icon_visible',
                    category: 'style',
                    description: 'Make the "more media" icon on the media pages of user profiles stand out more'
                },
                {
                    name: 'dont_open_new_tab_from_chat',
                    category: 'listeners',
                    description: "Don't open a new tab when clicking links within the chat panel"
                },
                {
                    name: 'dont_open_keyboard_on_dm_return',
                    category: 'listeners',
                    description: "Do not open keyboard (prevent auto-focusing message box) when returning to a DM",
                    class: [PLATFORMS.MOBILE_ONLY]
                },
                {
                    name: 'fix_click_selection_bug',
                    category: 'listeners',
                    description: 'Fix the bug which causes twitter to refresh when clicking with text selected (may have unintended text selection bugs)',
                },
                {
                    name: 'use_download_progress',
                    category: 'download_preferences',
                    description: 'Show downloads on screen in queue, rather than auto downloading (Mobile exclusive)',
                    class: [PLATFORMS.MOBILE_ONLY]
                },
                {
                    name: 'hide_bottom_bar_completely',
                    category: 'setting',
                    description: 'Hide navigation bar completely when scrolling down',
                    class: [PLATFORMS.MOBILE_ONLY]
                },
                {
                    name: 'prevent_video_autoscroll',
                    category: 'setting',
                    description: 'Prevent the video player on mobile auto-scrolling when a video ends',
                    class: [PLATFORMS.MOBILE_ONLY]
                },
                {
                    name: 'button_haptics',
                    category: 'setting',
                    description: 'Enable extension button click haptics',
                    class: [PLATFORMS.MOBILE_ONLY]
                },
                {
                    name: 'scroll_to_top_button',
                    category: 'listeners',
                    description: 'Show a scroll to top button on the page whenever scrolling upwards'
                },
                {
                    name: 'performance_mode',
                    category: 'setting',
                    description: 'Performance mode: throttle UI updates (Makes custom elements pop in - not recommended unless you notice a severe performance hit from this extension)'
                },
                {
                    name: 'settings_background_effect',
                    category: 'setting',
                    description: 'Enable animated logo background on the settings page'
                },
                {
                    type: 'break'
                },
                {
                    name: 'reset_all_settings',
                    type: 'button',
                    button: 'Reset to DEFAULT settings (excluding download history)\nYou can reset single settings by right clicking them',
                    class: ['warning'],
                    onclick: () => {
                        customPopup('Are you sure you want to RESET this extensions settings?', true).then((result) => {
                            if (result) clearStorage().then(() => {
                                window.location.reload();
                            });
                        })
                    }
                }
            ],
            'Advanced': [
                {
                    name: 'export_settings_json',
                    type: 'button',
                    button: 'Export Settings',
                    onclick: () => {
                        getStorage().then((r) => {
                            if (r?.tmp) delete r?.tmp;
                            const url = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }));
                            download(url, 'twitterimprovements.json');
                            URL.revokeObjectURL(url);
                        })
                    }
                },
                {
                    name: 'import_settings_json',
                    type: 'button',
                    button: 'Import Settings\n(May not apply all settings if export is from a different version)',
                    onclick: () => {
                        document.getElementById('import_settings_json_input').click();
                    },
                    init: () => {
                        const i = document.createElement('input');
                        i.type = 'file';
                        i.id = 'import_settings_json_input';
                        i.hidden = true;
                        i.multiple = false;
                        i.accept = 'application/json';
                        i.addEventListener('change', () => {
                            const file = i.files[0];
                            if (!file) return;
                            file.text()
                                .then(async (r) => {
                                    i.value = ''; // fix for double identical file inputs
                                    const j = JSON.parse(r);
                                    if (j?.tmp) delete j?.tmp;
                                    // order important here
                                    await clearStorage();
                                    await setStorage(j);
                                })
                                .then(() => customPopup('Imported Settings'))
                                .catch((e) => customPopup(`Failed to parse JSON: ${e.toString()}`));
                        });
                        document.body.appendChild(i);
                    }
                },
                {
                    type: 'break'
                },
                {
                    name: 'export_download_history_binary',
                    type: 'button',
                    button: 'Export download history\n(Binary - for a smaller file size)',
                    onclick: () => {
                        const {removeOverlay} = makeScreenOverlay("Exporting, please wait...");
                        GlobalBackground.download_history_export_binary().then((res) => {
                            removeOverlay();
                            if (!res || res.error) {
                                void customPopup('Failed to export download history.');
                                return;
                            }
                            const bytes = decodeBytesFromIPC(res.data);
                            const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
                            download(url, 'export.twitterimprovements' + (res.gzipped ? 'gz2' : 'bin2'));
                            URL.revokeObjectURL(url);
                        });
                    }
                },
                {
                    type: 'break'
                },
                {
                    name: 'info',
                    category: 'logging',
                    description: 'Enable informational logging in the console',
                },
                {
                    name: 'error',
                    category: 'logging',
                    description: 'Enable error logging in the console',
                },
            ]
        },
        'Hidden Elements': {
            'Global': [
                {
                    name: 'hide_ads',
                    category: 'style',
                    description: 'Ads (promoted posts)',
                },
                {
                    name: 'hide_grok',
                    category: 'style',
                    description: 'Everything "Grok"',
                },
                {
                    name: 'hide_premium',
                    category: 'style',
                    description: '"Premium" button and additional Premium ads',
                },
                {
                    name: 'hide_post_reply_sections',
                    category: 'style',
                    description: '"Post" and "Reply" sections',
                },
                {
                    name: 'hide_subscribe_buttons',
                    category: 'style',
                    description: '"Subscribe" buttons',
                }
            ],
            'Tweets': [
                {
                    name: 'hide_tweet_view_count',
                    category: 'style',
                    description: 'View counts',
                },
                {
                    name: 'hide_tweet_share_button',
                    category: 'style',
                    description: 'Share button',
                },
                {
                    name: 'hide_replies_button_tweet',
                    category: 'style',
                    description: 'Replies button',
                },
                {
                    name: 'hide_retweet_button_tweet',
                    category: 'style',
                    description: 'Retweet button',
                },
                {
                    name: 'hide_like_button_tweet',
                    category: 'style',
                    description: 'Like button',
                },
                {
                    name: 'hide_bookmark_button_tweet',
                    category: 'style',
                    description: 'Bookmark button',
                },
                {
                    name: 'hide_discover_more',
                    category: 'style',
                    description: '"Discover more" section',
                }
            ],
            'Left Sidebar': [
                {
                    name: 'hide_notifications',
                    category: 'style',
                    description: '"Notifications" button',
                },
                {
                    name: 'hide_messages',
                    category: 'style',
                    description: '"Messages" button',
                },
                {
                    name: 'hide_chat',
                    category: 'style',
                    description: '"Chat" button'
                },
                {
                    name: 'hide_jobs',
                    category: 'style',
                    description: '"Jobs" button',
                },
                {
                    name: 'hide_lists',
                    category: 'style',
                    description: '"Lists" button',
                },
                {
                    name: 'hide_communities',
                    category: 'style',
                    description: '"Communities" button',
                },
                {
                    name: 'hide_connect_people',
                    category: 'style',
                    description: '"Follow" button',
                },
                {
                    name: 'hide_calls',
                    category: 'style',
                    description: '"Calls" button',
                },
                {
                    name: 'hide_money',
                    category: 'style',
                    description: '"Money" button',
                },
                {
                    name: 'hide_articles_sidebar',
                    category: 'style',
                    description: '"Articles" button',
                },
                {
                    name: 'hide_create_your_space',
                    category: 'style',
                    description: '"Create your space" button',
                },
                {
                    name: 'hide_post_button',
                    category: 'style',
                    description: '"Post" button',
                },
                {
                    name: 'hide_creator_studio',
                    category: 'style',
                    description: '"Creator Studio" button',
                },
                {
                    name: 'hide_follower_requests',
                    category: 'style',
                    description: '"Follower requests" button',
                },
                                {
                    name: 'hide_verified_orgs',
                    category: 'style',
                    description: '"Verified Orgs" button',
                },
                {
                    name: 'hide_ads_button',
                    category: 'style',
                    description: '"Ads" button',
                },
            ],
            'Right Sidebar': [
                {
                    name: 'hide_todays_news',
                    category: 'style',
                    description: "Today's News tab"
                },
                {
                    name: 'hide_whats_happening',
                    category: 'style',
                    description: "What's Happening tab",
                },
                {
                    name: 'hide_who_to_follow',
                    category: 'style',
                    description: 'Who To Follow tab',
                },
                {
                    name: 'hide_relevant_people',
                    category: 'style',
                    description: 'Relevant people tab',
                },
                {
                    name: 'hide_live_on_x',
                    category: 'style',
                    description: 'Live on X tab',
                },
                {
                    name: 'hide_sidebar_footer',
                    category: 'style',
                    description: 'Additional sidebar urls, under the search bar',
                }
            ],
        },
        'Downloading': {
            'Download Options': [
                {
                    name: 'save_directory',
                    category: 'download_preferences',
                    description: 'Relative file save directory (supports all filename templates, e.g. {username}, {dateTime})',
                    type: 'text',
                },
                {
                    name: 'save_as_prompt',
                    category: 'download_preferences',
                    description: 'Prompt to "Save As" when saving files with this extension',
                    type: 'choice',
                    choices: [{name: 'Follow browser setting', type: 'browser'}, {name: 'Don\'t prompt', type: 'off'}, {name: 'Prompt', type: 'on'}],
                },
                {
                    type: 'break',
                    class: [PLATFORMS.DESKTOP_ONLY] // hide this entire category
                },
                {
                    name: 'download_modifiers',
                    category: 'download_preferences',
                    description: 'Download Modifier Shortcuts',
                    type: 'downloadModifiers',
                },
            ],
            'Save file name': [
                {
                    name: 'save_format',
                    category: 'download_preferences',
                    description: 'File naming format (supports "/" for subfolders). Changing this might break image reversing! (Make sure to keep the Tweet ID present)',
                    type: 'quickPick',
                    quickPicks: [
                        ['username', 'USERNAME'], ['tweetId', 'TWEET ID'], ['tweetNum', 'IMAGE NUMBER'],
                        ['extension', 'FILE EXTENSION'],
                        ['mediaFilename', 'ORIGINAL MEDIA FILENAME (from media source url)'],
                        ['dateTime', 'DATETIME (Formatted as YYYY-MM-DD_HH-mm-ss)'],
                        ['dateTime:YYYY_YY-MM-DD-HH__mm+ss', 'DATETIME (Custom format - all available formats in quick pick)']
                    ],
                    post: (elem) => {
                        const inputWrap = document.createElement('div');
                        inputWrap.classList.add('inputWrap');
                        inputWrap.append(elem.querySelector('input'), document.createTextNode('.{extension}'));

                        elem.firstElementChild.after(document.createTextNode('You can use "/" to organize downloads into subfolders (e.g. {username}/[twitter]...)\nIf you want to keep saved image importing working, put the IMAGE NUMBER after TWEET ID, separating it by a character\nQuick Picks: '));
                        elem.appendChild(inputWrap);
                    }
                }
            ]
        },
        'Extras': {
            'Tweet Button Positions': [
                {
                    name: 'tweet_button_positions',
                    category: 'style',
                    description: 'Rearrange the button positions by dragging them to the desired positions. (Hidden buttons still affect placement)',
                    noDefaultListener: true,
                    type: 'quickPick',
                    quickPicks: [
                        ['replies', 'Reply'], ['retweets', 'Retweet'], ['likes', 'Likes'], ['views', 'Views'],
                        ['grok', 'Grok'], ['bookmark', 'Bookmark'], ['share', 'Share'], ['download', 'Download'], ['copy', 'Copy link']
                    ],
                    class: ['hidden'],
                    post: (elem) => {
                        const TWEET_BUTTON_META = {
                            replies: {
                                path: 'M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z',
                                count: '12',
                                hoverColor: '#1d9bf0',
                                isHidden: () => Boolean(GlobalSettings.style?.hide_replies_button_tweet),
                            },
                            retweets: {
                                path: 'M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z',
                                count: '48',
                                hoverColor: '#00ba7c',
                                isHidden: () => Boolean(GlobalSettings.style?.hide_retweet_button_tweet),
                            },
                            likes: {
                                path: 'M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z',
                                count: '320',
                                hoverColor: '#f91880',
                                isHidden: () => Boolean(GlobalSettings.style?.hide_like_button_tweet),
                            },
                            views: {
                                path: 'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z',
                                count: '5.4K',
                                hoverColor: '#1d9bf0',
                                isHidden: () => Boolean(GlobalSettings.style?.hide_tweet_view_count),
                            },
                            grok: {
                                path: 'm9.27 15.28 7.98-5.92c.39-.29.95-.18 1.13.27a6.6 6.6 0 0 1-1.4 7.2 6.5 6.5 0 0 1-7.15 1.42L7.1 19.5a9 9 0 0 0 13.95-9.41h.01c-.98-4.25.24-5.95 2.75-9.42L24 .43l-3.3 3.32v-.01zm-1.65 1.44c-2.79-2.68-2.3-6.83.07-9.22a6.6 6.6 0 0 1 7.17-1.43l2.7-1.26a8.95 8.95 0 0 0-11.58.97 9.1 9.1 0 0 0-1.96 9.8c1.02 2.5-.65 4.27-2.34 6.06-.6.63-1.2 1.26-1.68 1.93z',
                                hoverColor: '#e7e9ea',
                                isDisabled: () => Boolean(GlobalSettings.style?.hide_grok),
                            },
                            bookmark: {
                                path: 'M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z',
                                hoverColor: '#1d9bf0',
                                isHidden: () => Boolean(GlobalSettings.style?.hide_bookmark_button_tweet),
                            },
                            share: {
                                path: 'M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41l-3.3 3.3-1.41-1.42L12 2.59zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z',
                                hoverColor: '#1d9bf0',
                                isHidden: () => Boolean(GlobalSettings.style?.hide_tweet_share_button),
                            },
                            download: {
                                path: IconPaths.download,
                                hoverColor: '#1d9bf0',
                                isDisabled: () => GlobalSettings.setting?.inline_download_button === false,
                            },
                            copy: {
                                path: IconPaths.vx,
                                hoverColor: '#1d9bf0',
                                isDisabled: () => GlobalSettings.setting?.vx_button === false,
                            },
                        };

                        const quickPicks = elem.querySelector('.quickPicks');
                        quickPicks.classList.add('draggableWrapper', 'tweetPreviewBar');

                        for (const btn of quickPicks.querySelectorAll('button')) {
                            const key = btn.dataset.item;
                            const label = btn.textContent;
                            const meta = TWEET_BUTTON_META[key];
                            btn.classList.add('tweetPreviewBtn', meta?.count ? 'hasCount' : 'iconOnly');
                            btn.dataset.label = label;
                            btn.title = label;
                            btn.setAttribute('aria-label', label);
                            if (meta?.hoverColor) btn.style.setProperty('--btn-hover', meta.hoverColor);
                            btn.textContent = '';

                            if (meta?.path) {
                                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                                svg.setAttribute('viewBox', '0 0 24 24');
                                svg.setAttribute('aria-hidden', 'true');
                                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                                path.setAttribute('d', meta.path);
                                svg.appendChild(path);
                                btn.appendChild(svg);
                            }
                            if (meta?.count) {
                                const count = document.createElement('span');
                                count.classList.add('tweetPreviewCount');
                                count.textContent = meta.count;
                                btn.appendChild(count);
                            }
                        }

                        const grokHiddenNote = document.createElement('div');
                        grokHiddenNote.classList.add('tweetPreviewNote');
                        grokHiddenNote.textContent = 'Grok button is hidden because \'Everything "Grok"\' is enabled in Hidden Elements.';
                        grokHiddenNote.hidden = true;

                        const syncHiddenState = () => {
                            for (const btn of quickPicks.querySelectorAll('button.tweetPreviewBtn')) {
                                const meta = TWEET_BUTTON_META[btn.dataset.item];
                                const disabled = meta?.isDisabled ? meta.isDisabled() : false;
                                const hidden = !disabled && (meta?.isHidden ? meta.isHidden() : false);
                                btn.classList.toggle('isDisabled', disabled);
                                btn.classList.toggle('isHidden', hidden);
                                btn.title = hidden ? `${btn.dataset.label} (Hidden)` : btn.dataset.label;
                            }
                            grokHiddenNote.hidden = !Boolean(GlobalSettings.style?.hide_grok);
                        };

                        const preview = document.createElement('div');
                        preview.classList.add('tweetPreview');
                        const previewTop = document.createElement('div');
                        previewTop.classList.add('tweetPreviewTop');
                        const line1 = document.createElement('div');
                        line1.classList.add('tweetPreviewLine');
                        const line2 = document.createElement('div');
                        line2.classList.add('tweetPreviewLine', 'short');
                        previewTop.append(line1, line2);
                        quickPicks.before(preview);
                        preview.append(previewTop, quickPicks);
                        preview.after(grokHiddenNote);

                        elem.addEventListener('valueLoaded', () => {
                            // Parse into values
                            const result = elem.querySelector('input').value.match(/{([^}]+)}/g)?.map(match => match.replace(/[{}]/g, '')) ?? [];
                            if (!result.includes('grok')) {
                                const bookmarkIdx = result.indexOf('bookmark');
                                if (bookmarkIdx !== -1) result.splice(bookmarkIdx, 0, 'grok');
                                else result.push('grok');
                            }
                            for (let i = 0; i < result.length; ++i) {
                                const item = quickPicks.querySelector(`[data-item="${result[i]}"]`);
                                if (item) quickPicks.appendChild(item);
                            }
                            syncHiddenState();
                        });
                        GlobalSettings.onUpdate.addListener(syncHiddenState);

                        let dragged, draggedClone, xOffset, yOffset;
                        const input = elem.querySelector('input');
                        const moveEvent = (e) => {
                            if (dragged) {
                                e.preventDefault();
                                e.stopPropagation();
                                e.stopImmediatePropagation();

                                draggedClone.style.top = `${e.clientY - yOffset}px`;
                                draggedClone.style.left = `${e.clientX - xOffset}px`;

                                for (const target of document.elementsFromPoint(e.clientX, e.clientY)) {
                                    const targetBtn = target.closest('button.tweetPreviewBtn:not(.draggingClone)');
                                    if (targetBtn && targetBtn !== dragged) {
                                        const rect = targetBtn.getBoundingClientRect();
                                        targetBtn[e.clientX >= rect.left + (rect.width / 2) ? 'after' : 'before'](dragged);
                                        break;
                                    }
                                }
                            }
                        }
                        const upEvent = (e) => {
                            if (dragged) {
                                e.preventDefault();
                                e.stopPropagation();
                                e.stopImmediatePropagation();
                                window.removeEventListener('pointermove', moveEvent);
                                window.removeEventListener('pointerup', upEvent);
                                window.removeEventListener('pointercancel', upEvent);

                                dragged.classList.remove('dragging');
                                dragged = null;

                                draggedClone.remove();
                                draggedClone = null;

                                input.value = '';
                                input.value = Array.from(quickPicks.children).map((item) => `{${item.dataset.item}}`).join('');
                                input.dispatchEvent(changeEvent);
                            }
                        }
                        quickPicks.addEventListener('pointerdown', (e) => {
                            const btn = e.target.closest('button.tweetPreviewBtn');
                            if (btn) {
                                e.preventDefault();
                                dragged = btn;
                                const box = dragged.getBoundingClientRect();
                                yOffset = e.clientY - box.top;
                                xOffset = e.clientX - box.left;

                                draggedClone = dragged.cloneNode(true);
                                draggedClone.classList.add('draggingClone');
                                draggedClone.style.width = `${box.width}px`;
                                draggedClone.style.height = `${box.height}px`;
                                draggedClone.style.top = `${e.clientY - yOffset}px`;
                                draggedClone.style.left = `${e.clientX - xOffset}px`;
                                document.body.appendChild(draggedClone);

                                dragged.classList.add('dragging');

                                window.addEventListener('pointermove', moveEvent, {passive: false});
                                window.addEventListener('pointerup', upEvent, {once: true});
                                window.addEventListener('pointercancel', upEvent, {once: true});
                            }
                        });
                    }
                }
            ],
            'Hidden Extension Notifications': [
                {
                    name: 'save_media',
                    category: 'hidden_extension_notifications',
                    description: 'Saving image',
                },
                {
                    name: 'save_media_duplicate',
                    category: 'hidden_extension_notifications',
                    description: 'Saving image duplicate',
                },
                {
                    name: 'history_remove',
                    category: 'hidden_extension_notifications',
                    description: 'Removing from history',
                },
                {
                    name: 'history_add',
                    category: 'hidden_extension_notifications',
                    description: 'Adding to history',
                },
                {
                    name: 'copied_url',
                    category: 'hidden_extension_notifications',
                    description: 'URL Copy',
                }
            ],
        },
    }

    const valuesToUpdate = [];
    const typeMap = {
        choice: (e) => {
            const [outer, select] = get_generic_setting(e, 'select');
            for (const opt of e.choices) {
                const o = document.createElement('option');
                o.setAttribute('value', opt.type);
                o.textContent = opt.name;
                select.appendChild(o);
            }
            e.valueProperty = 'value';
            valuesToUpdate.push(e);
            select.addEventListener('change', update_value);
            return outer;
        },
        text: (e) => {
            const [outer, input] = get_generic_setting(e, 'input');
            input.type = "text";
            valuesToUpdate.push(e);
            e.valueProperty = 'value';
            input.addEventListener('change', update_value);
            return outer;
        },
        button: (e) => {
            const [outer, button] = get_generic_setting(e, 'button');
            outer.dataset.noDefault = '';
            button.textContent = e.button;
            button.addEventListener('click', e.onclick);
            return outer;
        },
        checkbox: (e) => {
            const [outer, checkbox] = get_generic_setting(e, 'input', true);
            checkbox.setAttribute('type', 'checkbox');
            valuesToUpdate.push(e);
            e.valueProperty = 'checked';
            checkbox.addEventListener('change', update_value);
            return outer;
        },
        number: (e) => {
            const [outer, input] = get_generic_setting(e, 'input');
            input.type = 'number';
            valuesToUpdate.push(e);
            e.valueProperty = 'value';
            input.addEventListener('change', async (ev) => {
                const currentTarget = ev.currentTarget;
                if (await GlobalBackground.validate_setting(e.category, e.name, input.value)) update_value(ev, currentTarget);
                else input.value = GlobalDefaults[e.category][e.name].default;
            });
            return outer;
        },
        quickPick: (e) => {
            const outer = typeMap.text(e);
            outer.classList.add('quickPicksWrapper');

            const quickPicks = document.createElement('div');
            quickPicks.classList.add('quickPicks');
            for (const [item, name] of e.quickPicks) {
                const btn = document.createElement('button');
                btn.textContent = name;
                btn.dataset.item = item;
                quickPicks.appendChild(btn);
            }

            if (!e.noDefaultListener) {
                const input = outer.querySelector('input');
                quickPicks.addEventListener('click', (e) => {
                    const btn = e.target.closest('button');
                    if (btn) {
                        input.value += `{${btn.dataset.item}}`;
                        input.dispatchEvent(changeEvent);
                    }
                });
            }

            outer.firstElementChild.after(quickPicks);
            return outer;
        },
        break: (e) => {
            const elem = document.createElement('br');
            const break_id = elem.id = `br-id-${br_id++}`;
            if (e.class) elem.classList.add(...e.class);
            if (e.dependsUpon) {
                dependency_style_text += `${e.dependsUpon.map(({id, values}) => `body:has([id="${id}"]${values.map(v => `:not([value="${v}"])`).join('')}) [id=${break_id}]`).join(',')}{display:none!important}`;
            }
            return elem;
        },
        downloadModifiers: (e) => {
            const outer = document.createElement('div');
            outer.classList.add('downloadModifiersWrapper');
            outer.properties = e;
            outer.dataset.setting = '';

            const label = document.createElement('label');
            label.textContent = e.description || '';
            label.classList.add('downloadModifiersTitle');

            const hint = document.createElement('div');
            hint.classList.add('downloadModifiersHint');
            hint.textContent = 'Hold a shortcut while clicking a download button to override options or immediately download all media in a tweet. More specific combos take priority; keys are tracked passively so X/Twitter hotkeys continue working normally.';

            const container = document.createElement('div');
            container.id = e.name;
            container.classList.add('downloadModifiersContainer');
            container.value = [];

            const list = document.createElement('div');
            list.classList.add('downloadModifiersList');

            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.classList.add('downloadModifiersAddBtn');
            addBtn.textContent = '+ Add Modifier Shortcut';

            container.append(list, addBtn);
            outer.append(label, hint, container);

            e.element = outer;
            e.valueElement = container;
            e.valueProperty = 'value';
            valuesToUpdate.push(e);
            container.addEventListener('change', update_value);

            let currentRules = [];
            let stopActiveRecording = null;

            const cloneRules = (rules) => (Array.isArray(rules) ? rules : []).map((r) => ({
                keys: DownloadModifiers.normalizeCombo(r?.keys ?? []),
                save_directory: typeof r?.save_directory === 'string' ? r.save_directory : '',
                save_as_prompt: ['inherit', 'browser', 'off', 'on'].includes(r?.save_as_prompt) ? r.save_as_prompt : 'inherit',
                download_all: Boolean(r?.download_all),
            }));

            const commit = () => {
                const cloned = cloneRules(currentRules);
                currentRules = cloned;
                container.value = cloned;
                container.dispatchEvent(changeEvent);
                setSettingsPaneHeight?.();
            };

            const render = (rules, force = false) => {
                const next = cloneRules(rules);
                if (!force && JSON.stringify(next) === JSON.stringify(currentRules) && list.childElementCount === next.length) {
                    return;
                }
                if (stopActiveRecording) {
                    stopActiveRecording();
                    stopActiveRecording = null;
                }
                currentRules = next;
                container.value = next;
                list.textContent = '';

                const seenCombos = new Set();

                currentRules.forEach((rule, idx) => {
                    const card = document.createElement('div');
                    card.classList.add('modifierRuleCard');

                    // Header: keybind button + priority/delete controls
                    const headerRow = document.createElement('div');
                    headerRow.classList.add('modifierRuleHeader');

                    const keyBtn = document.createElement('button');
                    keyBtn.type = 'button';
                    keyBtn.classList.add('modifierKeyButton');
                    const updateKeyBtnText = (keys = rule.keys) => {
                        const formatted = DownloadModifiers.formatCombo(keys);
                        keyBtn.textContent = formatted || 'Click to record shortcut...';
                        keyBtn.classList.toggle('unset', !formatted);
                    };
                    updateKeyBtnText();

                    keyBtn.addEventListener('click', () => {
                        if (stopActiveRecording) {
                            stopActiveRecording();
                            stopActiveRecording = null;
                        }

                        const recorded = new Set();
                        const held = new Set();
                        keyBtn.classList.add('recording');
                        keyBtn.classList.remove('unset');
                        keyBtn.textContent = 'Press keys... (Esc to cancel)';

                        const finish = (save) => {
                            window.removeEventListener('keydown', onKeyDown, true);
                            window.removeEventListener('keyup', onKeyUp, true);
                            window.removeEventListener('pointerdown', onOutsidePointer, true);
                            window.removeEventListener('blur', onBlur);
                            keyBtn.classList.remove('recording');
                            stopActiveRecording = null;

                            if (save && recorded.size > 0) {
                                rule.keys = DownloadModifiers.normalizeCombo(recorded);
                                commit();
                                render(currentRules, true);
                            } else {
                                updateKeyBtnText();
                            }
                        };

                        const onKeyDown = (ev) => {
                            ev.preventDefault();
                            ev.stopPropagation();
                            if (ev.code === 'Escape' && held.size === 0 && recorded.size === 0) {
                                finish(false);
                                return;
                            }
                            const k = DownloadModifiers.normalizeKey(ev);
                            if (!k) return;
                            held.add(k);
                            recorded.add(k);
                            keyBtn.textContent = `${DownloadModifiers.formatCombo(recorded)}...`;
                        };

                        const onKeyUp = (ev) => {
                            ev.preventDefault();
                            ev.stopPropagation();
                            const k = DownloadModifiers.normalizeKey(ev);
                            if (k) held.delete(k);
                            if (held.size === 0 && recorded.size > 0) {
                                finish(true);
                            }
                        };

                        const onOutsidePointer = (ev) => {
                            if (ev.target !== keyBtn) finish(false);
                        };

                        const onBlur = () => finish(false);

                        stopActiveRecording = () => finish(false);
                        window.addEventListener('keydown', onKeyDown, true);
                        window.addEventListener('keyup', onKeyUp, true);
                        window.addEventListener('pointerdown', onOutsidePointer, true);
                        window.addEventListener('blur', onBlur);
                    });

                    const actions = document.createElement('div');
                    actions.classList.add('modifierRuleActions');

                    const upBtn = document.createElement('button');
                    upBtn.type = 'button';
                    upBtn.classList.add('modifierIconBtn');
                    upBtn.textContent = '↑';
                    upBtn.title = 'Move up (higher priority)';
                    upBtn.disabled = idx === 0;
                    upBtn.addEventListener('click', () => {
                        if (idx <= 0) return;
                        [currentRules[idx - 1], currentRules[idx]] = [currentRules[idx], currentRules[idx - 1]];
                        commit();
                        render(currentRules, true);
                    });

                    const downBtn = document.createElement('button');
                    downBtn.type = 'button';
                    downBtn.classList.add('modifierIconBtn');
                    downBtn.textContent = '↓';
                    downBtn.title = 'Move down (lower priority)';
                    downBtn.disabled = idx === currentRules.length - 1;
                    downBtn.addEventListener('click', () => {
                        if (idx >= currentRules.length - 1) return;
                        [currentRules[idx + 1], currentRules[idx]] = [currentRules[idx], currentRules[idx + 1]];
                        commit();
                        render(currentRules, true);
                    });

                    const removeBtn = document.createElement('button');
                    removeBtn.type = 'button';
                    removeBtn.classList.add('modifierIconBtn', 'modifierDeleteBtn');
                    removeBtn.textContent = '✕';
                    removeBtn.title = 'Delete modifier';
                    removeBtn.addEventListener('click', () => {
                        currentRules.splice(idx, 1);
                        commit();
                        render(currentRules, true);
                    });

                    actions.append(upBtn, downBtn, removeBtn);
                    headerRow.append(keyBtn, actions);
                    card.appendChild(headerRow);

                    // Conflict / duplicate warnings
                    const comboKey = rule.keys.join('+');
                    const isDuplicate = comboKey.length > 0 && seenCombos.has(comboKey);
                    if (comboKey.length > 0) seenCombos.add(comboKey);
                    const twitterConflict = DownloadModifiers.getTwitterHotkeyConflict(rule.keys);

                    if (isDuplicate || twitterConflict) {
                        const warn = document.createElement('div');
                        warn.classList.add('modifierConflictWarning');
                        const msgs = [];
                        if (isDuplicate) {
                            msgs.push('Duplicate shortcut: an earlier rule with this combo will take priority.');
                        }
                        if (twitterConflict) {
                            msgs.push(`Note: ${twitterConflict} is a built-in X/Twitter shortcut. Pair with Ctrl/Alt/Shift or pick another key to avoid triggering it while holding.`);
                        }
                        warn.textContent = `⚠️ ${msgs.join(' ')}`;
                        card.appendChild(warn);
                    }

                    // Fields
                    const fields = document.createElement('div');
                    fields.classList.add('modifierRuleFields');

                    // Relative save directory
                    const dirRow = document.createElement('div');
                    dirRow.classList.add('modifierFieldRow');
                    const dirLabel = document.createElement('label');
                    dirLabel.textContent = 'Save directory:';
                    const dirInput = document.createElement('input');
                    dirInput.type = 'text';
                    dirInput.placeholder = 'Use default (or "/" for root)';
                    dirInput.value = rule.save_directory;
                    dirInput.addEventListener('change', () => {
                        rule.save_directory = dirInput.value;
                        commit();
                    });
                    dirRow.append(dirLabel, dirInput);

                    // Save As prompt
                    const promptRow = document.createElement('div');
                    promptRow.classList.add('modifierFieldRow');
                    const promptLabel = document.createElement('label');
                    promptLabel.textContent = '"Save As" prompt:';
                    const promptSelect = document.createElement('select');
                    for (const [val, text] of [
                        ['inherit', 'Use default'],
                        ['browser', 'Follow browser setting'],
                        ['off', "Don't prompt"],
                        ['on', 'Prompt'],
                    ]) {
                        const opt = document.createElement('option');
                        opt.value = val;
                        opt.textContent = text;
                        promptSelect.appendChild(opt);
                    }
                    promptSelect.value = rule.save_as_prompt;
                    promptSelect.addEventListener('change', () => {
                        rule.save_as_prompt = promptSelect.value;
                        commit();
                    });
                    promptRow.append(promptLabel, promptSelect);

                    // Download All toggle
                    const allRow = document.createElement('label');
                    allRow.classList.add('modifierCheckboxRow');
                    const allCheck = document.createElement('input');
                    allCheck.type = 'checkbox';
                    allCheck.checked = rule.download_all;
                    allCheck.addEventListener('change', () => {
                        rule.download_all = allCheck.checked;
                        commit();
                    });
                    const allText = document.createElement('span');
                    allText.textContent = 'Download all media in tweet (skip picker)';
                    allRow.append(allCheck, allText);

                    fields.append(dirRow, promptRow, allRow);
                    card.appendChild(fields);
                    list.appendChild(card);
                });

                setSettingsPaneHeight?.();
            };

            addBtn.addEventListener('click', () => {
                currentRules.push({
                    keys: [],
                    save_directory: '',
                    save_as_prompt: 'inherit',
                    download_all: false,
                });
                commit();
                render(currentRules, true);
                const lastKeyBtn = list.lastElementChild?.querySelector('.modifierKeyButton');
                lastKeyBtn?.click();
            });

            outer.addEventListener('valueLoaded', () => {
                render(Array.isArray(container.value) ? container.value : []);
            });

            return outer;
        }
    }

    const SECTION_REGIONS = {
        'Tweets': 'tweet-bottom',
        'Left Sidebar': 'left',
        'Right Sidebar': 'right',
    };

    for (const category in options) {
        const cat = document.createElement('div'), pane = document.createElement('div');
        cat.textContent = pane.dataset.pane = cat.dataset.pane = category;

        const opt = options[category];
        for (const section in opt) {
            const outer = document.createElement('div');
            if (section.length > 0) {
                const h = document.createElement('h3');
                h.textContent = section;
                const region = SECTION_REGIONS[section];
                if (region) {
                    h.classList.add('hasRegionMini');
                    const mini = document.createElement('span');
                    mini.classList.add('regionMini');
                    mini.setAttribute('aria-hidden', 'true');
                    if (region === 'tweet-bottom') {
                        mini.classList.add('tweetMini');
                        const top = document.createElement('span');
                        top.classList.add('tweetMiniTop');
                        const line1 = document.createElement('span');
                        line1.classList.add('tweetMiniLine');
                        const line2 = document.createElement('span');
                        line2.classList.add('tweetMiniLine', 'short');
                        top.append(line1, line2);
                        const bottom = document.createElement('span');
                        bottom.classList.add('tweetMiniBottom');
                        mini.append(top, bottom);
                    } else {
                        for (const col of ['left', 'center', 'right']) {
                            const seg = document.createElement('span');
                            seg.classList.add('regionCol', col);
                            if (col === region) seg.classList.add('active');
                            mini.appendChild(seg);
                        }
                    }
                    h.appendChild(mini);
                }
                outer.appendChild(h);
            }
            for (const inner in opt[section]) outer.appendChild(create(opt[section][inner]));
            pane.appendChild(outer);
        }

        header.appendChild(cat);
        panes.appendChild(pane);
    }

    // Now that the building is done, append to the page
    document.getElementById('settings').replaceWith(settingsElem);

    Promise.all([GlobalDefaults.onReady.promise, GlobalSettings.onReady.promise])
        .then(() => {
            const Settings = GlobalSettings;
        for (const e of valuesToUpdate) {
            const value = Settings[e.category][e.name];
            if (value == null) void customPopup(`Warning: Value is ${value} for ${e.name} in ${e.category}`);
            if (e.valueElement) e.valueElement.setAttribute('value', e.valueElement.checked = e.valueElement.value = value);
            e.element?.dispatchEvent(valueLoadedEvent);
        }
        valuesToUpdate.length = 0;

        const style = document.createElement('style');
        style.textContent = dependency_style_text;
        dependency_style_text = "";
        document.head.appendChild(style);

        // icon switching
        let counter = 0, altSet = GlobalSettings.extension_icon.custom;

        const setIcon = () => document.querySelector('link[rel="icon"]').href = (altSet) ? '../icons/alt/icon.svg' : '../icons/icon.svg';
        setIcon();
        document.getElementById('madeText').addEventListener('click', () => {
            if (++counter >= 5) {
                counter = 0;
                void setStorage({extension_icon: {custom: !altSet}});
                altSet = !altSet;
                setIcon();
            }
        });
    });

    let setSettingsPaneHeight;

    { // Settings panes scrolling
        let lastPane;

        panes.scrollLeft = 0;
        header.firstElementChild.classList.add('selected');
        header.addEventListener('click', (e) => {
            const t = e.target.closest('div[data-pane]');
            if (t) window.location.hash = t.dataset.pane;
        });

        pageWrapper.addEventListener('wheel', (e) => {
            if (e.shiftKey) {
                e.preventDefault();
                changePane(e.deltaY > 0);
            }
        }, {passive: false});
        function changePane(next) {
            const currPane = header.querySelector('.selected');
            const nextPane = next ? currPane.nextElementSibling : currPane.previousElementSibling;
            if (nextPane) window.location.hash = nextPane.dataset.pane;
        }

        const hashchangeHandler = (_, instant) => {
            const hash = decodeURIComponent(window.location.hash.substring(1)) || 'Settings';
            if (Object.hasOwn(options, hash)) {
                lastPane = hash;
                header.querySelector('.selected')?.classList.remove('selected');
                header.querySelector(`div[data-pane="${hash}"]`).classList.add('selected');
                if (instant === true) panes.style.scrollBehavior = 'auto';
                scrollToLastPane(instant);
                if (instant === true) panes.style.removeProperty('scroll-behavior');
                setHeight();
            }
        }
        panes.firstElementChild.classList.add('focused');
        hashchangeHandler(null, true);
        window.addEventListener('hashchange', hashchangeHandler);

        function scrollToLastPane(instant) {
            const p = panes.querySelector(`div[data-pane="${lastPane}"]`);
            if (p) {
                for (const f of panes.querySelectorAll('.focused')) f.classList.remove('focused');
                p.classList.add('focused');
                panes.scroll({left: p.offsetLeft, behavior: (instant) ? 'instant' : 'smooth'});
            }
        }

        function updatePaneOpacities() {
            const screenCenter = window.innerWidth / 2;

            for (const pane of panes.children) {
                const {left, width} = pane.getBoundingClientRect();
                const distanceFromCenter = Math.abs(screenCenter - (left + (width / 2)));
                pane.style.opacity = Math.max(0.0, 1 - (distanceFromCenter / (window.innerWidth * 0.7)));
            }
        }

        const arr = Array.from(panes.children);
        function getClosestPaneToCenter() {
            const screenCenter = window.innerWidth / 2;

            return arr.reduce((closest, pane) => {
                const rect = pane.getBoundingClientRect();
                const paneCenter = rect.left + (rect.width / 2);
                const distance = Math.abs(screenCenter - paneCenter);

                return (distance < closest.distance)
                    ? { element: pane, distance: distance }
                    : closest;
            }, { element: null, distance: Infinity }).element;
        }

        panes.addEventListener('scroll', () => {
            requestAnimationFrame(updatePaneOpacities);
        }, { passive: true });

        panes.addEventListener('scrollend', () => {
            const finalPane = getClosestPaneToCenter();
            if (finalPane && (window.location.hash !== finalPane.dataset.pane)) {
                window.location.hash = finalPane.dataset.pane;
            }
        });

        function setHeight() {
            const currPane = panes.querySelector(`div[data-pane="${header.querySelector('.selected').dataset.pane}"]`)
            panes.style.height = `${currPane.lastElementChild.getBoundingClientRect().bottom - currPane.getBoundingClientRect().top + 20}px`;
        }
        setSettingsPaneHeight = setHeight;

        const setHeightDelay = ()=>  setTimeout(setHeight, 200);
        const scrollLastPaneDelay = () => setTimeout(scrollToLastPane, 200);
        setHeight();
        setHeightDelay(); // Fix initial install height
        updatePaneOpacities();

        window.addEventListener('resize', scrollLastPaneDelay);
        window.addEventListener('resize', setHeightDelay);
    }

    { // Resetting single settings to defaults
        panes.addEventListener('contextmenu', (e) => {
            const setting = e.target.closest('[data-setting]');
            if (setting && setting.dataset?.noDefault !== '') {
                e.preventDefault();

                setting.classList.add('highlighted');
                window.dispatchEvent(resizeEvent);

                const outer = document.createElement('div'),
                    d = document.createElement('button');
                outer.classList.add('fullscreenOverlay');
                d.textContent = 'Reset this setting to its default';
                d.classList.add('contextmenu');
                d.style.top = `${e.clientY}px`;
                d.style.left = `${e.clientX}px`;

                outer.addEventListener('click', (ev) => {
                    if (!ev.target.closest('.contextmenu')) {
                        outer.remove();
                        setting.classList.remove('highlighted');
                        window.dispatchEvent(resizeEvent);
                    }
                });

                d.addEventListener('click', () => {
                    /** @type {option} */
                    const props = setting.properties;
                    props.valueElement.setAttribute('value', props.valueElement.checked = props.valueElement.value = GlobalDefaults[props.category][props.name].default);
                    props.element.dispatchEvent(valueLoadedEvent);
                    props.valueElement.dispatchEvent(changeEvent);
                    outer.click();
                });

                outer.appendChild(d);
                document.body.appendChild(outer);
            }
        });
    }

    function create(elem) {
        elem.init?.();
        const m = typeMap[elem.type ?? 'checkbox'](elem);
        elem.post?.(m);
        return m;
    }

    /**
     * @param {option} e
     * @param {string} element
     * @param {boolean} flipOrder
     * @returns {[HTMLDivElement, HTMLElement]}
     */
    function get_generic_setting(e, element, flipOrder) {
        const outer = document.createElement('div');
        const label = document.createElement('label');
        const elem = document.createElement(element);

        outer.properties = e;
        outer.dataset.setting = '';
        e.element = outer;
        e.valueElement = elem;
        label.textContent = e.description || '';
        label.htmlFor = e.name;
        elem.id = e.name;
        if (e.class) elem.classList.add(...e.class);
        if (e.attributes) {
            const attrs = e.attributes;
            for (const attribute in attrs) {
                const attr = attrs[attribute];
                if (typeof attr === 'boolean') elem[attr ? 'setAttribute' : 'removeAttribute'](attribute, '');
                else elem.setAttribute(attribute, attr);
            }
        }
        if (e.dependsUpon) {
            dependency_style_text += `${e.dependsUpon.map(({id, values}) => `body:has([id="${id}"]${values.map(v => `:not([value="${v}"])`).join('')}) div:has(> [id=${e.name}])`).join(',')}{display:none!important}`;
        }
        if (flipOrder) outer.append(elem, label);
        else outer.append(label, elem);
        return [outer, elem];
    }

    /** @param {Event} ev
     *  @param {HTMLInputElement} [currentTarget]
     */
    function update_value(ev, currentTarget) {
        window.dispatchEvent(resizeEvent);
        const obj = (ev.currentTarget || currentTarget).closest('[data-setting]').properties;
        getStorage([obj.category]).then((r) => {
            if (r[obj.category] == null) r[obj.category] = {};
            r[obj.category][obj.name] = obj.valueElement[obj.valueProperty];
            void setStorage(r);
        });
    }

    GlobalSettings.onUpdate.addListener((changes) => {
        for (const k in changes) {
            const keySettings = GlobalSettings[k];
            for (const key in keySettings) {
                const elem = document.getElementById(key);
                if (!elem) {
                    console.error(`Cant find elemement with id ${key} to update!`);
                    continue;
                }
                elem.setAttribute('value', elem.checked = elem.value = keySettings[key]);
                elem.closest('[data-setting]').properties.element.dispatchEvent(valueLoadedEvent);
            }
        }
        setSettingsPaneHeight();
    });

    function setStorage(data) {
        return extension.storage.local.set(data); // potentially add little saved message with .then
    }

    function clearStorage() {
        return extension.storage.local.clear();
    }

    function getStorage(data) {
        return extension.storage.local.get(data);
    }

    /**
     * Checks whether a buffer contains valid ASCII "{tweetId}-{index}" text export data.
     * @param {Uint8Array} bytes
     * @returns {boolean}
     */
    function isTextHistoryBuffer(bytes) {
        const len = bytes.length;
        let i = (len >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) ? 3 : 0;
        let hasDigit = false;
        let hasDash = false;
        for (; i < len; ++i) {
            const b = bytes[i];
            if (b >= 48 && b <= 57) {
                hasDigit = true;
            } else if (b === 45) {
                hasDash = true;
            } else if (b !== 32 && b !== 9 && b !== 10 && b !== 13) {
                return false;
            }
        }
        return !hasDigit || hasDash;
    }

    /**
     * Checks whether a buffer matches legacy v1 binary layout (9-byte tweetId + index records).
     * @param {Uint8Array} bytes
     * @returns {boolean}
     */
    function isV1BinaryBuffer(bytes) {
        const recSize = HISTORY_FORMAT.V1_RECORD_SIZE;
        if (bytes.length === 0 || (bytes.length % recSize) !== 0) return false;
        const maxIndex = HISTORY_FORMAT.MAX_MEDIA_INDEX;
        for (let offset = 8; offset < bytes.length; offset += recSize) {
            const num = bytes[offset];
            if (num < 1 || num > maxIndex) return false;
        }
        return true;
    }

    /**
     * Reads an exported download history file and detects its format from magic bytes/content.
     * @param {File} file
     * @returns {Promise<{format: 'empty' | 'v2' | 'v1' | 'text', bytes: Uint8Array, total: number}>}
     */
    async function parseHistoryImportFile(file) {
        const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
        const isGzip = head.length >= 2 && head[0] === HISTORY_FORMAT.GZIP_MAGIC_0 && head[1] === HISTORY_FORMAT.GZIP_MAGIC_1;

        let buffer;
        if (isGzip) {
            if (!('DecompressionStream' in window)) {
                throw new Error('Failed to import! File is compressed but no decompression available.');
            }
            try {
                buffer = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
            } catch {
                throw new Error('Failed to import! Bad file.');
            }
        } else {
            buffer = await file.arrayBuffer();
        }

        const bytes = new Uint8Array(buffer);
        if (bytes.length === 0) return { format: 'empty', bytes, total: 0 };

        if (hasHistoryMagic(bytes)) {
            const view = new DataView(buffer);
            const version = view.getUint16(6, true);
            if (version !== HISTORY_FORMAT.VERSION) {
                throw new Error(`Failed to import! Unsupported file version (${version}).`);
            }
            const payloadLen = bytes.length - HISTORY_FORMAT.HEADER_SIZE;
            if ((payloadLen % HISTORY_FORMAT.V2_RECORD_SIZE) !== 0) {
                throw new Error('Failed to import! Bad file.');
            }
            return { format: 'v2', bytes, total: payloadLen / HISTORY_FORMAT.V2_RECORD_SIZE };
        }

        if (isTextHistoryBuffer(bytes)) {
            return { format: 'text', bytes, total: 0 };
        }

        if (isV1BinaryBuffer(bytes)) {
            return { format: 'v1', bytes, total: bytes.length / HISTORY_FORMAT.V1_RECORD_SIZE };
        }

        throw new Error('Failed to import! Bad file.');
    }

    function download(url, filename) {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
    }

    /**
     * @param {string} text
     * @param {boolean} [choice]
     * @returns {Promise<boolean>}
     */
    function customPopup(text, choice) {
        const outer = document.createElement('div'),
            notifOuter = document.createElement('div'),
            notifInner = document.createElement('div'),
            buttonContainer = document.createElement('div');
        outer.classList.add('fullscreenOverlay');
        notifOuter.classList.add('notifOuter');
        notifInner.textContent = text;

        const btn = document.createElement('button');
        btn.dataset.type = 'yes';
        btn.textContent = "Ok";
        buttonContainer.appendChild(btn);

        if (choice) {
            const btn2 = document.createElement('button');
            btn2.dataset.type = 'no';
            btn2.textContent = "Cancel";
            buttonContainer.firstElementChild.before(btn2);
        }

        outer.appendChild(notifOuter);
        notifOuter.append(notifInner, buttonContainer);
        document.body.appendChild(outer);
        const wheelListener = (e) => e.preventDefault();
        window.addEventListener('wheel', wheelListener, { passive: false });

        return new Promise((resolve) => {
            buttonContainer.addEventListener('click', (e) => {
                const btn = e.target.closest('button');
                if (btn) {
                    window.removeEventListener('wheel', wheelListener);
                    resolve(btn.dataset.type === 'yes');
                    outer.remove();
                }
            });
            outer.addEventListener('click', (ev) => {
                if (!ev.target.closest('.notifOuter')) {
                    window.removeEventListener('wheel', wheelListener);
                    resolve(false);
                    outer.remove();
                }
            });
        });
    }
})();