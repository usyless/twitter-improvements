(() => {
    'use strict';

    const DEFAULT_LOGO_SRC = '../icons/icon.svg';
    const ALT_LOGO_SRC = '../icons/alt/icon.svg';

    // Depth-tiered logo definitions (far -> near)
    // xFrac/yFrac: normalized viewport positions (0..1)
    // depth: 0 (far) .. 1 (near)
    const LOGO_SPECS = [
        // Far layer (smaller, blurrier, slower parallax, subtle opacity)
        { xFrac: 0.06, yFrac: 0.10, depth: 0.18 },
        { xFrac: 0.92, yFrac: 0.16, depth: 0.22 },
        { xFrac: 0.24, yFrac: 0.42, depth: 0.15 },
        { xFrac: 0.78, yFrac: 0.54, depth: 0.25 },
        { xFrac: 0.12, yFrac: 0.78, depth: 0.20 },
        { xFrac: 0.88, yFrac: 0.86, depth: 0.16 },

        // Mid layer (medium size, gentle blur, medium parallax)
        { xFrac: 0.14, yFrac: 0.24, depth: 0.48 },
        { xFrac: 0.84, yFrac: 0.34, depth: 0.54 },
        { xFrac: 0.04, yFrac: 0.58, depth: 0.44 },
        { xFrac: 0.95, yFrac: 0.66, depth: 0.58 },
        { xFrac: 0.32, yFrac: 0.88, depth: 0.50 },
        { xFrac: 0.68, yFrac: 0.08, depth: 0.46 },

        // Near layer (larger, crisp/lightly blurred, stronger parallax)
        { xFrac: 0.08, yFrac: 0.38, depth: 0.84 },
        { xFrac: 0.91, yFrac: 0.46, depth: 0.92 },
        { xFrac: 0.16, yFrac: 0.92, depth: 0.78 },
        { xFrac: 0.82, yFrac: 0.78, depth: 0.88 },
    ];

    /**
     * Deterministic pseudo-random generator so each logo has a pleasant,
     * well-balanced motion profile without clumping on reload.
     */
    const seededRandom = (seed) => {
        let s = seed % 2147483647;
        if (s <= 0) s += 2147483646;
        return () => {
            s = (s * 16807) % 2147483647;
            return (s - 1) / 2147483646;
        };
    };

    const lerp = (a, b, t) => a + (b - a) * t;
    const mod = (n, m) => ((n % m) + m) % m;

    let container = null;
    let items = [];
    let currentLogoSrc = DEFAULT_LOGO_SRC;
    let enabled = false;
    let rafId = null;
    let lastTime = 0;
    let elapsed = 0;
    let currentScrollY = window.scrollY;
    let targetScrollY = window.scrollY;
    let scrollVelocity = 0;

    const createLayer = () => {
        if (container) return;

        container = document.createElement('div');
        container.id = 'bg-logo-layer';
        container.setAttribute('aria-hidden', 'true');

        const rand = seededRandom(42073);

        items = LOGO_SPECS.map((spec) => {
            const d = spec.depth;
            const size = Math.round(lerp(52, 188, d) + (rand() - 0.5) * 18);
            const blur = Math.max(0, lerp(5.5, 0.3, Math.pow(d, 0.85)));
            const opacity = lerp(0.08, 0.22, d);
            const parallax = lerp(0.08, 0.55, Math.pow(d, 1.25));

            const img = document.createElement('img');
            img.src = currentLogoSrc;
            img.alt = '';
            img.draggable = false;
            img.className = 'bg-logo-item';
            img.style.width = `${size}px`;
            img.style.height = `${size}px`;
            img.style.opacity = opacity.toFixed(3);
            if (blur > 0.15) {
                img.style.filter = `blur(${blur.toFixed(2)}px)`;
            }

            container.appendChild(img);

            return {
                el: img,
                size,
                xFrac: spec.xFrac,
                yFrac: spec.yFrac,
                parallax,
                depth: d,

                // Slow ambient drift parameters (radians/sec & px)
                driftAmpX: lerp(10, 26, d) * (0.75 + rand() * 0.5),
                driftAmpY: lerp(12, 30, d) * (0.75 + rand() * 0.5),
                driftFreqX: lerp(0.10, 0.20, rand()),
                driftFreqY: lerp(0.08, 0.18, rand()),
                driftPhaseX: rand() * Math.PI * 2,
                driftPhaseY: rand() * Math.PI * 2,

                // 3D rotation base angles & gentle oscillation
                baseRx: (rand() - 0.5) * 34,
                baseRy: (rand() - 0.5) * 40,
                baseRz: (rand() - 0.5) * 36,
                ampRx: lerp(8, 18, rand()),
                ampRy: lerp(10, 22, rand()),
                ampRz: lerp(6, 14, rand()),
                freqRx: lerp(0.11, 0.24, rand()),
                freqRy: lerp(0.09, 0.21, rand()),
                freqRz: lerp(0.06, 0.15, rand()),
                phaseRx: rand() * Math.PI * 2,
                phaseRy: rand() * Math.PI * 2,
                phaseRz: rand() * Math.PI * 2,
            };
        });

        document.body.prepend(container);
    };

    const renderFrame = (now) => {
        if (!enabled || document.hidden) {
            rafId = null;
            return;
        }

        const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0;
        lastTime = now;
        elapsed += dt;

        // Smoothly ease scroll position for buttery parallax
        const prevScrollY = currentScrollY;
        const smoothing = 1 - Math.exp(-9 * dt);
        currentScrollY += (targetScrollY - currentScrollY) * smoothing;
        if (dt > 0) {
            const instantVel = (currentScrollY - prevScrollY) / dt;
            scrollVelocity += (instantVel - scrollVelocity) * (1 - Math.exp(-6 * dt));
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const tiltFromScroll = Math.max(-12, Math.min(12, scrollVelocity * 0.008));

        for (let i = 0; i < items.length; ++i) {
            const item = items[i];
            const margin = item.size * 0.85;
            const spanY = vh + margin * 2;

            const driftX = Math.sin(elapsed * item.driftFreqX + item.driftPhaseX) * item.driftAmpX;
            const driftY = Math.cos(elapsed * item.driftFreqY + item.driftPhaseY) * item.driftAmpY;

            const baseX = item.xFrac * vw - item.size * 0.5 + driftX;
            const rawY = item.yFrac * spanY - currentScrollY * item.parallax + driftY;
            const wrappedY = mod(rawY, spanY) - margin;

            const rx = item.baseRx + Math.sin(elapsed * item.freqRx + item.phaseRx) * item.ampRx + tiltFromScroll * item.depth;
            const ry = item.baseRy + Math.cos(elapsed * item.freqRy + item.phaseRy) * item.ampRy;
            const rz = item.baseRz + Math.sin(elapsed * item.freqRz + item.phaseRz) * item.ampRz;

            item.el.style.transform =
                `translate3d(${baseX.toFixed(2)}px, ${wrappedY.toFixed(2)}px, 0) ` +
                `perspective(750px) ` +
                `rotateX(${rx.toFixed(2)}deg) ` +
                `rotateY(${ry.toFixed(2)}deg) ` +
                `rotateZ(${rz.toFixed(2)}deg)`;
        }

        rafId = requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
        if (rafId !== null || !enabled || document.hidden) return;
        lastTime = 0;
        rafId = requestAnimationFrame(renderFrame);
    };

    const stopLoop = () => {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    };

    const setLogo = (useAlt) => {
        const nextSrc = useAlt ? ALT_LOGO_SRC : DEFAULT_LOGO_SRC;
        if (nextSrc === currentLogoSrc) return;
        currentLogoSrc = nextSrc;
        for (let i = 0; i < items.length; ++i) {
            items[i].el.src = currentLogoSrc;
        }
    };

    const setEnabled = (isEnabled) => {
        const next = Boolean(isEnabled);
        if (next === enabled) return;
        enabled = next;

        if (enabled) {
            createLayer();
            targetScrollY = window.scrollY;
            currentScrollY = window.scrollY;
            scrollVelocity = 0;
            startLoop();
            // Trigger fade-in on next frame so CSS transition runs smoothly
            requestAnimationFrame(() => {
                if (container && enabled) container.classList.add('enabled');
            });
        } else {
            if (container) container.classList.remove('enabled');
            stopLoop();
        }
    };

    window.addEventListener('scroll', () => {
        targetScrollY = window.scrollY;
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopLoop();
        } else if (enabled) {
            startLoop();
        }
    });

    GlobalSettings.onReady.promise.then(() => {
        setLogo(GlobalSettings.extension_icon?.custom);
        setEnabled(GlobalSettings.setting?.settings_background_effect ?? true);
    });

    GlobalSettings.onUpdate.addListener((changes) => {
        if (changes?.extension_icon) {
            setLogo(GlobalSettings.extension_icon?.custom);
        }
        if (changes?.setting) {
            setEnabled(GlobalSettings.setting?.settings_background_effect ?? true);
        }
    });
})();
