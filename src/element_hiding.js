(() => {
    'use strict';

    const HideType = {
        DISPLAY: '{display:none!important;}',
        UNSET_DISPLAY: '{display:initial!important;}',
        VISIBILITY: '{visibility:hidden!important;pointer-events:none!important;}',
        ONE_WIDTH: '{max-width:1px!important;min-width:1px!important;width:1px!important;opacity:0!important;pointer-events:none!important;}'
    };

    // Old UI: #react-root <selector>
    // New UI (xweb): body:not(:has(#react-root)) <selector>
    const XWEB = 'body:not(:has(#react-root))';
    const XWEB_SIDEBAR_SECTIONS = `${XWEB} main + aside > div > div > section`;
    const XWEB_SIDEBAR_CONTENTS = `${XWEB} main + aside > div > div`;
    const XWEB_MOBILE_NAV_ITEMS = `${XWEB} nav:has(> div > a[href="/home"], > div svg:is([data-icon="icon-home"], [data-icon="icon-home-fill"])) > div`;

    // Naming dependent on style
    const SelectorMap = {
        hide_notifications: {s: [
            'a[href="/notifications"]',
            `${XWEB_MOBILE_NAV_ITEMS}:has(> a[href="/notifications"])`
        ], st: HideType.DISPLAY},
        hide_messages: {s: ['a[href="/messages"]'], st: HideType.DISPLAY},
        hide_chat: {s: [
            'a[href="/i/chat"]',
            `${XWEB_MOBILE_NAV_ITEMS}:has(> a[href="/i/chat"])`,
            `${XWEB} [data-slot="xds-dock-window"]:has(> [data-slot="xds-dock-launcher"] [data-icon="icon-chat"])`
        ], st: HideType.DISPLAY},
        hide_grok: {s: [
            'a[href="/i/grok"]',
            `${XWEB_MOBILE_NAV_ITEMS}:has(> a[href="/i/grok"])`,
            'a[href^="/i/imagine"]',
            'a[href^="https://grok.com/imagine"]',
            'a[href^="/i/grok-redirect"]',
            // old UI
            '#react-root button[aria-label="Grok actions"]',
            '#react-root [role="group"] > div:has(> div > button[aria-label="Grok actions"])',
            '#react-root div:has(> div[data-testid^="followups_"] + nav > div > div[data-testid="ScrollSnap-SwipeableList"])',
            '#react-root button[aria-label="Enhance your post with Grok"]',
            '#react-root button[aria-label="Profile Summary"]',
            '#react-root div.css-175oi2r.r-1777fci.r-1wzrnnt',
            '#react-root div[data-testid="GrokDrawer"]',
            '#react-root div.css-g5y9jx.r-1777fci.r-1wzrnnt:has(> button)',
            '#react-root [data-testid=toolBar] [role=presentation]:has(> div > div > button[data-testid=grokImgGen])',
            // xweb
            `${XWEB} button:has([data-icon="icon-logo-grok"])`,
            `${XWEB} [data-slot="xds-dock"] > [data-slot="xds-dock-window"]:has(> [data-slot="xds-dock-launcher"] [data-icon="icon-logo-grok"])`,
            `${XWEB} a[data-slot="xds-button"][href^="https://grok.com/imagine"]`
        ], st: HideType.DISPLAY},
        hide_jobs: {s: ['a[href="/jobs"]'], st: HideType.DISPLAY},
        hide_lists: {s: ['a[href$="/lists"]'], st: HideType.DISPLAY},
        hide_communities: {s: ['a[href$="/communities"]'], st: HideType.DISPLAY},
        hide_connect_people: {s: ['a[href="/i/connect_people"]'], st: HideType.DISPLAY},
        hide_calls: {s: ['a[href="/i/calls"]'], st: HideType.DISPLAY},
        hide_money: {s: [
            'a[href="/i/money"]',
            '#react-root button[data-testid="ownProfilePaymentsButton"]',
            // xweb
            `${XWEB} main a[href^="/i/money/pay"]`,
            `${XWEB} button[data-slot="xds-button"]:has(svg[data-icon="icon-xmoney"])`
        ], st: HideType.DISPLAY},
        hide_premium: {s: [
            'a[href="/i/premium_sign_up"]',
            'a[href^="/i/premium_sign_up"]',
            'a[href^="/i/premium-business"]',
            // old UI
            '#react-root aside[aria-label*="Premium"]',
            '#react-root div:has(> * > aside[aria-label*="Premium"])',
            '#react-root div:has(> * > aside[aria-label="Ending today!"])',
            '#react-root div:has(> div > div[data-testid="super-upsell-UpsellCardRenderProperties"])',
            // xweb
            `${XWEB_SIDEBAR_CONTENTS} > :is(section, [role="complementary"]):has(a[href^="/i/premium_sign_up"])`,
            `${XWEB} [data-slot="xds-callout"]:has(a[href^="/i/premium_sign_up"])`,
            `${XWEB} .mx-4.my-3:has([data-slot="xds-callout"] a[href^="/i/premium_sign_up"])`,
            `${XWEB} article .bg-secondary:has(a[href="/i/account_analytics"])`
        ], st: HideType.DISPLAY},
        hide_verified_orgs: {s: ['a[href="/i/verified-orgs-signup"]'], st: HideType.DISPLAY},
        hide_ads_button: {s: ['a[href*="https://ads.x.com"]'], st: HideType.DISPLAY},
        hide_todays_news: {s: [
            '#react-root div:has(> [data-testid="news_sidebar"])',
            '#react-root div:has(> div > div > button > a[href^="/explore"])',
            '#react-root div:has(> div > div > button > a[href^="/explore"]) + div:has(> div > div > [data-testid=trend])',
            '#react-root div:has(> div > div > [data-testid=trend]) + div:has(> div > div > :is([data-testid=trend], a[href^="/explore"]))',
            '#react-root div:has(> div > div > [data-testid=trend]) + div:has(> div > div > a[href^="/explore"]) + div',
            // xweb
            `${XWEB_SIDEBAR_SECTIONS}:has(a[href^="/i/trending/"])`
        ], st: HideType.DISPLAY},
        hide_whats_happening: {s: [
            '#react-root div:has(> * > [aria-label="Timeline: Trending now"])',
            // xweb
            `${XWEB_SIDEBAR_SECTIONS}:has(a[href="/explore"])`
        ], st: HideType.DISPLAY},
        hide_who_to_follow: {s: [
            '#react-root div:has(> * > [aria-label="Who to follow"])',
            '#react-root div:has(> * > * > [aria-label="Loading recommendations for users to follow"])',
            '#react-root [aria-label="Timeline: Your Home Timeline"] div:has(+ div > div > div > button[data-testid="UserCell"])',
            '#react-root [aria-label="Timeline: Your Home Timeline"] div:has(> div > div > button[data-testid="UserCell"]:not([aria-label^="Switch to @"]))',
            '#react-root [aria-label="Timeline: Your Home Timeline"] div:has(> div > div > a[href^="/i/connect_people"])',
            '#react-root [aria-label="Timeline: Your Home Timeline"] div:has(> div > div > a[href^="/i/connect_people"]) + div',
            '#react-root [data-testid="whoToFollowSspAd"]',
            // xweb
            `${XWEB_SIDEBAR_SECTIONS}:has([data-who-to-follow])`
        ], st: HideType.DISPLAY},
        hide_relevant_people: {s: [
            '#react-root div:has(> [aria-label="Relevant people"])',
            // xweb
            `${XWEB_SIDEBAR_SECTIONS}:has(> div > [data-href] .x-avatar):not(:has([data-who-to-follow]))`
        ], st: HideType.DISPLAY},
        hide_create_your_space: {s: ['a[href="/i/spaces/start"]'], st: HideType.DISPLAY},
        hide_articles_sidebar: {s: ['a[href="/compose/articles"]'], st: HideType.DISPLAY},
        hide_post_button: {s: [
            '#react-root div:has(> a[href="/compose/post"]):not([data-testid="Dropdown"])',
            // xweb
            `${XWEB} #sidebar-compose-post`,
            `${XWEB} button[data-compose-fab="true"]`
        ], st: HideType.DISPLAY},
        hide_creator_studio: {s: ['a[href="/i/jf/creators/studio"]'], st: HideType.DISPLAY},
        hide_follower_requests: {s: ['a[href="/follower_requests"]'], st: HideType.DISPLAY},
        hide_live_on_x: {s: [
            '#react-root div:has(> [data-testid="placementTracking"] > [aria-label^="Space,"])',
            '#react-root div:has(> [data-testid="placementTracking"] > [aria-label^="Broadcast, "])',
            // xweb
            `${XWEB} section:has(> [data-fleetline-rows])`
        ], st: HideType.DISPLAY},
        hide_post_reply_sections: {s: [
            '#react-root div:has(> div > div[role="progressbar"] + div > div > div > div > div > div > div[data-testid^="UserAvatar-Container"])',
            '#react-root div[aria-label="Home timeline"] > div:not(:last-child):has(> div > div[data-testid^="UserAvatar-Container"])',
            '#react-root div[aria-label="Home timeline"] > div:not(:last-child):has(> div > div[data-testid^="UserAvatar-Container"]) + div',
            // xweb
            `${XWEB} main [data-media-upload-dropzone]:has(> form)`,
            `${XWEB} article div:has(> [data-media-upload-dropzone] > form)`
        ], st: HideType.DISPLAY},
        hide_sidebar_footer: {s: [
            '#react-root div:has(> [aria-label="Footer"])',
            `${XWEB} [aria-label="Footer"]`,
            `${XWEB} main + aside footer`,
            `${XWEB} main + aside nav:has(a[href*="/tos"], a[href*="/privacy"])`
        ], st: HideType.DISPLAY},
        hide_subscribe_buttons: {s: [
            '#react-root div[style]:has(> button[aria-label^="Subscribe to "])',
            '#react-root button[aria-label^="Subscribe to "]',
            // xweb
            `${XWEB} a[href$="/creator-subscriptions/subscribe"]`
        ], st: HideType.ONE_WIDTH},

        hide_tweet_view_count: {s: CommonSelectors.views, st: HideType.VISIBILITY},
        hide_tweet_share_button: {s: CommonSelectors.share, st: HideType.VISIBILITY},
        hide_replies_button_tweet: {s: CommonSelectors.replies, st: HideType.VISIBILITY},
        hide_retweet_button_tweet: {s: CommonSelectors.retweets, st: HideType.VISIBILITY},
        hide_like_button_tweet: {s: CommonSelectors.likes, st: HideType.VISIBILITY},
        hide_bookmark_button_tweet: {s: CommonSelectors.bookmark, st: HideType.VISIBILITY},
        hide_discover_more: [
            // :has selector is the same for the first two here, and the first two in the next element
            // these selectors pick the "Discover more" element
            // the final set of selectors picks the "Probable spam" element which comes after
            // the probable spam element is either the expanded one or the button
            // these selectors are veery jank
            {s: [
                '#react-root div[data-testid="cellInnerDiv"]:has(> div > div > div > h2 + div)',
                '#react-root div[data-testid="cellInnerDiv"]:has(> div > div > div > h2 + div) ~ *'
                ], st: HideType.DISPLAY},
            {s: [
                '#react-root div[data-testid="cellInnerDiv"]:has(> div > div > div > h2 + div) ~ div[data-testid="cellInnerDiv"]:has(> div > div > div > h2, > div > div > button)',
                '#react-root div[data-testid="cellInnerDiv"]:has(> div > div > div > h2 + div) ~ div[data-testid="cellInnerDiv"]:has(> div > div > div > h2, > div > div > button) ~ *'
                ], st: HideType.UNSET_DISPLAY}
        ],

        hide_ads: {s: [
            '#react-root div[data-testid="cellInnerDiv"]:has(> div > div > div[data-testid="placementTracking"] article)',
            `${XWEB} div[data-navigation-stop]:has(> article a.x-link:not([href$="/creator-subscriptions/subscribe"]) + button[data-slot="xds-menu-trigger"])`
        ], st: HideType.DISPLAY},
        more_media_icon_visible: {
            s: [
                '#react-root a[href$="/photo/1"] > div + svg',
                '#react-root a[href$="/video/1"] > div + svg',
                `${XWEB} a[href$="/photo/1"] svg[data-icon="icon-layers-fill"]`,
                `${XWEB} a[href$="/video/1"] svg[data-icon="icon-layers-fill"]`
            ],
            st: '{box-shadow:0 0 5px rgba(0,0,0,0.6)!important;background-color:rgba(0,0,0,0.3)!important;border-radius:4px!important;}'
        }
    };

    const start = () => {
        const enabled = GlobalSettings.style;

        // Apply new enabled styles
        let style = '';
        for (const setting in enabled) if (enabled[setting] === true) {
            const sm = SelectorMap?.[setting];
            if (!sm) continue;
            for (const t of (Array.isArray(sm) ? (sm) : ([sm]))) {
                const {s, st} = t;
                for (const a of s) style += a + st;
            }
        }

        // Apply button ordering if exists
        const result = enabled.tweet_button_positions.match(/{([^}]+)}/g)?.map(match => match.replace(/[{}]/g, '')) ?? [];
        if (result.length > 0) {
            if (!result.includes('grok')) {
                const bookmarkIdx = result.indexOf('bookmark');
                if (bookmarkIdx !== -1) result.splice(bookmarkIdx, 0, 'grok');
                else result.push('grok');
            }
            // In xweb, engagement buttons (e.g. bookmark / share on timeline tweets) can be nested inside arbitrary wrapper elements,
            // and 0-engagement tweets omit role="group" on the engagement bar; display: contents flattens any wrapper between the bar
            // and [data-engagement-action] so CSS `order` applies to every button.
            const XWEB_ACTION_BAR = ':is([role="group"]:has([data-engagement-action]), div:has(> [data-engagement-action="reply"], > [data-engagement-action="like"], > [data-engagement-action="unlike"]))';
            style += `${XWEB} ${XWEB_ACTION_BAR} :not([data-engagement-action]):not([usy-copy]):not([usy-download]):has([data-engagement-action]){display:contents!important;}`;
            for (let i = 0; i < result.length; ++i) {
                for (const /** @type {string} */ s of CommonSelectors[result[i]] ?? []) {
                    style += `${s}{order:${i}!important}`;
                }
            }
        }

        if (style.length > 0) {
            const s = document.querySelector('[usyStyle]') || document.createElement('style');
            s.setAttribute('usyStyle', '');
            s.textContent = style;
            if (!s.isConnected) (document.head || document.documentElement).appendChild(s);
            try { localStorage.setItem('ti_usy_style', style); } catch {}
        } else {
            document.querySelector('[usyStyle]')?.remove();
            try { localStorage.removeItem('ti_usy_style'); } catch {}
        }
    };

    GlobalSettings.onReady.promise.then(start);

    GlobalSettings.onUpdate.addListener((changes) => {
        if (Object.hasOwn(changes, 'style')) start();
    });
})();
