// ==UserScript==
// @name               YouTube Theater Plus
// @name:en            YouTube Theater Plus
// @name:id            YouTube Theater Plus
// @name:zh-CN         YouTube Theater Plus
// @name:zh-TW         YouTube Theater Plus
// @name:ja            YouTube Theater Plus
// @name:ko            YouTube Theater Plus
// @name:fr            YouTube Theater Plus
// @name:es            YouTube Theater Plus
// @name:de            YouTube Theater Plus
// @name:ru            YouTube Theater Plus
// @description        Enhances YouTube Theater with features like Fullpage Theater, Auto Open Theater, and more, including support for the new UI
// @description:en     Enhances YouTube Theater with features like Fullpage Theater, Auto Open Theater, and more, including support for the new UI
// @description:id     Tingkatkan YouTube Theater dengan fitur seperti Fullpage Theater, Auto Open Theater, dan lainnya, termasuk dukungan untuk tampilan baru
// @description:zh-CN  为 YouTube 剧场模式增强功能，如全屏剧场、自动开启剧场等，并支持新界面
// @description:zh-TW  為 YouTube 劇場模式增強功能，如全螢幕劇場、自動開啟劇場等，並支援新介面
// @description:ja     YouTube シアターモードを拡張し、フルページシアター、自動シアター起動などの機能を追加し、新しい UI に対応します
// @description:ko     YouTube 시어터 모드를 강화하여 전체 페이지 시어터, 자동 시어터 열기 등 다양한 기능을 제공하며 새로운 UI도 지원합니다
// @description:fr     Améliore YouTube Theater avec des fonctionnalités comme le mode plein écran, l’ouverture automatique et d’autres, y compris la prise en charge de la nouvelle interface
// @description:es     Mejora YouTube Theater con funciones como el modo de pantalla completa, apertura automática y más, incluyendo soporte para la nueva interfaz
// @description:de     Erweitert YouTube Theater mit Funktionen wie Vollseiten-Theater, automatischem Öffnen und weiteren, einschließlich Unterstützung für die neue Benutzeroberfläche
// @description:ru     Расширяет YouTube Theater функциями, такими как полноэкранный режим, автоматическое открытие и другими, включая поддержку нового интерфейса
// @version            2.7.18
// @run-at             document-body
// @inject-into        content
// @match              https://www.youtube.com/*
// @exclude            https://*.youtube.com/live_chat*
// @exclude            https://*.youtube.com/embed*
// @exclude            https://*.youtube.com/tv*
// @icon               https://www.google.com/s2/favicons?sz=64&domain=youtube.com
// @grant              GM.getValue
// @grant              GM.setValue
// @author             Fznhq
// @namespace          https://github.com/zex0s/wblockscripts
// @homepageURL        https://github.com/zex0s/wblockscripts
// @homepage           https://github.com/zex0s/wblockscripts
// @compatible         firefox
// @compatible         chrome
// @compatible         safari
// @compatible         opera
// @compatible         edge
// @license            GNU GPLv3
// @downloadURL https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-theater-plus.user.js
// @updateURL https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-theater-plus.user.js
// ==/UserScript==

// Icons provided by https://iconmonstr.com/

(async function () {
    "use strict";

    if (
        typeof GM === "undefined" ||
        typeof GM.getValue !== "function" ||
        typeof GM.setValue !== "function"
    ) {
        throw new Error(
            "[YouTube Theater Plus] requires GM.getValue and GM.setValue support."
        );
    }

    const html = document.documentElement;
    const body = document.body;

    let popup = false;
    let theater = false;
    let fullpage = false;
    let headerShow = false;
    let queuePress = false;

    /**
     * @typedef {object} Option
     * @property {string} key
     * @property {string | SVGElement} [icon]
     * @property {string} label
     * @property {boolean | number | string} value
     * @property {() => void} [onUpdate]
     * @property {Record<string, Option>} [sub]
     */

    /**
     * Options must be changed via popup menu,
     * just press (v) to open the menu
     */
    const subIcon = `{"svg":{"clip-rule":"evenodd","fill-rule":"evenodd","stroke-linejoin":"round","stroke-miterlimit":"2"},"path":{"d":"M10.211 7.155A.75.75 0 0 0 9 7.747v8.501a.75.75 0 0 0 1.212.591l5.498-4.258a.746.746 0 0 0-.001-1.183zm.289 7.563V9.272l3.522 2.719z","fill-rule":"nonzero"}}`;
    const options = {
        fullpage_theater: {
            icon: `{"path":{"d":"M22 4v12H2V4zm1-1H1v14h22zm-6 17H7v1h10z"}}`,
            label: "Fullpage Theater;", // Remove ";" to set your own label.
            value: true,
            onUpdate() {
                if (theater) applyTheaterMode(true);
            },
            sub: {
                show_title: {
                    label: "In Player Title;", // Remove ";" to set your own label.
                    value: true,
                    onUpdate() {
                        if (fullpage) setAttrValue(attr.show_title, this.value);
                    },
                },
            },
        },
        auto_theater_mode: {
            icon: `{"svg":{"fill-rule":"evenodd","clip-rule":"evenodd"},"path":{"d":"M24 22H0V2h24zm-7-1V6H1v15zm1 0h5V3H1v2h17zm-6-6h-1v-3l-7 7-1-1 7-7H7v-1h5z"}}`,
            label: "Auto Open Theater;", // Remove ";" to set your own label.
            value: false,
            onUpdate() {
                if (this.value && !theater) toggleTheater();
            },
        },
        hide_scrollbar: {
            icon: `{"path":{"d":"M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0m-3-4h2V6h4l-5-6-5 6h4zm2 8h-2v2H7l5 6 5-6h-4z"}}`,
            label: "Theater Hide Scrollbar;", // Remove ";" to set your own label.
            value: true,
            onUpdate() {
                if (theater) {
                    setAttrValue(attr.no_scroll, this.value);
                    resizeWindow();
                }
            },
        },
        close_theater_with_esc: {
            icon: `{"svg":{"clip-rule":"evenodd","fill-rule":"evenodd","stroke-linejoin":"round","stroke-miterlimit":2},"path":{"d":"M21 3.998c0-.478-.379-1-1-1H5c-.62 0-1 .519-1 1v15c0 .621.52 1 1 1h15c.478 0 1-.379 1-1zm-16 0h15v15H5zm7.491 6.432 2.717-2.718a.75.75 0 0 1 1.061 1.062l-2.717 2.717 2.728 2.728a.75.75 0 1 1-1.061 1.062l-2.728-2.728-2.728 2.728a.751.751 0 0 1-1.061-1.062l2.728-2.728-2.722-2.722a.75.75 0 0 1 1.061-1.061z","fill-rule":"nonzero"}}`,
            label: "Close Theater With Esc;", // Remove ";" to set your own label.
            value: true,
        },
        hide_cards: {
            icon: `{"path":{"d":"M22 6v16H6V6zm1-1H5v18h18zM2 2v20h1V3h18V2zm12 9c-3 0-5 3-5 3s2 3 5 3 5-3 5-3-2-3-5-3m0 5a2 2 0 1 1 0-4 2 2 0 0 1 0 4m1-2a1 1 0 1 1-2 0 1 1 0 0 0 1-1l1 1"}}`,
            label: "Hide Cards;", // Remove ";" to set your own label.
            value: true,
            onUpdate() {
                setAttrValue(attr.hide_card, this.value);
            },
        },
        show_header_near: {
            icon: `{"path":{"d":"M5 4.27 15.476 13H8.934L5 18.117zm-1 0v17l5.5-7h9L4 1.77z"}}`,
            label: "Show Header When Mouse is Near;", // Remove ";" to set your own label.
            value: false,
            sub: {
                trigger_area: {
                    label: "Trigger Area;", // Remove ";" to set your own label.
                    value: 200,
                },
                delay: {
                    label: "Delay (in milliseconds);", // Remove ";" to set your own label.
                    value: 0,
                },
            },
        },
    };

    function resizeWindow() {
        document.dispatchEvent(new Event("resize", { bubbles: true }));
    }

    /**
     * @param {string} name
     * @param {Record<string, string | number | boolean>} [attributes]
     * @param {Node[]} [append]
     * @returns {SVGElement}
     */
    function createNS(name, attributes = {}, append = []) {
        const el = document.createElementNS("http://www.w3.org/2000/svg", name);
        for (const k in attributes) el.setAttributeNS(null, k, attributes[k]);
        return (el.append(...append), el);
    }

    /**
     * @param {Option} option
     * @param {boolean | number | string} value
     * @returns {any}
     */
    function saveOption(option, value) {
        GM.setValue(option.key, value);
        return (option.value = value);
    }

    /**
     * @param {string} name
     * @param {string} [subName]
     * @returns {Promise<void>}
     */
    async function loadOption(name, subName) {
        const key = subName ? `${name}_sub_${subName}` : name;
        const keyLabel = `label_${key}`;

        /** @type {Option} */
        const option = subName ? options[name].sub[subName] : options[name];
        option.key = key;
        option.value = await GM.getValue(key, option.value);

        let label = option.label;
        if (label.endsWith(";")) label = await GM.getValue(keyLabel, label);
        else GM.setValue(keyLabel, label);
        option.label = label.replace(/;$/, "");

        const icon = JSON.parse(option.icon || subIcon);
        option.icon = createNS("svg", icon.svg, [createNS("path", icon.path)]);
    }

    for (const name in options) {
        await loadOption(name);
        for (const subName in options[name].sub) {
            await loadOption(name, subName);
        }
    }

    const uniqueNumber = Date.now() + Math.round(Math.random() * 1e13);
    const uniqueChar = "u" + uniqueNumber.toString(16);
    const customClasses = {
        "ytc-popup-container": "p" + uniqueChar,
        "ytc-menu": "m" + uniqueChar,
    };

    /**
     * @param {string} className
     * @param {Node[]} [append]
     * @returns {HTMLDivElement}
     */
    function createDiv(className, append = []) {
        const el = document.createElement("div");
        for (const name in customClasses)
            className = className.replace(name, customClasses[name]);
        el.className =
            className[0] === " "
                ? className.trim()
                : "ytp-menuitem" + (className ? "-" + className : "");
        return (el.append(...append), el);
    }

    /**
     * @returns {boolean}
     */
    function isActiveEditable() {
        /** @type {HTMLElement} */
        const active = document.activeElement;
        return (
            !!active &&
            (active.tagName === "TEXTAREA" ||
                active.tagName === "INPUT" ||
                active.isContentEditable)
        );
    }

    (function initPopup() {
        /** @type {Record<string, HTMLElement[]>} */
        const menuItems = {};
        const panel = createDiv(" ytc-menu ytp-panel-menu");
        const menu = createDiv(" ytc-popup-container", [panel]);

        /**
         * @param {Option} option
         * @returns {HTMLInputElement}
         */
        function itemInput(option) {
            const input = document.createElement("input");
            const value = () => Number(input.value.replace(/\D/g, ""));
            const setValue = (value) => (input.value = value);

            setValue(option.value);

            input.addEventListener("input", () => setValue(value()));
            input.addEventListener("change", () => saveOption(option, value()));

            return input;
        }

        /**
         * @param {string} name
         * @param {boolean} checked
         */
        function toggleSub(name, checked) {
            for (const item of menuItems[name]) {
                item.style.display = checked ? "" : "none";
            }
        }

        /**
         * @param {Option} option
         * @returns {HTMLDivElement}
         */
        function createItem(option) {
            const checkbox = typeof option.value === "boolean";
            const isSub = option.key.includes("sub_");
            const icon = isSub ? [] : [option.icon];
            const label = isSub
                ? [createDiv("icon", [option.icon]), option.label]
                : [option.label];
            const content = checkbox
                ? [createDiv("toggle-checkbox")]
                : [itemInput(option)];
            const item = createDiv("", [
                createDiv("icon", icon),
                createDiv("label", label),
                createDiv("content", content),
            ]);

            if (checkbox) {
                item.setAttribute("aria-checked", option.value);
                item.addEventListener("click", () => {
                    const checked = saveOption(option, !option.value);
                    item.setAttribute("aria-checked", checked);
                    if (!isSub) toggleSub(option.key, checked);
                    option.onUpdate?.();
                });
            }

            return panel.appendChild(item);
        }

        for (const name in options) {
            const option = options[name];
            createItem(option);
            menuItems[name] = [];

            for (const subName in option.sub) {
                menuItems[name].push(createItem(option.sub[subName]));
            }

            toggleSub(name, option.value);
        }

        window.addEventListener("click", (ev) => {
            if (popup && !panel.contains(ev.target)) popup = !!menu.remove();
        });

        function togglePopup(/** @type {KeyboardEvent} */ ev) {
            const isPressV =
                ev.code === "KeyV" ||
                (typeof ev.key === "string" && ev.key.toLowerCase() === "v");
            const hasModifiers =
                ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey;

            if (
                (isPressV && !hasModifiers && !isActiveEditable()) ||
                (popup && ev.code === "Escape")
            ) {
                document.activeElement.blur();
                popup = popup ? !!menu.remove() : !body.append(menu);
                queuePress = true;
            }
        }

        window.addEventListener("keydown", togglePopup, true);
    })();

    /**
     * @param {string} query
     * @returns {() => (HTMLElement | null)}
     */
    function $(query) {
        let element = null;
        return () => element || (element = document.querySelector(query));
    }

    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = /*css*/ `
        html[no-scroll],
        html[no-scroll] body {
            scrollbar-width: none !important;
        }

        html[no-scroll]::-webkit-scrollbar,
        html[no-scroll] body::-webkit-scrollbar,
        html[hide-card] #movie_player .ytp-paid-content-overlay,
        html[hide-card] #movie_player .iv-branding,
        html[hide-card] #movie_player .ytp-ce-element,
        html[hide-card] #movie_player .ytp-suggested-action {
            display: none !important;
        }

        html[chat-hidden] #panels-full-bleed-container {
            display: none;
        }

        html[hide-header] #masthead-container {
            transform: translateY(-100%) !important;
        }

        html[hide-header] [fixed-panels] #chat {
            top: 0 !important;
        }

        html[theater] #page-manager {
            margin: 0 !important;
        }

        html[theater] #content #page-manager ytd-watch-flexy #full-bleed-container,
        html[theater] #content #page-manager ytd-watch-grid #player-full-bleed-container {
            height: 100vh;
            min-height: auto;
            max-height: none;
        }

        html[show-title] #movie_player:not(.ytp-fullscreen-metadata-top) .ytp-chrome-top {
            height: auto !important;
        }

        /* Only the new-UI metadata (.ytp-fullscreen-metadata) is shown as the in-player title.
           Forcing .ytp-title / .ytp-title-text here as well draws a second, thinner copy of the title. */
        html[show-title] #movie_player:not(.ytp-fullscreen-metadata-top) .ytp-gradient-top,
        html[show-title] #movie_player .ytp-fullscreen-metadata {
            display: flex !important;
        }

        /* YouTube's "More videos" arrow points at a filter with no id, so Safari
           (and Firefox) skip drawing it, leaving an empty circle. Drop the broken
           filter; YouTube's own CSS still adds a drop shadow to the icon. */
        .ytp-fullscreen-grid svg [filter] {
            filter: none !important;
        }

        /* "Scroll for details", as in YouTube's 2021 player: text in the bar's font
           size (the time display's), a 24/18.53em arrow whose centre sat 1.08em
           below the text's, .9 opacity and 1 on hover. Today's bar sizes every
           control svg to 48px and lets .ytp-left-controls (z-index 59) cover the
           middle, so the layout is pinned here: text and arrow stacked and centred
           in the bar like the other controls, sized only from --edu-font (the time
           display's size, set by the script), so page zoom keeps the proportions.
           On hover it also gets the pill today's text buttons (chapter title) show. */
        #movie_player .ytp-fullerscreen-edu-button {
            display: none;
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button.ytp-button {
            display: flex;
            flex-direction: column;
            align-items: center;
            position: absolute;
            z-index: 60;
            left: 50%;
            /* What is drawn runs from the capitals' top (0.13em, Roboto at
               line-height 1) to the arrow's tip (1.78em). The script sets --edu-top
               so its centre lands on the control row's centre (the play button's),
               in whole pixels. */
            top: var(--edu-top, 0px);
            width: auto;
            height: auto;
            margin: 0;
            padding: 0 2px;
            transform: translateX(-50%);
            /* Stay on one layer, so the hover fade does not shift it. */
            will-change: opacity;
            font-size: var(--edu-font, 14px);
            line-height: 1;
            overflow: visible;
            cursor: default;
            opacity: 0.9;
            transition: opacity 0.25s cubic-bezier(0, 0, 0.2, 1);
            /* Drawn height: capitals' top (--edu-cap) to the arrow's tip. */
            --edu-pad: calc(
                (var(--yt-delhi-pill-height, 48px) - 8px
                    - (1.4em + var(--edu-gap, 0.38em) - var(--edu-cap, 0.13em))) / 2
            );
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button-subtle.ytp-button {
            --edu-pad: calc((var(--yt-delhi-pill-height, 48px) - 8px - 0.4em) / 2);
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button.ytp-button:hover {
            opacity: 1;
            transition: opacity 0.1s cubic-bezier(0, 0, 0.2, 1);
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button.ytp-button::after {
            content: "";
            position: absolute;
            /* The same space above the text as below the arrow. */
            left: -10px;
            right: -10px;
            top: calc(var(--edu-cap, 0.13em) - var(--edu-pad));
            bottom: calc(-1 * var(--edu-pad));
            border-radius: 28px;
            background-color: transparent;
            pointer-events: none;
            transition: background-color 0.2s cubic-bezier(0.05, 0, 0, 1);
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button.ytp-button:hover::after {
            background-color: var(--yt-sys-color-baseline--overlay-button-secondary, rgba(255, 255, 255, 0.1));
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button.ytp-button:active::after {
            background-color: var(--yt-sys-color-baseline--overlay-tonal-hover, rgba(255, 255, 255, 0.2));
        }

        html[theater] #movie_player .ytp-fullerscreen-edu-button .ytp-fullerscreen-edu-text {
            display: block;
            height: auto;
            margin: 0;
            padding: 0;
            font-size: 1em;
            font-weight: 400;
            line-height: 1;
            white-space: nowrap;
        }

        /* The arrow alone (its svg is cropped to the path): 12 x 7.41 of the original
           24px box at 18.53px, its centre 1.08em below the text's. */
        html[theater] #movie_player .ytp-fullerscreen-edu-button .ytp-fullerscreen-edu-chevron {
            display: block;
            flex: none;
            width: 0.648em;
            height: 0.4em;
            /* The script sets --edu-gap from the font's baseline so the arrow sits
               0.535em under it in every browser; 0.38em is that for Roboto. */
            margin: var(--edu-gap, 0.38em) 0 0;
        }

        html[theater] #movie_player .ytp-fullerscreen-edu-button-subtle .ytp-fullerscreen-edu-chevron {
            margin: 0;
        }

        html[theater] #movie_player .ytp-fullerscreen-edu-button-subtle.ytp-button::after {
            top: calc(-1 * var(--edu-pad));
        }

        html[theater] #movie_player .ytp-fullerscreen-edu-chevron svg {
            display: block;
            width: 100% !important;
            height: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
        }

        html[theater] #movie_player .ytp-chrome-controls .ytp-fullerscreen-edu-button.ytp-button[aria-hidden="true"] {
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.1s cubic-bezier(0.4, 0, 1, 1);
        }

        .ytc-popup-container {
            position: fixed;
            inset: 0;
            z-index: 9000;
            background: rgba(0, 0, 0, 0.5);
            display: flex;
            align-items: center;
            justify-content: center;
        }

        .ytc-menu.ytp-panel-menu {
            background: var(--yt-sys-color-baseline--base-background, var(--yt-spec-base-background, #0f0f0f));
            width: 400px;
            font-size: 120%;
            padding: 10px;
            color: var(--yt-sys-color-baseline--text-primary, var(--yt-spec-text-primary, #f1f1f1)) !important;
            fill: currentColor !important;
        }

        .ytc-menu input {
            width: 36px;
            text-align: center;
        }

        .ytc-menu .ytp-menuitem-label .ytp-menuitem-icon {
            display: inline-block;
            padding: 0 10px 0 0;
            margin-left: -10px;
        }

        .ytc-menu .ytp-menuitem-toggle-checkbox::after {
            background: #fff !important;
        }

        .ytc-menu [aria-checked=false] .ytp-menuitem-toggle-checkbox {
            background: #5b5b5b !important;
        }
    `;

    const attrName = "yttp-" + uniqueChar;
    const attr = {
        video_id: "video-id",
        role: "role",
        theater: "theater",
        fullscreen: "fullscreen",
        hide_header: "hide-header",
        no_scroll: "no-scroll",
        hide_card: "hide-card",
        chat_hidden: "chat-hidden",
        show_title: "show-title",
    };

    for (const key in attr) {
        style.textContent = style.textContent.replace(
            new RegExp(`\\[${attr[key]}\\]`, "g"),
            `[${attrName}~="${attr[key]}"]`
        );
    }

    for (const name in customClasses) {
        style.textContent = style.textContent.replace(
            new RegExp(name, "g"),
            customClasses[name]
        );
    }

    const element = {
        watch: $("ytd-watch-flexy, ytd-watch-grid"), // ytd-watch-grid === trash
        search: $("form[action*=result] input"),
    };

    const keyToggleTheater = new KeyboardEvent("keydown", {
        key: "t",
        code: "KeyT",
        which: 84,
        keyCode: 84,
        bubbles: true,
        cancelable: true,
    });

    const attrState = {};
    const attrStateKeys = Object.values(attr);

    /**
     * @param {string} attr
     * @param {boolean} state
     */
    function setAttrValue(attr, state) {
        if (attrState[attr] !== state) {
            attrState[attr] = state;
            const values = attrStateKeys.filter((k) => attrState[k]);
            html.setAttribute(attrName, values.join(" "));
        }
    }

    /**
     * @param {MutationCallback} callback
     * @param {Node} [target]
     * @param {MutationObserverInit} [option]
     */
    function observer(callback, target = document, option) {
        const mutation = new MutationObserver(callback);
        option = option || { subtree: true, childList: true, attributes: true };
        mutation.observe(target, option);
    }

    /**
     * @returns {boolean}
     */
    function isTheater() {
        const watch = element.watch();
        return (
            watch.getAttribute(attr.role) === "main" &&
            watch.hasAttribute(attr.theater) &&
            !watch.hasAttribute(attr.fullscreen)
        );
    }

    /**
     * @returns {boolean}
     */
    function isSearchFocus() {
        return document.activeElement === element.search();
    }

    /**
     * @param {boolean} state
     * @param {number} [timeout]
     * @param {() => void} [callback]
     * @returns {number | boolean}
     */
    function toggleHeader(state, timeout, callback) {
        function toggle() {
            if (fullpage && (state || !isSearchFocus())) {
                const showNear = options.show_header_near.value;
                headerShow = state || (!showNear && !!window.scrollY);
                setAttrValue(attr.hide_header, !headerShow);
                if (callback) callback();
            }
        }
        return fullpage && setTimeout(toggle, timeout || 1);
    }

    let mouseNearDelayId = 0;
    let mouseNearDurationId = 0;

    /**
     * @param {number} [delay=0]
     * @returns {number | boolean}
     */
    function mouseNearHide(delay = 0) {
        return toggleHeader(false, delay, () => {
            clearTimeout(mouseNearDelayId);
            mouseNearDelayId = 0;
        });
    }

    function mouseNearToggle(/** @type {MouseEvent} */ ev) {
        if (options.show_header_near.value && fullpage) {
            const subOptions = options.show_header_near.sub;
            const area = subOptions.trigger_area.value;
            const state = !popup && ev.clientY < area;
            const delay = headerShow ? 0 : subOptions.delay.value;

            if (!state) mouseNearHide();
            else if (!mouseNearDelayId || headerShow) {
                clearTimeout(mouseNearDurationId);
                mouseNearDurationId = mouseNearHide(delay + 1500);
                mouseNearDelayId = toggleHeader(true, delay);
            }
        }
    }

    function toggleTheater() {
        document.dispatchEvent(keyToggleTheater);
    }

    function onEscapePress(/** @type {KeyboardEvent} */ ev) {
        if (queuePress || ev.code !== "Escape" || !theater || popup) {
            return (queuePress = false);
        }

        if (options.close_theater_with_esc.value) toggleTheater();
        else {
            ev.preventDefault();
            ev.stopImmediatePropagation();

            const input = element.search();

            if (isSearchFocus()) input.blur();
            else input.focus();
        }
    }

    /**
     * YouTube's old "Scroll for details" button (2021 player and page code), shown in
     * fullpage theater. Same markup; a click animates the page from 0 to 186px over
     * 500ms on cubic-bezier(0.4, 0, 0.2, 1); it fades out while the page is scrolled.
     * After 2 clicks or 10 showings (each counted once per video) it turns subtle:
     * only the arrow, with a "Scroll for details" tooltip.
     */
    const edu = {
        clicks: await GM.getValue("edu_clicks", 0),
        shown: await GM.getValue("edu_shown", 0),
        button: null,
        videoId: null,
        wasFullpage: false,
        clickedThisVideo: false,
        shownThisVideo: false,
    };

    function eduBump(key) {
        GM.setValue(`edu_${key}`, ++edu[key]);
    }

    function eduScroll(from, to, duration) {
        const bezier = (t, p1, p2) =>
            3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t * t * (1 - t) + t ** 3;
        const ease = (x) => {
            let lo = 0, hi = 1, t = x;
            for (let i = 0; i < 20; i++) {
                t = (lo + hi) / 2;
                if (bezier(t, 0.4, 0.2) < x) lo = t;
                else hi = t;
            }
            return bezier(t, 0, 1);
        };
        const start = performance.now();
        const step = (now) => {
            const p = Math.min((now - start) / duration, 1);
            window.scrollTo(0, from + (to - from) * ease(p));
            if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    // TEMPORARY diagnostics (2.7.17): report in the button's accessible name what
    // the placement step saw, readable from the accessibility tree. Remove after.
    function updateEduButton() {
        try {
            updateEduButtonInner();
        } catch (err) {
            const diag = document.createElement("div");
            diag.style.cssText =
                "position:fixed;bottom:120px;left:50%;transform:translateX(-50%);z-index:99999;" +
                "font:12px monospace;color:#f66;background:#000;padding:2px 4px";
            diag.textContent = `edu error: ${err && err.message}`;
            document.body.append(diag);
        }
    }

    function updateEduButtonInner() {
        const button = edu.button;
        if (!button) return;

        // The text used the bar's font size, which the time display shows.
        const time = document.querySelector("#movie_player .ytp-time-current");
        if (time) button.style.setProperty("--edu-font", getComputedStyle(time).fontSize);

        // Name it only when the text is hidden (subtle), as the original did.
        const subtle = edu.clicks >= 2 || edu.shown >= 10;
        button.classList.toggle("ytp-fullerscreen-edu-button-subtle", subtle);
        for (const name of ["title", "aria-label"]) {
            if (subtle) button.setAttribute(name, "Scroll for details");
            else button.removeAttribute(name);
        }

        // Where the font puts its baseline and capitals inside the text's 1em line
        // box differs between browsers, so read it from the font itself.
        const text = button.querySelector(".ytp-fullerscreen-edu-text");
        const arrow = button.querySelector(".ytp-fullerscreen-edu-chevron svg");
        const ts = getComputedStyle(text);
        const fs = parseFloat(ts.fontSize);
        const ctx = (edu.ctx ||= document.createElement("canvas").getContext("2d"));
        ctx.font = `${ts.fontWeight} ${ts.fontSize} ${ts.fontFamily}`;
        const m = ctx.measureText("Scroll for details");
        const baseline =
            (fs - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
        const capOffset = baseline - m.actualBoundingBoxAscent;
        if (baseline > 0) {
            button.style.setProperty("--edu-gap", baseline + 0.535 * fs - fs + "px");
            button.style.setProperty("--edu-cap", capOffset + "px");
        }

        // Centre what is drawn (capitals' top to arrow tip) on the play button's
        // centre, which sits midway between the timeline and the bottom of the bar.
        // The button element itself: the first path inside it can be a hidden shape
        // in some player variants. Measure both and move the button by the
        // difference, twice so it settles at once, whatever element the browser
        // positions it against.
        const row = document.querySelector("#movie_player .ytp-play-button");
        // Only while it is laid out (measured height), not offsetParent or
        // getClientRects: as wBlock runs the script in Safari, both gates skipped this.
        edu.loop = [];
        for (let i = 0; i < 2 && row && arrow && button.getBoundingClientRect().height > 0; i++) {
            const r = row.getBoundingClientRect();
            const a = arrow.getBoundingClientRect();
            const capTop = text.getBoundingClientRect().top + (baseline > 0 ? capOffset : 0.13 * fs);
            const drawn = ((subtle ? a.top : capTop) + a.bottom) / 2;
            const current = parseFloat(button.style.getPropertyValue("--edu-top")) || 0;
            const next = Math.round(current + (r.top + r.bottom) / 2 - drawn);
            button.style.setProperty("--edu-top", next + "px");
            edu.loop.push(`${current}>${next}`);
        }

        // TEMPORARY (2.7.17): measurements shown in small text above the button.
        {
            const r = row?.getBoundingClientRect();
            const p = document.querySelector("#movie_player .ytp-play-button svg path")?.getBoundingClientRect();
            const a = arrow?.getBoundingClientRect();
            const b = button.getBoundingClientRect();
            const f = (n) => (n == null ? "na" : Math.round(n * 10) / 10);
            edu.runs = (edu.runs || 0) + 1;
            let diag = button.querySelector(".edu-diag");
            if (!diag) {
                diag = document.createElement("div");
                diag.className = "edu-diag";
                diag.style.cssText =
                    "position:absolute;bottom:calc(100% + 30px);left:50%;transform:translateX(-50%);" +
                    "white-space:nowrap;font:12px/1.3 monospace;color:#ff0;background:#000;padding:2px 4px;pointer-events:none";
                button.append(diag);
            }
            diag.textContent =
                `runs ${edu.runs} | loop ${edu.loop.join(" ") || "skipped"} rects ${button.getClientRects().length}` +
                ` | play ${f(r?.top)}-${f(r?.bottom)} | path ${f(p?.top)}-${f(p?.bottom)}` +
                ` | btn ${f(b.top)}-${f(b.bottom)} | arrowB ${f(a?.bottom)} | top ${button.style.getPropertyValue("--edu-top") || "unset"}` +
                ` | css ${getComputedStyle(button).top} | base ${f(baseline)} cap ${f(capOffset)} fs ${f(fs)}`;
        }

        const hidden = !fullpage || window.scrollY > 0;
        button.setAttribute("aria-hidden", String(hidden));
        button.tabIndex = hidden ? -1 : 0;
    }

    function addScrollForDetails() {
        const videoId = element.watch()?.getAttribute(attr.video_id) || null;
        if (videoId !== edu.videoId) {
            edu.videoId = videoId;
            edu.clickedThisVideo = edu.shownThisVideo = false;
        }
        if (fullpage && !edu.wasFullpage && !edu.shownThisVideo) {
            edu.shownThisVideo = true;
            eduBump("shown");
        }
        edu.wasFullpage = fullpage;

        const controls = document.querySelector("#movie_player .ytp-chrome-controls");
        if (controls && !controls.contains(edu.button)) {
            // A div, not a <button>: Safari lays out a button's content in its own
            // centred box, which the CSS positions can't override.
            const button = document.createElement("div");
            button.className = "ytp-fullerscreen-edu-button ytp-button";
            button.setAttribute("role", "button");
            button.setAttribute("data-priority", "2");
            // YouTube's tooltip code would pick the label up and draw it in the
            // corner; keep pointer-over events to ourselves.
            for (const type of ["mouseover", "mouseout", "pointerover", "pointerout"]) {
                button.addEventListener(type, (ev) => ev.stopPropagation());
            }
            button.addEventListener("keydown", (ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    button.click();
                }
            });

            const text = document.createElement("div");
            text.className = "ytp-fullerscreen-edu-text";
            text.textContent = "Scroll for details";

            const chevron = document.createElement("div");
            chevron.className = "ytp-fullerscreen-edu-chevron";
            chevron.append(
                // Cropped to the arrow, so the layout sees only what is drawn.
                createNS("svg", { height: "100%", viewBox: "6 8.59 12 7.41", width: "100%" }, [
                    createNS("path", {
                        d: "M7.41,8.59L12,13.17l4.59-4.58L18,10l-6,6l-6-6L7.41,8.59z",
                        fill: "#fff",
                    }),
                ])
            );

            button.append(text, chevron);
            button.addEventListener("click", () => {
                eduScroll(0, 186, 500);
                if (!edu.clickedThisVideo) {
                    edu.clickedThisVideo = true;
                    eduBump("clicks");
                }
                updateEduButton();
            });

            if (!edu.button) {
                window.addEventListener("scroll", updateEduButton, { passive: true });
                window.addEventListener("resize", updateEduButton, { passive: true });
                // YouTube lays its controls out again some time after theater mode
                // or a resize; measure again then, and whenever the mouse brings the
                // controls up, at most once a frame.
                let queued = false;
                const queue = () => {
                    if (queued) return;
                    queued = true;
                    requestAnimationFrame(() => {
                        queued = false;
                        updateEduButton();
                    });
                };
                document.addEventListener("mousemove", queue, { passive: true });
                new ResizeObserver(queue).observe(controls);
            }
            edu.button = button;
            controls.append(button);
        }

        updateEduButton();
    }

    function registerEventListener() {
        window.addEventListener("mousemove", mouseNearToggle);
        window.addEventListener("keydown", onEscapePress, true);
        window.addEventListener("mouseout", (ev) => {
            if (ev.clientY <= 0) mouseNearHide();
        });
        window.addEventListener(
            "scroll",
            () => {
                if (!options.show_header_near.value) toggleHeader();
            },
            { passive: true }
        );
        element.search().addEventListener("focus", () => toggleHeader(true));
        element.search().addEventListener("blur", () => toggleHeader(false));
    }

    /**
     * @param {boolean} [force]
     */
    function applyTheaterMode(force) {
        const state = isTheater();

        if (theater === state && !force) return;

        const opt_ft = options.fullpage_theater;
        theater = state;
        fullpage = theater && opt_ft.value;

        setAttrValue(attr.theater, fullpage);
        setAttrValue(attr.hide_header, fullpage);
        setAttrValue(attr.show_title, fullpage && opt_ft.sub.show_title.value);
        setAttrValue(attr.no_scroll, theater && options.hide_scrollbar.value);
        setAttrValue(attr.hide_card, options.hide_cards.value);
        resizeWindow();
    }

    /**
     * @param {MutationRecord[]} mutations
     */
    function autoOpenTheater(mutations) {
        const attrs = [attr.role, attr.video_id, attrName];
        const watch = element.watch();

        if (
            !theater &&
            options.auto_theater_mode.value &&
            watch.getAttribute(attr.video_id) &&
            !watch.hasAttribute(attr.fullscreen) &&
            mutations.some((m) => attrs.includes(m.attributeName))
        ) {
            setTimeout(toggleTheater, 1);
        }
    }

    /**
     * @returns {boolean}
     */
    function isChatHidden() {
        const chat = document.getElementById("chat");
        const frame = chat?.querySelector("iframe");

        if (
            frame &&
            chat.offsetHeight &&
            frame.offsetHeight &&
            element.watch().hasAttribute("fixed-panels")
        ) {
            const styleChat = getComputedStyle(chat);

            if (
                styleChat.position === "fixed" &&
                styleChat.visibility !== "hidden" &&
                Number(styleChat.opacity)
            ) {
                return false;
            }
        }

        return !!chat;
    }

    let chatState = false;

    function observeChatChange() {
        const state = isChatHidden();

        if (state !== chatState) {
            setAttrValue(attr.chat_hidden, (chatState = state));
            resizeWindow();
        }
    }

    observer(observeChatChange);
    observer((_, observe) => {
        const watch = element.watch();

        if (watch) {
            observe.disconnect();
            observer(
                (mutations) => {
                    applyTheaterMode();
                    autoOpenTheater(mutations);
                    addScrollForDetails();
                },
                watch,
                { attributes: true }
            );
            watch.setAttribute(attrName, "");
            registerEventListener();
            addScrollForDetails();
        }
    });
})();
