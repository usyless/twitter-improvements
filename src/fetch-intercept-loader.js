(() => {
    // Apply cached element-hiding & button-ordering CSS at document_start to prevent SSR layout flash/delay
    try {
        const cachedStyle = localStorage.getItem('ti_usy_style');
        if (cachedStyle && !document.querySelector('[usyStyle]')) {
            const s = document.createElement('style');
            s.setAttribute('usyStyle', '');
            s.textContent = cachedStyle;
            (document.head || document.documentElement).appendChild(s);
        }
    } catch {}

    const script = document.createElement('script');
    script.onload = () => script.remove();
    script.src = chrome.runtime.getURL('/fetch-intercept.js');
    (document.head || document.documentElement).appendChild(script);

    const queue = [];
    const flushQueue = () => {
        if (globalThis.ti_on_intercepted && queue.length > 0) {
            const items = queue.splice(0, queue.length);
            for (const data of items) globalThis.ti_on_intercepted(data);
        }
    };
    globalThis.ti_flush_intercepted = flushQueue;

    const initialListener = (e) => {
        e.stopPropagation();
        if (e.detail) {
            if (globalThis.ti_on_intercepted) {
                flushQueue();
                window.removeEventListener('ti-window-twt-data', initialListener, { capture: true });
            } else {
                queue.push(JSON.parse(e.detail));
            }
        }
    };

    window.addEventListener('ti-window-twt-data', initialListener, { capture: true });
    window.addEventListener('ti-window-twt-data', (e) => {
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.detail && globalThis.ti_on_intercepted) globalThis.ti_on_intercepted(JSON.parse(e.detail));
    }, { capture: true });
})();