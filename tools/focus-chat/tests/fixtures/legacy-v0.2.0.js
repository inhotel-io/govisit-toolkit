/*!
 * InHotel Agent Web Component
 * Drop-in <focus-chat agent_card_url="..."> 
 * 
 * Supports multiple attribute formats:
 * - snake_case: agent_card_url="..."
 * - camelCase: agentCardUrl="..."
 * - kebab-case: agent-card-url="..."
 * */

(function (window, document) {
  'use strict';

  // ========= Utility Functions =========
  // Normalize simple HTML tag or CSS selector:
  //  - "<h2>" -> "h2"
  //  - "H2"   -> "h2"
  //  - ".class", "#id", "h2.title" are returned as-is (except trimming)
  function normalizeTagOrSelector(raw) {
    if (raw == null) return '';
    let s = String(raw).trim();
    if (!s) return '';
    const angle = s.match(/^<\s*([a-z0-9-]+)\s*>$/i);
    if (angle) s = angle[1];
    if (/^[a-z0-9-]+$/i.test(s)) return s.toLowerCase();
    return s;
  }

  // Walk up to the nearest "container" ancestor (div/section/article/main/aside/nav/header/footer).
  // Falls back to the immediate parent; never returns the original node itself unless it has no parent.
  function findContainerAncestor(node) {
    if (!node) return null;
    const CONTAINERS = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'ASIDE', 'NAV', 'HEADER', 'FOOTER']);
    let p = node.parentElement || null;
    while (p) {
      if (CONTAINERS.has(p.tagName)) return p;
      p = p.parentElement;
    }
    return node.parentElement || null;
  }

  // Walk UP the tree; at each step, if that ancestor *contains* a descendant
  // matching target, return that matched node and the container we'll extract from.
  function findClosestUpwardContext(startNode, rawTarget) {
    if (!startNode || !rawTarget) return null;
    const target = normalizeTagOrSelector(rawTarget);
    if (!target) return null;

    // start at an element
    let el = (startNode.nodeType === 1 ? startNode : startNode.parentElement);
    while (el) {
      // 1) if the ancestor itself matches (e.g., sourceContext: "section"), use it
      let match = null;
      try { if (el.matches && el.matches(target)) match = el; } catch { }
      // 2) else look for the nearest descendant inside this ancestor
      if (!match) {
        try { match = el.querySelector(target); } catch { match = null; }
      }
      if (match) {
        // per spec: extract from the parent container of the matched element
        const container = findContainerAncestor(match) || match.parentElement || el;
        return { matchEl: match, containerEl: container, ancestorEl: el, searchMethod: 'upward-contains' };
      }
      el = el.parentElement;
    }
    return null;
  }

  // ========= Defaults =========
  const DEFAULTS = {
    BASE_URL: '',
    REQUEST_TIMEOUT_MS: 15000,
    MAX_CONTEXT_CHARS: 10000,
    VIEWPORT_MARGIN: 12,
    GLOBAL_HISTORY_KEY: 'inhotel_global_history',
    GLOBAL_HISTORY_LIMIT: 200,
    DEFAULT_AGENT_ID: '38573332-48c8-4fbc-b3ff-0c23ce0e84e3',
    BRAND_COLOR_DEFAULT: '#4F7DCB',

    // UI Configuration Defaults
    CONFIG_DEFAULTS: {
      fontFamily: "",
      headerColor: "white",
      headerBackgroundColor: "#465EA4",
      headerIconHoverBackgroundColor: "#34457A",
      title: "Ask a question",
      titleFontWeight: "500",
      titleFontSize: "16px",
      bodyBackgroundColor: "#F0F0F0",
      messageFontSize: "15px",
      assistantMessageColor: "#0F0F0F",
      assistantMessageBackgroundColor: "#FBFBFB",
      assistantMessageTextColor: "#0F0F0F",
      userMessageColor: "white",
      userMessageBackgroundColor: "#465EA4",
      userMessageTextColor: "white",
      inputFontSize: "15px",
      inputColor: "#0F0F0F",
      inputTextColor: "#0F0F0F",
      inputBackgroundColor: "white",
      inputMessagePlaceholder: "Ask me anything...",
      inputMessagePlaceholderColor: "#A6A6A6",
      sendButtonBackgroundColor: "#465EA4",
      sendButtonHoverBackgroundColor: "#34457A",
      brandingColor: "#424242",
      greeting: "",
      stream: true,
      sourceChannel: "",
      sourceContext: "",
      sourceTriggerSelector: ""
    }
  };
  // (settings fetching moved out; no default URL needed)

  // ========= Storage helpers =========
  function readGlobalHistory() {
    try {
      const raw = localStorage.getItem(DEFAULTS.GLOBAL_HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }
  function writeGlobalHistory(arr) {
    try { localStorage.setItem(DEFAULTS.GLOBAL_HISTORY_KEY, JSON.stringify(arr)); } catch { }
  }
  function appendGlobalMessage(entry) {
    try {
      const arr = readGlobalHistory();
      arr.push(entry);
      if (arr.length > 2000) arr.splice(0, arr.length - 2000);
      writeGlobalHistory(arr);
    } catch { }
  }

  // ========= Source Channel Detection =========
  function detectSourceChannel() {
    // Check for React Native first
    if (typeof navigator !== "undefined" && navigator.product === "ReactNative") {
      return "mobile_app";
    }

    // For browser environments (which should always be the case for focus-chat)
    if (typeof window !== "undefined" && typeof document !== "undefined") {
      try {
        // Distinguish between full web page and embedded surfaces
        if (window.top === window.self) {
          return "web.page"; // first-party website
        } else {
          // Embedded in an iframe or widget
          return "web.embed";
        }
      } catch {
        // Cross-origin access blocked → treat as embed
        return "web.embed";
      }
    }

    // Fallback for unknown environments (should not happen in practice)
    return "web.unknown";
  }

  // ========= Networking =========
  async function postChat(baseUrl, payload, timeoutMs = DEFAULTS.REQUEST_TIMEOUT_MS, signal) {
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    let finalSignal = controller.signal;
    let merged;
    if (signal) {
      merged = new AbortController();
      const abortMerged = () => { try { merged.abort(); } catch { } };
      try { signal.addEventListener('abort', abortMerged, { once: true }); } catch { }
      try { controller.signal.addEventListener('abort', abortMerged, { once: true }); } catch { }
      finalSignal = merged.signal;
    }
    let res;
    try {
      res = await fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        mode: 'cors',
        credentials: 'omit',
        signal: finalSignal
      });
    } catch (err) {
      clearTimeout(id);
      throw { networkError: true, message: err?.message || String(err) };
    }
    clearTimeout(id);

    const text = await res.text();
    let body;
    try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
    if (!res.ok) {
      throw { networkError: false, status: res.status, statusText: res.statusText, data: body };
    }
    return { data: body, status: res.status };
  }

  // SSE streaming for JSON-RPC responses. Calls onEvent(json) as each event arrives.
  async function streamJsonRpc(baseUrl, payload, onEvent, signal) {
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      'Cache-Control': 'no-cache'
    };
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      mode: 'cors',
      credentials: 'omit',
      keepalive: true,
      signal
    });
    if (!res.ok || !res.body) {
      const txt = await res.text().catch(() => '');
      throw { networkError: false, status: res.status, statusText: res.statusText, data: txt };
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/event-stream')) {
      const text = await res.text();
      let json; try { json = JSON.parse(text); } catch { json = { result: { response: { text: text } } }; }
      onEvent && onEvent(json);
      return json;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalJson = null;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.search(/\r?\n\r?\n/)) >= 0) {
        const sepLen = /\r\n\r\n/.test(buffer.slice(idx, idx + 4)) ? 4 : 2;
        const chunk = buffer.slice(0, idx);
        buffer = buffer.slice(idx + sepLen);
        const lines = chunk.split(/\r?\n/);
        const dataLines = lines.filter(l => l.startsWith('data:')).map(l => l.slice(5).trim());
        if (!dataLines.length) continue;
        const dataStr = dataLines.join('\n');
        if (!dataStr || dataStr === '[DONE]' || dataStr === '"[DONE]"') continue;
        let json;
        try { json = JSON.parse(dataStr); } catch { json = { result: { response: { text: dataStr } } }; }
        finalJson = json;
        try { onEvent && onEvent(json); } catch { }
      }
    }
    return finalJson || {};
  }

  function textFromParts(parts) {
    if (!Array.isArray(parts)) return '';
    return parts.map(p => (p?.text || p?.content || '')).filter(Boolean).join('');
  }
  function textFromArtifactUpdate(obj) {
    const arts = obj?.result?.artifact?.parts || obj?.artifact?.parts || [];
    return textFromParts(arts);
  }

  function extractAssistantText(data) {
    try {
      // 0) JSON-RPC streaming status-update: result.status.message.parts[].text
      const kind = data?.result?.kind || data?.kind;
      if (kind === 'status-update') {
        console.log('[InHotel extractAssistantText] status-update data structure:', JSON.stringify(data?.result?.status));
        const msg = data?.result?.status?.message;
        const txt = textFromParts(msg?.parts);
        console.log('[InHotel extractAssistantText] status-update extracted:', JSON.stringify(txt));
        if (txt) return txt;
      }
      // 0.5) JSON-RPC artifact-update (often final): artifact.parts[].text
      if (kind === 'artifact-update') {
        console.log('[InHotel extractAssistantText] artifact-update data structure:', JSON.stringify(data?.result?.artifact || data?.artifact));
        const txt = textFromArtifactUpdate(data);
        console.log('[InHotel extractAssistantText] artifact-update extracted:', JSON.stringify(txt));
        if (txt) return txt;
      }
      // 1) JSON-RPC { result: { response: { text } } }
      const t1 = data?.result?.response?.text;
      if (typeof t1 === 'string' && t1.trim()) return t1;
      // 2) JSON-RPC { result: { response: { message: { parts: [{text}] } } } }
      const parts2 = data?.result?.response?.message?.parts;
      if (Array.isArray(parts2)) {
        const txt = textFromParts(parts2).trim();
        if (txt) return txt;
      }
      // 3) JSON-RPC { result: { artifacts: [...] } } (preferred)
      const artsRes = Array.isArray(data?.result?.artifacts) ? data.result.artifacts : [];
      const resArt = artsRes.find(a => (a?.name || '').toLowerCase() === 'result') || artsRes[artsRes.length - 1];
      if (resArt && Array.isArray(resArt.parts)) {
        const txt = textFromParts(resArt.parts).trim();
        if (txt) return txt;
      }
      // 4) JSON-RPC { result: { history: [...] } } — stitch agent chunks together
      const hist = Array.isArray(data?.result?.history) ? data.result.history : [];
      if (hist.length) {
        const txt = hist
          .filter(m => (m?.role === 'agent' || m?.role === 'assistant'))
          .flatMap(m => Array.isArray(m?.parts) ? m.parts : [])
          .map(p => p?.text || p?.content || '')
          .filter(Boolean)
          .join('')
          .trim();
        if (txt) return txt;
      }
      // 5) Generic artifacts at top level (fallback)
      const arts = Array.isArray(data?.artifacts) ? data.artifacts : [];
      const resArtTop = arts.find(a => (a?.name || '').toLowerCase() === 'result');
      if (resArtTop && Array.isArray(resArtTop.parts)) {
        const txt = textFromParts(resArtTop.parts).trim();
        if (txt) return txt;
      }
      const anyTxt = textFromParts(arts.flatMap(a => Array.isArray(a?.parts) ? a.parts : [])).trim();
      if (anyTxt) return anyTxt;
      // 6) OpenAI-style choices
      const t5 = data?.choices?.[0]?.message?.content;
      if (typeof t5 === 'string' && t5.trim()) return t5;
      // 7) Raw string response
      if (typeof data === 'string' && data.trim()) return data;
    } catch { }
    // try { return JSON.stringify(data); } catch { return 'No response'; }
    return '';
  }

  // ========= Configuration helpers =========

  /**
   * Get an attribute value supporting multiple case formats (snake_case, camelCase, kebab-case)
   * @param {HTMLElement} element - The HTML element
   * @param {string} key - The base key name (in snake_case)
   * @returns {string|null} The attribute value or null if not found
   */
  function getAttributeValue(element, key) {
    if (!element || typeof element.getAttribute !== 'function') return null;

    // Try snake_case first (original format)
    let value = element.getAttribute(key);
    if (value !== null) return value;

    // Convert snake_case to camelCase
    const camelKey = key.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());
    value = element.getAttribute(camelKey);
    if (value !== null) return value;

    // Try kebab-case as fallback (for CSS-like attributes)
    const kebabKey = key.replace(/_/g, '-');
    value = element.getAttribute(kebabKey);
    if (value !== null) return value;

    return null;
  }

  /**
   * Get a configuration value supporting both camelCase and snake_case formats
   * @param {Object} config - The configuration object
   * @param {string} key - The base key name (in snake_case)
   * @param {*} defaultValue - Default value if not found
   * @returns {*} The configuration value
   */
  function getConfigValue(config, key, defaultValue = undefined) {
    if (!config || typeof config !== 'object') {
      // If no explicit default provided, try to get from CONFIG_DEFAULTS
      if (defaultValue === undefined) {
        const camelKey = key.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());
        return DEFAULTS.CONFIG_DEFAULTS[camelKey] || DEFAULTS.CONFIG_DEFAULTS[key];
      }
      return defaultValue;
    }

    // Try snake_case first
    if (config.hasOwnProperty(key)) return config[key];

    // Convert snake_case to camelCase
    const camelKey = key.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());
    if (config.hasOwnProperty(camelKey)) return config[camelKey];

    // Try kebab-case as fallback (for CSS-like properties)
    const kebabKey = key.replace(/_/g, '-');
    if (config.hasOwnProperty(kebabKey)) return config[kebabKey];

    // If no explicit default provided, try to get from CONFIG_DEFAULTS
    if (defaultValue === undefined) {
      return DEFAULTS.CONFIG_DEFAULTS[camelKey] || DEFAULTS.CONFIG_DEFAULTS[key];
    }

    return defaultValue;
  }

  function applyBrandColor(popup, headerBgColor, sendBgColor) {
    try {
      if (!popup) return;
      const headerColor = headerBgColor || DEFAULTS.BRAND_COLOR_DEFAULT;
      const sendColor = sendBgColor || headerColor;
      popup.dataset.brandColor = headerColor;
      const headerEl = popup.querySelector('.ih-header');
      const sendBtn = popup.querySelector('.ih-send');
      const textareaEl = popup.querySelector('textarea');
      if (headerEl) {
        headerEl.style.setProperty('background', headerColor, 'important');
        headerEl.style.setProperty('background-color', headerColor, 'important');
        headerEl.style.setProperty('background-image', 'none', 'important');
        headerEl.style.setProperty('border-color', headerColor, 'important');
        headerEl.style.setProperty('opacity', '1', 'important');
        headerEl.style.setProperty('filter', 'none', 'important');
      }
      if (sendBtn) {
        sendBtn.style.setProperty('background-color', sendColor, 'important');
        sendBtn.style.color = '#fff';
        sendBtn.style.border = 'none';
      }
      if (textareaEl) {
        // Set default border and remove outline
        textareaEl.style.outline = 'none';
        textareaEl.style.border = '1px solid rgba(0,0,0,0.06)';

        // Add focus event listener to change border color
        textareaEl.addEventListener('focus', () => {
          textareaEl.style.borderColor = headerColor;
        });
        textareaEl.addEventListener('blur', () => {
          textareaEl.style.borderColor = 'rgba(0,0,0,0.06)';
        });
      }
    } catch { }
  }

  function applyWidgetSettingsToPopup(popup, bodyEl, textareaEl, historyArr, settings) {
    try {
      if (!settings || !popup) return;
      const titleEl = popup.querySelector('.ih-title');
      const headerEl = popup.querySelector('.ih-header');
      const avatarBtn = popup.querySelector('.ih-avatar-btn');
      const sendBtn = popup.querySelector('.ih-send');
      const clearBtn = popup.querySelector('.ih-clear-history');
      const closeBtn = popup.querySelector('.ih-close');

      const title = getConfigValue(settings, 'title');
      if (title && titleEl) titleEl.textContent = String(title);
      if (titleEl) {
        const titleFontWeight = getConfigValue(settings, 'title_font_weight');
        titleEl.style.fontWeight = String(titleFontWeight);

        const titleFontSize = getConfigValue(settings, 'title_font_size');
        titleEl.style.fontSize = String(titleFontSize);
      }

      // Apply header colors (title and icons)
      const headerColor = getConfigValue(settings, 'header_color') || getConfigValue(settings, 'title_color');
      if (titleEl) {
        titleEl.style.color = String(headerColor);
      }

      // Apply the same color to all header SVG icons
      const headerIcons = [avatarBtn, clearBtn, closeBtn].filter(Boolean);
      headerIcons.forEach(icon => {
        if (icon) {
          icon.style.color = String(headerColor);
        }
      });

      // Apply custom body background color
      const brandingColor = getConfigValue(settings, 'body_background_color') || getConfigValue(settings, 'branding_color');
      if (brandingColor) {
        if (bodyEl) bodyEl.style.backgroundColor = String(brandingColor);

        // Apply the same background color to the input area to ensure consistency
        const inputArea = popup.querySelector('.ih-input-area');
        if (inputArea) inputArea.style.backgroundColor = String(brandingColor);
      }

      // Apply custom input box background color
      const inputBgColor = getConfigValue(settings, 'input_background_color');
      if (inputBgColor && textareaEl) {
        textareaEl.style.backgroundColor = String(inputBgColor);
      }

      // Set CSS custom properties for message colors on the popup element
      const assistantBgColor = getConfigValue(settings, 'assistant_message_background_color') ||
        getConfigValue(settings, 'assistant_message_bg_color')
      const assistantTextColor = getConfigValue(settings, 'assistant_message_color');
      const userBgColor = getConfigValue(settings, 'user_message_background_color') ||
        getConfigValue(settings, 'user_message_bg_color');
      const userTextColor = getConfigValue(settings, 'user_message_color')

      if (assistantBgColor) {
        popup.style.setProperty('--assistant-msg-color', String(assistantBgColor));
        // Apply to all existing assistant messages
        const assistantMsgs = bodyEl ? bodyEl.querySelectorAll('.ih-msg.assistant') : [];
        assistantMsgs.forEach(msg => {
          msg.style.backgroundColor = String(assistantBgColor);
        });
      }

      if (assistantTextColor) {
        popup.style.setProperty('--assistant-text-color', String(assistantTextColor));
        const assistantMsgs = bodyEl ? bodyEl.querySelectorAll('.ih-msg.assistant') : [];
        assistantMsgs.forEach(msg => {
          msg.style.color = String(assistantTextColor);
        });
      }

      if (userBgColor) {
        popup.style.setProperty('--user-msg-color', String(userBgColor));
        // Apply to all existing user messages
        const userMsgs = bodyEl ? bodyEl.querySelectorAll('.ih-msg.user') : [];
        userMsgs.forEach(msg => {
          msg.style.backgroundColor = String(userBgColor);
        });
      }

      if (userTextColor) {
        popup.style.setProperty('--user-text-color', String(userTextColor));
        const userMsgs = bodyEl ? bodyEl.querySelectorAll('.ih-msg.user') : [];
        userMsgs.forEach(msg => {
          msg.style.color = String(userTextColor);
        });
      }

      // Store colors for future messages
      if (popup) {
        if (assistantBgColor) popup._assistantMessageColor = String(assistantBgColor);
        if (userBgColor) popup._userMessageColor = String(userBgColor);
        if (assistantTextColor) popup._assistantTextColor = String(assistantTextColor);
        if (userTextColor) popup._userTextColor = String(userTextColor);
      }

      // Apply input placeholder text
      const placeholderText = getConfigValue(settings, 'input_message_placeholder') || getConfigValue(settings, 'new_message_placeholder');
      if (placeholderText && textareaEl) textareaEl.placeholder = String(placeholderText);

      // Apply input placeholder color
      const placeholderColor = getConfigValue(settings, 'input_message_placeholder_color');
      if (placeholderColor && textareaEl) {
        // Create a unique class name for this specific textarea to avoid conflicts
        const uniqueClass = 'ih-textarea-' + Math.random().toString(36).substr(2, 9);
        textareaEl.classList.add(uniqueClass);

        // Determine where to inject the style (shadow DOM or document head)
        const shadowRoot = popup._shadowRoot;
        let styleContainer = shadowRoot || document;
        let styleParent = shadowRoot || document.head;

        // Create or update style element for placeholder color
        let styleEl = styleContainer.getElementById ? styleContainer.getElementById('ih-placeholder-styles') : null;
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = 'ih-placeholder-styles';
          styleParent.appendChild(styleEl);
        }

        // Add the placeholder color rule with cross-browser support
        const placeholderRule = `
          .${uniqueClass}::placeholder { color: ${String(placeholderColor)} !important; }
          .${uniqueClass}::-webkit-input-placeholder { color: ${String(placeholderColor)} !important; }
          .${uniqueClass}::-moz-placeholder { color: ${String(placeholderColor)} !important; }
          .${uniqueClass}:-ms-input-placeholder { color: ${String(placeholderColor)} !important; }
        `;
        styleEl.textContent += placeholderRule;
      }

      // Apply input text color
      const inputTextColor = getConfigValue(settings, 'input_color');
      if (inputTextColor && textareaEl) {
        textareaEl.style.color = String(inputTextColor);
      }

      // Apply header background color and send button colors
      const headerBgColor = String(getConfigValue(settings, 'header_background_color') || getConfigValue(settings, 'title_background_color') || getConfigValue(settings, 'color'));
      const sendBgColor = getConfigValue(settings, 'send_button_background_color') || headerBgColor;
      const sendHoverBgColor = getConfigValue(settings, 'send_button_hover_background_color') || getConfigValue(settings, 'send_hover_background_color') || sendBgColor;

      applyBrandColor(popup, headerBgColor, sendBgColor);

      // NEW: configurable font family for popup elements
      const fontFamily = getConfigValue(settings, 'font_family');
      if (fontFamily) {
        popup.style.setProperty('--ih-font-family', String(fontFamily));
      }

      // NEW: configurable font sizes
      const messageFontSize = getConfigValue(settings, 'message_font_size');
      if (messageFontSize) {
        popup.style.setProperty('--message-font-size', String(messageFontSize));
        // Apply to existing messages
        const allMsgs = bodyEl ? bodyEl.querySelectorAll('.ih-msg') : [];
        allMsgs.forEach(msg => {
          msg.style.fontSize = String(messageFontSize);
        });
      }

      const inputFontSize = getConfigValue(settings, 'input_font_size');
      if (inputFontSize && textareaEl) {
        textareaEl.style.fontSize = String(inputFontSize);
      }

      // NEW: configurable header icon hover background
      const headerHover = getConfigValue(settings, 'header_icon_hover_background_color') || getConfigValue(settings, 'header_icon_hover_color');
      if (headerHover) {
        popup.style.setProperty('--header-icon-hover-bg', String(headerHover));
      }

      // NEW: configurable send button hover background color (handled via inline events to override inline !important)
      if (sendHoverBgColor && sendBtn) {
        popup.style.setProperty('--send-hover-color', String(sendHoverBgColor));
        try {
          sendBtn.addEventListener('mouseenter', () => { try { sendBtn.style.setProperty('background-color', String(sendHoverBgColor), 'important'); } catch { } });
          sendBtn.addEventListener('mouseleave', () => { try { sendBtn.style.setProperty('background-color', String(sendBgColor), 'important'); } catch { } });
        } catch { }
      }

      // NEW: configurable body color for "Powered by inHotel" text
      const bodyTextColor = getConfigValue(settings, 'branding_color');
      const brandingEl = popup.querySelector('.ih-branding');
      if (brandingEl) {
        brandingEl.style.color = String(bodyTextColor);
      }
      // Store the body text color for use in renderPoweredBy
      popup._bodyTextColor = String(bodyTextColor);


      const greeting = getConfigValue(settings, 'greeting');
      if (greeting && Array.isArray(historyArr) && historyArr.length === 0 && bodyEl) {
        if (!popup._greetingRendered && !bodyEl.querySelector('.ih-msg.assistant.greeting')) {
          const greet = String(greeting).trim();
          if (greet) {
            ensureMessagesColumnLayout(bodyEl);
            const d = document.createElement('div');
            d.className = 'ih-msg assistant greeting';
            d.textContent = greet;
            // Apply assistant message colors to greeting if configured
            if (assistantBgColor) {
              d.style.backgroundColor = String(assistantBgColor);
            }
            if (assistantTextColor) {
              d.style.color = String(assistantTextColor);
            }
            // Apply font size if configured
            if (messageFontSize) {
              d.style.fontSize = String(messageFontSize);
            }
            bodyEl.appendChild(d);
            popup._greetingRendered = true;
            // Update clear button visibility after adding greeting
            updateClearButtonVisibility(popup);
          }
        }
      }
      console.log('[InHotel] Widget settings applied to popup');
    } catch { }
  }
  function ensureMessagesColumnLayout(body) {
    try {
      if (!body) return;
      body.style.display = 'flex';
      body.style.flexDirection = 'column';
      body.style.flexWrap = 'nowrap';
      body.style.alignItems = 'stretch';
      body.style.gap = '8px';
      body.style.whiteSpace = 'normal';
    } catch { }
  }

  function deriveAgentBaseUrl(cardUrl) {
    try {
      if (!cardUrl) return '';
      const u = new URL(cardUrl, window.location.href);
      return `${u.protocol}//${u.hostname}/`;
    } catch { return ''; }
  }
  function parseInboxIdFromCardUrl(cardUrl) {
    try {
      if (!cardUrl) return null;
      const u = new URL(cardUrl, window.location.href);
      const host = (u.hostname || '').toLowerCase();
      // Expected like: <inbox-id>.agents.inhotel.io
      const firstLabel = host.split('.')[0];
      if (firstLabel && /[0-9a-f-]{8,}/i.test(firstLabel)) return firstLabel;
      // Fallback: try last path segment if looks like id
      const segs = (u.pathname || '').split('/').filter(Boolean);
      const last = segs[segs.length - 1];
      if (last && /[0-9a-f-]{8,}/i.test(last)) return last;
      return null;
    } catch { return null; }
  }
  function parseConfigAttr(el) {
    try {
      const raw = (el.getAttribute('config') || '').trim();
      console.log('[InHotel] Raw config attribute:', raw);
      if (!raw) return null;
      if (raw.startsWith('#')) {
        const node = document.querySelector(raw);
        const txt = node ? (node.textContent || '').trim() : '';
        console.log('[InHotel] Config from referenced element:', txt);
        return txt ? interpolateCssVarsInObject(JSON.parse(txt)) : null;
      }
      if (raw.startsWith('{') || raw.startsWith('[')) {
        console.log('[InHotel] Parsing inline JSON config...');
        const parsed = JSON.parse(raw);
        console.log('[InHotel] Parsed JSON config:', parsed);
        return interpolateCssVarsInObject(parsed);
      }
      return null;
    } catch (error) {
      console.error('[InHotel] Error parsing config attribute:', error, 'Raw config:', el.getAttribute('config'));
      return null;
    }
  }

  // ========= CSS Variable Resolution =========

  function interpolateCssVar(value) {
    if (typeof value !== 'string') return value;

    // Handle multiple CSS variables in a single string
    let result = value;
    let maxIterations = 10; // Prevent infinite loops

    while (maxIterations > 0) {
      // Check if the value contains CSS variable syntax
      const cssVarMatch = result.match(/var\(--([^,)]+)(?:,\s*([^)]+))?\)/);
      if (!cssVarMatch) break;

      const varName = cssVarMatch[1];
      const fallback = cssVarMatch[2]; // Optional fallback value
      const resolvedValue = getCssVar(`--${varName}`);

      // Use resolved value if available, otherwise use fallback, otherwise keep original
      const replacement = resolvedValue || fallback || `var(--${varName})`;

      // Replace the CSS variable with its resolved value
      result = result.replace(/var\(--[^,)]+(?:,\s*[^)]+)?\)/, replacement);
      maxIterations--;
    }

    return result;
  }

  function interpolateCssVarsInObject(obj) {
    if (obj === null || obj === undefined) return obj;

    if (typeof obj === 'string') {
      return interpolateCssVar(obj);
    }

    if (Array.isArray(obj)) {
      return obj.map(item => interpolateCssVarsInObject(item));
    }

    if (typeof obj === 'object') {
      const resolved = {};
      for (const [key, value] of Object.entries(obj)) {
        resolved[key] = interpolateCssVarsInObject(value);
      }
      return resolved;
    }

    return obj;
  }

  // ========= Context extraction =========
  function extractContext(elOrSelector, opts = {}) {
    const cfg = Object.assign({
      maxChars: DEFAULTS.MAX_CONTEXT_CHARS,
      includeMeta: true,
      includeImageAlts: true,
      includeDataAttrs: true
    }, opts);

    const el = (typeof elOrSelector === 'string')
      ? document.querySelector(elOrSelector)
      : (elOrSelector || document.body);

    const pageTitle = document.title || '';
    const metaDesc = (document.querySelector('meta[name="description"]') || {}).content || '';

    if (!el) {
      return {
        title: pageTitle,
        url: window.location.href,
        selector: null,
        summary: `Page title: ${pageTitle}\n${metaDesc}`.trim()
      };
    }

    const dataSummary = (el.getAttribute && el.getAttribute('data-summary')) || (el.dataset && el.dataset.inhotelSummary);
    if (dataSummary && dataSummary.trim()) {
      return {
        title: pageTitle,
        url: window.location.href,
        selector: getSelectorForElement(el),
        summary: `Source URL: ${window.location.href}\n${dataSummary.trim()}`
      };
    }

    function isVisible(node) {
      if (!node) return false;
      if (node.nodeType !== Node.ELEMENT_NODE) return true;
      const st = getComputedStyle(node);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
      if (node.getAttribute?.('aria-hidden') === 'true') return false;
      return true;
    }
    function textOf(node) { return node?.innerText ? node.innerText.trim() : ''; }
    function sanitizeText(s) {
      if (!s) return '';
      s = s.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/ig, '[redacted email]');
      s = s.replace(/(\+?\d{1,3}[-.\s]?)?(\(?\d{2,4}\)?[-.\s]?)?[\d\-.\s]{5,}/g, '[redacted phone]');
      s = s.replace(/\b\d{8,}\b/g, '[redacted id]');
      return s.replace(/\s+/g, ' ').trim();
    }
    function getSelectorForElement(elm) {
      if (!elm) return null;
      if (elm.id) return `#${elm.id}`;
      const classes = (elm.className || '').toString().split(/\s+/).filter(Boolean);
      if (classes.length) return `${elm.tagName.toLowerCase()}.${classes.slice(0, 2).join('.')}`;
      return elm.tagName.toLowerCase();
    }

    const parts = [];
    if (cfg.includeMeta) {
      if (pageTitle) parts.push(`Page title: ${pageTitle}`);
      if (metaDesc) parts.push(`Page description: ${metaDesc}`);
    }
    ['h1', 'h2', 'h3'].forEach(sel => {
      el.querySelectorAll(sel).forEach(h => { if (isVisible(h)) { const t = textOf(h); if (t) parts.push(t); } });
    });
    const nodes = Array.from(el.querySelectorAll('p, li'));
    for (let i = 0; i < nodes.length && parts.join(' ').length < cfg.maxChars; i++) {
      const n = nodes[i]; if (isVisible(n)) { const t = textOf(n); if (t) parts.push(t); }
    }
    if (cfg.includeImageAlts) {
      el.querySelectorAll('img[alt]').forEach(img => {
        const alt = img.getAttribute('alt') || '';
        if (alt && parts.join(' ').length < cfg.maxChars) parts.push(`Image alt: ${alt.trim()}`);
      });
    }
    if (cfg.includeDataAttrs) {
      const dataAttrs = [];
      Array.from(el.attributes || []).forEach(attr => {
        if (attr.name && attr.name.startsWith('data-')) {
          const val = (attr.value || '').trim();
          if (val) dataAttrs.push(`${attr.name.replace(/^data-/, '')}: ${val}`);
        }
      });
      if (dataAttrs.length) parts.push(`Metadata: ${dataAttrs.slice(0, 6).join(', ')}`);
    }

    if (parts.length === 0) {
      const t = textOf(el); if (t) parts.push(t);
    }
    let joined = sanitizeText(parts.filter(Boolean).join(' — '));
    if (joined.length > cfg.maxChars) joined = joined.slice(0, cfg.maxChars - 1) + '…';

    return {
      title: pageTitle,
      url: window.location.href,
      selector: getSelectorForElement(el),
      summary: `Source URL: ${window.location.href}\nSection summary: ${joined}`
    };
  }

  // NEW: Build an A2A DataPart for source context from config.source_context.
  // The algorithm: starting from anchorEl, ascend toward root to find the nearest ancestor whose tag matches
  // `contextTagOrSelector` (if it's a tag name). Once found, move one level up to its parent and extract all
  // visible text from that parent. The extracted text is bounded and marked as untrusted.
  function buildSourceContextPartFromConfig(anchorEl, contextTagOrSelector, maxChars = DEFAULTS.MAX_CONTEXT_CHARS) {
    try {
      const target = normalizeTagOrSelector(contextTagOrSelector);
      if (!anchorEl || !target) return null;

      const found = findClosestUpwardContext(anchorEl, target);
      if (!found) {
        console.log('[InHotel Context] No upward container found for', target, 'from', anchorEl);
        return null;
      }
      const { matchEl, containerEl, searchMethod } = found;
      const parent = containerEl;

      // Extract visible text from the chosen container
      let rawText = '';
      try {
        const clone = parent.cloneNode(true);
        clone.querySelectorAll('.ih-popup,.agent-panel,script,style,noscript').forEach(n => n.remove());
        rawText = (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
      } catch {
        rawText = (parent.innerText || parent.textContent || '').replace(/\s+/g, ' ').trim();
      }
      let bounded = rawText;
      if (bounded.length > maxChars) bounded = bounded.slice(0, maxChars - 1) + '…';

      const selector = parent?.id ? `#${parent.id}` : (parent?.tagName ? parent.tagName.toLowerCase() : null);
      return {
        kind: 'data',
        metadata: {
          purpose: 'source_context',
          trust: 'untrusted',
          source: 'dom',
          schema: 'web.source_context.v1'
        },
        data: {
          url: window.location.href,
          selector,
          context_rule: {
            source: 'source_context',
            target,                                  // normalized (e.g., "<h2>" → "h2")
            matched_tag: matchEl?.tagName?.toLowerCase() || null,
            parent_tag: parent?.tagName?.toLowerCase() || null,
            search_method: searchMethod,             // "upward-contains"
            extraction_method: 'parent'
          },
          text: bounded
        }
      };
    } catch {
      return null;
    }
  }

  // ========= Markdown processing =========
  function parseMarkdown(text) {
    if (!text || typeof text !== 'string') return '';

    // Split into lines for better processing
    const lines = text.split('\n');
    const processedLines = [];
    let inCodeBlock = false;
    let inList = false;
    let listItems = [];
    let currentParagraph = [];

    function flushParagraph() {
      if (currentParagraph.length > 0) {
        // Join lines with <br> for single line breaks within paragraph
        const content = currentParagraph.map(l => processInlineMarkdown(l)).join('<br>');
        processedLines.push(`<p>${content}</p>`);
        currentParagraph = [];
      }
    }

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];

      // Handle code blocks
      if (line.startsWith('```')) {
        flushParagraph();
        if (inCodeBlock) {
          processedLines.push('</code></pre>');
          inCodeBlock = false;
        } else {
          processedLines.push('<pre><code>');
          inCodeBlock = true;
        }
        continue;
      }

      if (inCodeBlock) {
        processedLines.push(line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
        continue;
      }

      // Handle lists
      const listMatch = line.match(/^[\s]*[-*+][\s]+(.*)$/) || line.match(/^[\s]*\d+\.[\s]+(.*)$/);
      if (listMatch) {
        flushParagraph();
        if (!inList) {
          inList = true;
          listItems = [];
        }
        listItems.push(`<li>${processInlineMarkdown(listMatch[1])}</li>`);
        continue;
      } else if (inList) {
        // End of list
        processedLines.push(`<ul>${listItems.join('')}</ul>`);
        inList = false;
        listItems = [];
      }

      // Handle headers
      if (line.startsWith('### ')) {
        flushParagraph();
        processedLines.push(`<h3>${processInlineMarkdown(line.slice(4))}</h3>`);
      } else if (line.startsWith('## ')) {
        flushParagraph();
        processedLines.push(`<h2>${processInlineMarkdown(line.slice(3))}</h2>`);
      } else if (line.startsWith('# ')) {
        flushParagraph();
        processedLines.push(`<h1>${processInlineMarkdown(line.slice(2))}</h1>`);
      } else if (line.trim() === '') {
        // Empty line - flush current paragraph
        flushParagraph();
      } else {
        // Regular text - add to current paragraph
        currentParagraph.push(line);
      }
    }

    // Flush any remaining paragraph
    flushParagraph();

    // Close any remaining list
    if (inList) {
      processedLines.push(`<ul>${listItems.join('')}</ul>`);
    }

    return processedLines.join('\n');
  }

  function processInlineMarkdown(text) {
    return text
      // Escape HTML first
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

      // Bold and italic
      .replace(/\*\*\*(.*?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/__(.*?)__/g, '<strong>$1</strong>')
      .replace(/_(.*?)_/g, '<em>$1</em>')

      // Inline code
      .replace(/`([^`]+)`/g, '<code>$1</code>')

      // Links
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  // Simpler markdown for compact cards - no block elements, just inline + line breaks
  function parseSimpleMarkdown(text) {
    if (!text || typeof text !== 'string') return '';

    // Split by double newlines to get "paragraphs"
    const paragraphs = text.split(/\n\n+/);

    return paragraphs.map(para => {
      // Within each paragraph, convert single newlines to <br>
      const lines = para.split('\n');
      return lines.map(line => processInlineMarkdown(line)).join('<br>');
    }).join('<br><br>');
  }

  // ========= Popup / messages =========
  function createPopup() {
    injectPopupStylesOnce();
    const popup = document.createElement('div');
    popup.className = 'ih-popup';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'false');
    popup.innerHTML = `
      <div class="ih-header">
        <button class="ih-avatar-btn header-icon" title="Toggle agent panel" aria-label="Toggle agent panel">
          <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" role="img" xmlns="http://www.w3.org/2000/svg">
            <g fill="none" fill-rule="evenodd">
              <g transform="translate(6,4)">
                <ellipse cx="26" cy="40" rx="22" ry="9" fill="currentColor" />
                <circle cx="26" cy="18" r="11" fill="currentColor" />
                <path d="M20 22c2 1.6 8 1.6 10 0" stroke="#ffffff" stroke-opacity="0.18" stroke-linecap="round" stroke-width="1.4" />
              </g>
            </g>
          </svg>
        </button>
        <div><div class="ih-title" style="font-weight:700">Ask a question</div></div>
        <div class="ih-header-spacer"></div>
        <button class="ih-clear-history header-icon" title="Clear history" aria-label="Clear history" style="display: none;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18m-2 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 5v6m4-6v6M9 6V4h6v2"/></svg>
        </button>
        <button class="ih-close header-icon" title="Close" aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" role="img" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4 L20 20 M20 4 L4 20"></path>
          </svg>
        </button>
      </div>
      <div class="ih-body" role="log" aria-live="polite"></div>
      <div class="ih-input-area">
        <div class="ih-input">
          <textarea placeholder="Type your question..." aria-label="Ask a question"></textarea>
          <button class="ih-send" aria-label="Send" title="Send">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" height="24" width="24" aria-hidden="true" focusable="false" role="img">
              <path d="M3 20V4l19 8L3 20Zm1.5 -2.325L18.1 12 4.5 6.25v4.2L10.55 12 4.5 13.5v4.175Z" stroke-width="0.5" fill="currentColor"></path>
            </svg>
          </button>
        </div>
        <div class="ih-branding"></div>
      </div>
    `;
    document.body.appendChild(popup);
    return popup;
  }

  function createIsolatedPopup() {
    // Create a shadow container for the popup
    const shadowContainer = document.createElement('div');
    shadowContainer.style.cssText = `
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      width: 100% !important;
      height: 100% !important;
      pointer-events: none !important;
      z-index: 999999 !important;
      background: transparent !important;
      border: none !important;
      margin: 0 !important;
      padding: 0 !important;
    `;
    shadowContainer.setAttribute('data-ih-overlay', '1');

    const shadowRoot = shadowContainer.attachShadow({ mode: 'open' });

    // Inject all required styles into shadow DOM
    const styleElement = document.createElement('style');
    styleElement.textContent = `
      ${getPopupStyles()}
      ${getTypingDotsStyles()}
      ${getAgentPanelStyles()}
    `;
    shadowRoot.appendChild(styleElement);

    // Create popup within shadow DOM
    const popup = document.createElement('div');
    popup.className = 'ih-popup';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'false');
    popup.style.pointerEvents = 'auto';
    popup.innerHTML = `
      <div class="ih-header">
        <button class="ih-avatar-btn header-icon" title="Toggle agent panel" aria-label="Toggle agent panel">
          <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" role="img" xmlns="http://www.w3.org/2000/svg">
            <g fill="none" fill-rule="evenodd">
              <g transform="translate(6,4)">
                <ellipse cx="26" cy="40" rx="22" ry="9" fill="currentColor" />
                <circle cx="26" cy="18" r="11" fill="currentColor" />
                <path d="M20 22c2 1.6 8 1.6 10 0" stroke="#ffffff" stroke-opacity="0.18" stroke-linecap="round" stroke-width="1.4" />
              </g>
            </g>
          </svg>
        </button>
        <div><div class="ih-title" style="font-weight:700">Ask a question</div></div>
        <div class="ih-header-spacer"></div>
        <button class="ih-clear-history header-icon" title="Clear history" aria-label="Clear history" style="display: none;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18m-2 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 5v6m4-6v6M9 6V4h6v2"/></svg>
        </button>
        <button class="ih-close header-icon" title="Close" aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" role="img" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4 L20 20 M20 4 L4 20"></path>
          </svg>
        </button>
      </div>
      <div class="ih-body" role="log" aria-live="polite"></div>
      <div class="ih-input-area">
        <div class="ih-input">
          <textarea placeholder="Type your question..." aria-label="Ask a question"></textarea>
          <button class="ih-send" aria-label="Send" title="Send">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" height="24" width="24" aria-hidden="true" focusable="false" role="img">
              <path d="M3 20V4l19 8L3 20Zm1.5 -2.325L18.1 12 4.5 6.25v4.2L10.55 12 4.5 13.5v4.175Z" stroke-width="0.5" fill="currentColor"></path>
            </svg>
          </button>
        </div>
        <div class="ih-branding"></div>
      </div>
    `;

    shadowRoot.appendChild(popup);
    document.body.appendChild(shadowContainer);

    // Store references for cleanup
    popup._shadowContainer = shadowContainer;
    popup._shadowRoot = shadowRoot;

    return popup;
  }
  function setPopupTitle(popup, label, sectionEl) {
    const el = popup.querySelector('.ih-title');
    if (label) { el.textContent = `Ask about ${label}`; return; }
    const guess = sectionEl?.querySelector?.('.section-title')?.textContent?.trim();
    el.textContent = 'Ask about ' + (guess || 'this section');
  }
  function renderMessage(body, role, text, updateClearButton = true) {
    if (!body) return;
    ensureMessagesColumnLayout(body);
    const d = document.createElement('div');
    d.className = 'ih-msg ' + (role === 'user' ? 'user' : 'assistant');

    // Process markdown for assistant messages, plain text for user messages
    if (role === 'assistant') {
      d.innerHTML = parseMarkdown(text);
    } else {
      d.textContent = text;
    }

    // Force vertical stacking regardless of host CSS
    d.style.display = 'block';
    d.style.alignSelf = role === 'user' ? 'flex-end' : 'flex-start';
    d.style.maxWidth = '90%';
    d.style.wordBreak = 'break-word';
    d.style.whiteSpace = 'pre-wrap';
    // Equal side margin but visually snap to the sides
    const sideMargin = '8px';
    if (role === 'user') {
      d.style.marginLeft = sideMargin;
      d.style.marginRight = '0';
    } else {
      d.style.marginLeft = '0';
      d.style.marginRight = sideMargin;
    }

    // Apply stored colors and font sizes to new messages
    const popupEl = body.closest('.ih-popup');
    if (role === 'user') {
      const customUserBgColor = popupEl && popupEl._userMessageColor;
      const customUserTextColor = popupEl && popupEl._userTextColor;
      if (!customUserBgColor) {
        // Only apply header background color if no custom user color is set
        try {
          const headerBgColor = (popupEl && popupEl.dataset && popupEl.dataset.brandColor) || DEFAULTS.BRAND_COLOR_DEFAULT;
          d.style.setProperty('background-color', headerBgColor, 'important');
          d.style.color = customUserTextColor || '#fff';
        } catch { }
      } else {
        if (customUserTextColor) {
          d.style.color = customUserTextColor;
        }
      }
    } else {
      // Assistant messages
      const customAssistantTextColor = popupEl && popupEl._assistantTextColor;
      if (customAssistantTextColor) {
        d.style.color = customAssistantTextColor;
      }
    }

    // Apply custom font size if configured
    const messageFontSize = popupEl && popupEl.style.getPropertyValue('--message-font-size');
    if (messageFontSize) {
      d.style.fontSize = messageFontSize;
    }

    body.appendChild(d);
    body.scrollTop = body.scrollHeight;

    // Update clear button visibility after adding a message (if requested)
    if (updateClearButton) {
      updateClearButtonVisibility(popupEl);
    }
  }

  function updateClearButtonVisibility(popup) {
    if (!popup) return;

    const clearBtn = popup.querySelector('.ih-clear-history');
    const body = popup.querySelector('.ih-body');

    if (!clearBtn || !body) return;

    // Check if there are any user messages (excluding greeting messages)
    const userMessages = body.querySelectorAll('.ih-msg.user');
    const hasUserMessages = userMessages.length > 0;

    // Show/hide the clear button based on whether there are user messages
    if (hasUserMessages) {
      clearBtn.style.display = 'inline-flex';
    } else {
      clearBtn.style.display = 'none';
    }
  }
  function createTypingNode() {
    injectTypingDotsStylesOnce();
    const container = document.createElement('div');
    container.className = 'ih-msg assistant typing';
    const dots = document.createElement('span'); dots.className = 'typing-dots';
    dots.innerHTML = '<span></span><span></span><span></span>';
    container.appendChild(dots);
    // Ensure typing indicator participates in vertical flow
    container.style.display = 'block';
    container.style.alignSelf = 'flex-start';
    container.style.maxWidth = '90%';
    return container;
  }
  function renderPoweredBy(popup, data) {
    const poweredByEl = popup.querySelector('.ih-branding');
    const provider = data?.provider;
    if (provider && provider.organization && provider.url) {
      poweredByEl.innerHTML = `Powered by <a href="${escapeHtml(provider.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(provider.organization)}</a>`;
    } else {
      poweredByEl.innerHTML = '';
    }

    // Apply body color styling if it was set
    if (popup._bodyTextColor) {
      poweredByEl.style.color = popup._bodyTextColor;
    }
  }

  // ========= Panel (compact agent card) =========
  const FALLBACK_IMG = 'https://cdn.prod.website-files.com/657ae60d92ed823479730a3f/67e2772cac1a28f7ecb42c65_person-default-profile-picture.webp';
  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }
  function findMetaExt(obj) {
    try {
      if (!obj?.capabilities?.extensions) return {};
      const ext = obj.capabilities.extensions.find(e => (e.uri || '').includes('inhotel-metadata') || (e.uri || '').includes('agent'));
      return ext?.params || {};
    } catch { return {}; }
  }
  function buildCompactCardHtml(data, id) {
    const meta = findMetaExt(data);
    const displayName = meta.displayName || meta.fullName || data?.name || id;
    const imageUrl = data?.iconUrl || meta.imageUrl || data?.imageUrl || FALLBACK_IMG;
    const backgroundImageUrl = meta.background_image_url;
    const org = (meta.organization && (typeof meta.organization === 'string' ? meta.organization : meta.organization.name)) || data?.provider?.organization || '';
    const role = meta.role || meta.position || meta.jobTitle || '';

    // For persona assistants, prioritize bio over generic description
    const isPersonaAssistant = meta.entityType === 'person';
    const description = isPersonaAssistant
      ? (meta.bio || data?.description || meta.tagline || '')
      : (data?.description || meta.bio || meta.tagline || '');

    const agentHref = `https://www.inhotel.io/agents/${encodeURIComponent(id)}/agent-card.html`;

    // Build background style if background image URL is available
    const backgroundStyle = backgroundImageUrl ?
      `style="background-image: url('${escapeHtml(backgroundImageUrl)}'); background-size: cover; background-position: center; background-repeat: no-repeat;"` : '';

    return `
      <div class="compact-card" role="group" aria-label="Agent card for ${escapeHtml(displayName)}">
        <div class="compact-header" ${backgroundStyle}>
          <a class="image-link" href="${escapeHtml(agentHref)}" target="_blank" rel="noopener noreferrer" aria-label="Open full agent card for ${escapeHtml(displayName)}">
            <img class="compact-img" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(displayName)}" onerror="this.onerror=null;this.src='${escapeHtml(FALLBACK_IMG)}'"/>
            <div class="display-overlay">${escapeHtml(displayName)}</div>
            ${org ? `<div class="org-overlay">${escapeHtml(org)}</div>` : ''}
          </a>
        </div>
        <div class="compact-body">
          <div class="role-only">${escapeHtml(role)}</div>
          <div class="desc">${parseSimpleMarkdown(description)}</div>
        </div>
      </div>
    `;
  }
  function clampDescToWholeLines(root) {
    try {
      const body = root.querySelector('.compact-body');
      const desc = root.querySelector('.desc');
      const role = root.querySelector('.role-only');
      if (!body || !desc) return;
      const lh = Math.round(parseFloat(getComputedStyle(desc).lineHeight)) || 16;
      const gs = getComputedStyle(body);
      const gap = parseFloat(gs.rowGap || gs.gap) || 6;
      const pt = parseFloat(gs.paddingTop) || 10;
      const pb = parseFloat(gs.paddingBottom) || 10;
      const inner = body.clientHeight - pt - pb;
      const rh = role ? role.getBoundingClientRect().height : 0;
      let lines = Math.floor(Math.max(0, inner - rh - gap) / lh);
      if (lines < 1) lines = 1;
      desc.style.display = '-webkit-box';
      desc.style.webkitBoxOrient = 'vertical';
      desc.style.webkitLineClamp = String(lines);
      desc.style.maxHeight = (lines * lh) + 'px';
    } catch { }
  }
  async function renderCompactCardInto(root, provided) {
    if (!root) return;
    root.innerHTML = '<div class="skeleton" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center"><div style="width:70px;height:70px;background:#eee;border-radius:8px"></div></div>';
    if (provided && typeof provided === 'object') {
      const id = (function () {
        try {
          const ext = provided.capabilities?.extensions?.find(e => (e.uri || '').includes('inhotel-metadata') || (e.uri || '').includes('agent'));
          return ext?.params?.assistant_interaction_profile_id || provided.documentationUrl?.split('/').pop?.() || provided.name || DEFAULTS.DEFAULT_AGENT_ID;
        } catch { return DEFAULTS.DEFAULT_AGENT_ID; }
      })();
      root.innerHTML = buildCompactCardHtml(provided, id);
      const cardRoot = root.querySelector('.compact-card');
      if (cardRoot) clampDescToWholeLines(cardRoot);
      const onResize = () => requestAnimationFrame(() => cardRoot && clampDescToWholeLines(cardRoot));
      window.addEventListener('resize', onResize);
      root._onResize = onResize;
      try { const ro = new ResizeObserver(onResize); ro.observe(cardRoot.querySelector('.compact-body')); root._ro = ro; } catch { }
      return;
    }
    const id = String(provided || DEFAULTS.DEFAULT_AGENT_ID);
    let data;
    try {
      const resp = await fetch(`https://backend.inhotel.io/agent/?assistant_interaction_profile_id=${encodeURIComponent(id)}`);
      data = resp.ok ? await resp.json() : { name: id, description: 'No description available', iconUrl: FALLBACK_IMG, role: '' };
    } catch {
      data = { name: id, description: 'No description available', iconUrl: FALLBACK_IMG, role: '' };
    }
    root.innerHTML = buildCompactCardHtml(data, id);
    const cardRoot = root.querySelector('.compact-card');
    if (cardRoot) clampDescToWholeLines(cardRoot);
    const onResize = () => requestAnimationFrame(() => cardRoot && clampDescToWholeLines(cardRoot));
    window.addEventListener('resize', onResize);
    root._onResize = onResize;
    try { const ro = new ResizeObserver(onResize); ro.observe(cardRoot.querySelector('.compact-body')); root._ro = ro; } catch { }
  }

  // ========= Popup positioning & drag =========
  let currentPopup = null;
  let currentAnchorRect = null;
  let repositionHandler = null;
  let currentAgentPanel = null;

  function getCssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  let __panelW = null;
  function panelWidth() {
    if (__panelW == null) __panelW = Math.min(parseInt(getCssVar('--agent-panel-w')) || 240, window.innerWidth - 48);
    return __panelW;
  }

  function smoothResizePopup(popup, targetOuter, onAfter) {
    if (!popup) return;
    const margin = DEFAULTS.VIEWPORT_MARGIN;
    const maxOuter = Math.max(120, window.innerHeight - margin * 2);
    const nextOuter = Math.min(targetOuter, maxOuter);

    const currOuter = popup.offsetHeight || 0;
    if (Math.abs(nextOuter - currOuter) < 1) {
      onAfter && onAfter();
      return;
    }

    const wasFixed = !!popup._shadowContainer;
    const baseY = wasFixed ? 0 : window.scrollY;

    // Read before writes
    const rect = popup.getBoundingClientRect();
    const currTopDoc = rect.top + baseY;
    const currBottomDoc = currTopDoc + currOuter;
    const delta = nextOuter - currOuter;

    // Keep header pinned by shifting top only if bottom would overflow
    const viewportBottom = baseY + window.innerHeight - margin;
    let newTopDoc = currTopDoc;
    const overflow = (currBottomDoc + delta) - viewportBottom;
    if (overflow > 0) newTopDoc = Math.max(baseY + margin, currTopDoc - overflow);

    // Animate height + top together
    const prevTransition = popup.style.transition;
    popup.style.willChange = 'height, top';
    popup.style.transition = 'height 140ms ease, top 140ms ease';

    if (wasFixed) {
      popup.style.position = 'fixed';
      popup.style.top = (newTopDoc - baseY) + 'px';
    } else {
      popup.style.top = newTopDoc + 'px';
    }
    popup.style.height = nextOuter + 'px';

    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      popup.style.transition = prevTransition || '';
      popup.style.willChange = '';
      popup.removeEventListener('transitionend', cleanup);
      onAfter && onAfter();
    };
    // fire cleanup on height/top transition, or fall back after ~180ms
    popup.addEventListener('transitionend', (e) => {
      if (e.target === popup && (e.propertyName === 'height' || e.propertyName === 'top')) cleanup();
    });
    setTimeout(cleanup, 200);
  }

  function positionPopup(popup, anchorRect) {
    if (!popup) return;
    if (popup._dontRepositionUntil && Date.now() < popup._dontRepositionUntil) return;

    const margin = DEFAULTS.VIEWPORT_MARGIN;
    const panelW = panelWidth();

    const maxW = Math.min(parseInt(getCssVar('--max-popup-w')) || 420, window.innerWidth - margin * 2);
    let usedW = Math.min(popup.offsetWidth || maxW, maxW);
    if ((popup._lockedWidth | 0) !== usedW) {
      popup.style.width = usedW + 'px';
      popup._lockedWidth = usedW;
    }

    const isFixed = !!popup._shadowContainer;
    let left = 0, top = 0;
    if (anchorRect && anchorRect._absolute) {
      // Drag-established anchor: already in the correct coordinate space
      left = Math.round(anchorRect.left);
      top = Math.round((anchorRect.bottom || (anchorRect.top + (anchorRect.height || 0))) + 8);
    } else if (anchorRect) {
      // When rendered in a fixed shadow overlay, use viewport coords directly (no scroll offsets)
      if (isFixed) {
        left = Math.round(anchorRect.left);
        top = Math.round(anchorRect.bottom + 8);
      } else {
        left = Math.round(anchorRect.left + window.scrollX);
        top = Math.round(anchorRect.bottom + window.scrollY + 8);
      }
    } else {
      if (isFixed) {
        left = margin;
        top = margin;
      } else {
        left = window.scrollX + margin;
        top = window.scrollY + margin;
      }
    }

    let pos = 'bottom';
    const popupH = popup.offsetHeight || 300;
    const anchorTopDoc = isFixed
      ? (anchorRect ? (anchorRect.top || 0) : 0)
      : ((anchorRect && anchorRect._absolute) ? (anchorRect.top || 0) : (anchorRect ? anchorRect.top + window.scrollY : 0));
    const anchorBottomDoc = isFixed
      ? (anchorRect ? (anchorRect.bottom || (anchorRect.top + (anchorRect.height || 0))) : 0)
      : ((anchorRect && anchorRect._absolute) ? (anchorRect.bottom || (anchorRect.top + (anchorRect.height || 0))) : (anchorRect ? anchorRect.bottom + window.scrollY : 0));
    const baseScrollY = isFixed ? 0 : window.scrollY;
    const baseScrollX = isFixed ? 0 : window.scrollX;
    const spaceBelow = (baseScrollY + window.innerHeight) - anchorBottomDoc;
    const spaceAbove = anchorTopDoc - baseScrollY;
    if (spaceBelow < popupH + 16 && spaceAbove > popupH + 16) {
      top = Math.round(anchorTopDoc - popupH - 8);
      pos = 'top';
    }

    const maxLeft = baseScrollX + window.innerWidth - usedW - margin;
    const minLeftDueToPanel = baseScrollX + margin + panelW;
    if (left < minLeftDueToPanel) left = Math.min(minLeftDueToPanel, maxLeft);
    if (left > maxLeft) left = maxLeft;
    if (left < baseScrollX + margin) left = baseScrollX + margin;

    const minTop = baseScrollY + margin;
    const maxTop = baseScrollY + window.innerHeight - popupH - margin;
    if (top < minTop) top = minTop;
    if (top > maxTop) top = maxTop;

    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
    popup.dataset.pos = pos;

    if (currentAgentPanel && currentAgentPanel._isOpen) {
      positionAgentPanel(currentAgentPanel, popup);
    }
  }
  function attachRepositionHandlers(popup, anchorRect) {
    detachRepositionHandlers();
    currentPopup = popup; currentAnchorRect = anchorRect;
    let rafId = null;
    const schedule = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!currentPopup || !currentAnchorRect) return;
        try { positionPopup(currentPopup, currentAnchorRect); } catch { }
      });
    };
    repositionHandler = schedule;
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
  }
  function detachRepositionHandlers() {
    if (repositionHandler) { window.removeEventListener('scroll', repositionHandler); window.removeEventListener('resize', repositionHandler); repositionHandler = null; }
    if (currentPopup && currentPopup._repositionInterval) { clearInterval(currentPopup._repositionInterval); delete currentPopup._repositionInterval; }
    currentPopup = null; currentAnchorRect = null;
  }

  function enableDrag(popupEl) {
    const header = popupEl.querySelector('.ih-header');
    if (!header) return;
    let dragging = false, startX = 0, startY = 0, startLeft = 0, startTop = 0, prevTransition = '';

    function clampFixed(l, t, popupW, popupH) {
      const margin = DEFAULTS.VIEWPORT_MARGIN;
      const minLeft = margin;
      const maxLeft = window.innerWidth - popupW - margin;
      const minTop = Math.max(margin, 20); // Ensure minimum 20px from top
      const maxTop = window.innerHeight - popupH - margin;
      if (l < minLeft) l = minLeft;
      if (l > maxLeft) l = maxLeft;
      if (t < minTop) t = minTop;
      if (t > maxTop) t = maxTop;
      return [l, t];
    }
    function onPointerDown(e) {
      if (e.type === 'mousedown' && e.button !== 0) return;
      if (e.target.closest('button,svg,textarea')) return;
      e.preventDefault();
      detachRepositionHandlers();
      dragging = true;
      popupEl._isDragging = true; // Set dragging flag
      window.__ihDraggingPopup = true;

      // Temporarily remove document click handler during dragging
      if (popupEl._docClickHandler) {
        document.removeEventListener('click', popupEl._docClickHandler);
      }

      prevTransition = popupEl.style.transition || '';
      popupEl.style.transition = 'none';
      const rect = popupEl.getBoundingClientRect();
      startLeft = rect.left; startTop = rect.top;
      const pt = (e.type === 'touchstart') ? e.touches[0] : e;
      startX = pt.clientX; startY = pt.clientY;
      popupEl.style.position = 'fixed';
      popupEl.style.left = `${startLeft}px`;
      popupEl.style.top = `${startTop}px`;
      document.addEventListener('mousemove', onPointerMove, { passive: false });
      document.addEventListener('mouseup', onPointerUp);
      document.addEventListener('touchmove', onPointerMove, { passive: false });
      document.addEventListener('touchend', onPointerUp);
    }
    function onPointerMove(e) {
      if (!dragging) return;
      e.preventDefault();
      const pt = e.type.startsWith('touch') ? e.touches[0] : e;
      const dx = pt.clientX - startX, dy = pt.clientY - startY;
      const popupW = popupEl.offsetWidth, popupH = popupEl.offsetHeight;
      let newLeft = Math.round(startLeft + dx), newTop = Math.round(startTop + dy);
      [newLeft, newTop] = clampFixed(newLeft, newTop, popupW, popupH);
      popupEl.style.left = newLeft + 'px';
      popupEl.style.top = newTop + 'px';

      if (currentAgentPanel && currentAgentPanel._isOpen) {
        const headerEl = popupEl.querySelector('.ih-header');
        const headerH = headerEl ? headerEl.offsetHeight : 40;
        const panelW = currentAgentPanel._panelWidth || panelWidth();
        const overlapAmount = Math.round(panelW * 0.05);
        let panelLeftPos = newLeft - panelW + overlapAmount;

        // Check if panel would go outside viewport on the left during dragging
        const margin = DEFAULTS.VIEWPORT_MARGIN;
        const minPanelLeft = margin;
        const maxPopupLeft = window.innerWidth - popupW - margin;

        if (panelLeftPos < minPanelLeft) {
          // Panel would go outside viewport, shift popup to the right
          const neededShift = minPanelLeft - panelLeftPos;
          const newPopupLeft = Math.min(newLeft + neededShift, maxPopupLeft);
          const shiftAmount = newPopupLeft - newLeft;

          if (shiftAmount > 0) {
            // Update popup position
            popupEl.style.left = newPopupLeft + 'px';

            // Recalculate panel position with the shifted popup
            panelLeftPos = newPopupLeft - panelW + overlapAmount;
          }
        }

        // Check if panel would go outside viewport on the bottom during dragging
        const panelHeight = currentAgentPanel.offsetHeight || 360;
        const maxPanelTop = window.innerHeight - panelHeight - margin;
        let panelTopPos = newTop + headerH;

        if (panelTopPos > maxPanelTop) {
          // Panel would go outside viewport on the bottom, adjust panel position
          panelTopPos = maxPanelTop;

          // Also adjust popup position if needed to maintain proper alignment
          const popupBottom = newTop + popupH;
          const maxPopupTop = window.innerHeight - popupH - margin;

          if (popupBottom > window.innerHeight - margin) {
            // Popup is also too low, adjust it
            const newPopupTop = Math.max(margin, maxPopupTop);
            popupEl.style.top = newPopupTop + 'px';

            // Recalculate panel top position with the adjusted popup
            panelTopPos = newPopupTop + headerH;

            // Recheck if panel still goes outside viewport
            if (panelTopPos > maxPanelTop) {
              panelTopPos = maxPanelTop;
            }
          }
        }

        currentAgentPanel.style.left = panelLeftPos + 'px';
        currentAgentPanel.style.top = panelTopPos + 'px';
      }
    }
    function onPointerUp() {
      if (!dragging) return;
      dragging = false;
      popupEl._isDragging = false; // Clear dragging flag

      // Restore document click handler after dragging
      if (popupEl._docClickHandler) {
        document.addEventListener('click', popupEl._docClickHandler);
      }

      // Set recently dragged flag to prevent immediate closure
      setTimeout(() => { window.__ihDraggingPopup = false; }, 250);
      popupEl._recentlyDragged = true;
      setTimeout(() => {
        popupEl._recentlyDragged = false;
      }, 300); // Keep flag for 300ms after dragging ends

      document.removeEventListener('mousemove', onPointerMove);
      document.removeEventListener('mouseup', onPointerUp);
      document.removeEventListener('touchmove', onPointerMove);
      document.removeEventListener('touchend', onPointerUp);

      const fixedLeft = parseFloat(popupEl.style.left || 0);
      const fixedTop = parseFloat(popupEl.style.top || 0);
      const isFixedOverlay = !!popupEl._shadowContainer;
      const absLeft = Math.round(fixedLeft + (isFixedOverlay ? 0 : window.scrollX));
      const absTop = Math.round(fixedTop + (isFixedOverlay ? 0 : window.scrollY));

      // Ensure the absolute position is within valid bounds
      const margin = DEFAULTS.VIEWPORT_MARGIN;
      const baseScrollY = isFixedOverlay ? 0 : window.scrollY;
      const validAbsTop = Math.max(baseScrollY + margin, absTop);

      if (isFixedOverlay) {
        popupEl.style.position = 'fixed';
        popupEl.style.left = fixedLeft + 'px';
        popupEl.style.top = fixedTop + 'px';
      } else {
        popupEl.style.position = 'absolute';
        popupEl.style.left = absLeft + 'px';
        popupEl.style.top = validAbsTop + 'px';
      }
      popupEl.style.transition = prevTransition;

      // Emergency fallback: ensure popup is visible after positioning
      setTimeout(() => {
        const rect = popupEl.getBoundingClientRect();
        const isVisible = rect.top >= 0 && rect.left >= 0 && rect.bottom <= window.innerHeight && rect.right <= window.innerWidth;

        if (!isVisible) {
          // Reset to a safe position at the bottom right
          const safeLeft = Math.max(12, window.innerWidth - popupEl.offsetWidth - 12);
          const safeTop = Math.max(12, window.innerHeight - popupEl.offsetHeight - 12);
          if (isFixedOverlay) {
            popupEl.style.left = safeLeft + 'px';
            popupEl.style.top = safeTop + 'px';
          } else {
            popupEl.style.left = (safeLeft + window.scrollX) + 'px';
            popupEl.style.top = (safeTop + window.scrollY) + 'px';
          }
        }
      }, 50);

      const fakeAnchor = {
        left: isFixedOverlay ? fixedLeft : absLeft,
        top: isFixedOverlay ? fixedTop : validAbsTop,
        bottom: (isFixedOverlay ? fixedTop : validAbsTop) + popupEl.offsetHeight,
        width: popupEl.offsetWidth,
        height: popupEl.offsetHeight,
        _absolute: true
      };
      popupEl._dontRepositionUntil = Date.now() + 600; // freeze reposition for 600ms
      popupEl._anchorRect = fakeAnchor;
      attachRepositionHandlers(popupEl, fakeAnchor);

      if (currentAgentPanel && currentAgentPanel._isOpen) {
        const headerEl = popupEl.querySelector('.ih-header');
        const headerH = headerEl ? headerEl.offsetHeight : 40;
        const panelW = currentAgentPanel._panelWidth || panelWidth();
        const overlapAmount = Math.round(panelW * 0.05);
        let panelLeftPos = absLeft - panelW + overlapAmount;

        // Check if panel would go outside viewport on the left
        const margin = DEFAULTS.VIEWPORT_MARGIN;
        const baseScrollX2 = isFixedOverlay ? 0 : window.scrollX;
        const minPanelLeft = baseScrollX2 + margin;
        const maxPopupLeft = baseScrollX2 + window.innerWidth - popupEl.offsetWidth - margin;

        if (panelLeftPos < minPanelLeft) {
          // Panel would go outside viewport, shift popup to the right
          const neededShift = minPanelLeft - panelLeftPos;
          const newPopupLeft = Math.min(absLeft + neededShift, maxPopupLeft);
          const shiftAmount = newPopupLeft - absLeft;

          if (shiftAmount > 0) {
            // Update popup position
            popupEl.style.left = newPopupLeft + 'px';

            // Recalculate panel position with the shifted popup
            panelLeftPos = newPopupLeft - panelW + overlapAmount;
          }
        }

        // Check if panel would go outside viewport on the bottom
        const panelHeight = currentAgentPanel.offsetHeight || 360;
        const baseScrollY2 = isFixedOverlay ? 0 : window.scrollY;
        const maxPanelTop = baseScrollY2 + window.innerHeight - panelHeight - margin;
        let panelTopPos = absTop + headerH;

        if (panelTopPos > maxPanelTop) {
          // Panel would go outside viewport on the bottom, adjust panel position
          panelTopPos = maxPanelTop;

          // Also adjust popup position if needed to maintain proper alignment
          const popupBottom = absTop + popupEl.offsetHeight;
          const maxPopupTop = baseScrollY2 + window.innerHeight - popupEl.offsetHeight - margin;

          if (popupBottom > baseScrollY2 + window.innerHeight - margin) {
            // Popup is also too low, adjust it
            const newPopupTop = Math.max(baseScrollY2 + margin, maxPopupTop);
            popupEl.style.top = newPopupTop + 'px';

            // Recalculate panel top position with the adjusted popup
            const newPopupTopDoc = Math.round(popupEl.getBoundingClientRect().top + baseScrollY2);
            panelTopPos = newPopupTopDoc + headerH;

            // Recheck if panel still goes outside viewport
            if (panelTopPos > maxPanelTop) {
              panelTopPos = maxPanelTop;
            }
          }
        }

        currentAgentPanel.style.left = panelLeftPos + 'px';
        currentAgentPanel.style.top = panelTopPos + 'px';
      }
    }

    header.addEventListener('mousedown', onPointerDown);
    header.addEventListener('touchstart', onPointerDown, { passive: false });
  }

  // ========= Agent panel open/close =========
  function getAgentPanelStyles() {
    return `
      .agent-panel{position:absolute;pointer-events:auto;width:var(--agent-panel-w,240px);min-height:360px;overflow:auto;background:var(--agent-panel-bg,#FDFAF7);border:1px solid rgba(10,20,30,0.06);box-shadow:0 28px 68px rgba(10,20,30,0.18), inset 0 14px 36px rgba(0,0,0,0.06);border-top-left-radius:12px;border-bottom-left-radius:12px;border-top-right-radius:0;border-bottom-right-radius:0;z-index:99998;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:0;opacity:0;transform:translateX(8px);transition:transform 140ms ease, opacity 140ms ease;background-clip:padding-box;box-sizing:border-box;color:#000;line-height:normal;text-transform:none;letter-spacing:normal}
      .agent-panel.visible{opacity:1;transform:translateX(0)}
      .compact-card-root{width:100%;height:100%;display:block;box-sizing:border-box}
      .compact-card{width:100%;height:100%;border-radius:0;box-shadow:none;overflow:hidden;background:#fff;display:flex;flex-direction:column;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Helvetica Neue,Arial;border:0;box-sizing:border-box}
      .compact-header{position:relative;flex:0 0 40%;min-height:120px;background:#f2f2f2;box-sizing:border-box;padding-top:8px;padding-left:0;padding-right:0;padding-bottom:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
      .image-link{display:block;width:100%;height:100%;text-decoration:none;color:inherit}
      .compact-img{height:100%;width:auto;max-width:100%;object-fit:cover;object-position:center;display:block;background:transparent;margin:0 auto}
      .display-overlay{position:absolute;left:10px;right:10px;bottom:22px;color:#000;font-weight:900;font-size:.95rem;line-height:1;letter-spacing:.2px;z-index:7;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;text-shadow:-1px -1px 0 #fff,1px -1px 0 #fff,-1px 1px 0 #fff,1px 1px 0 #fff,0 -1px 0 #fff,0 1px 0 #fff,-1px 0 0 #fff,1px 0 0 #fff}
      .org-overlay{position:absolute;left:0;right:0;bottom:0;z-index:5;display:flex;align-items:center;justify-content:flex-start;padding:2px 10px;height:16px;background:linear-gradient(90deg,rgba(0,0,0,0.62) 0%,rgba(0,0,0,0.38) 30%,rgba(0,0,0,0.18) 60%,rgba(0,0,0,0.08) 100%);color:#fff;font-size:11px;font-weight:700;-webkit-font-smoothing:antialiased;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .compact-body{padding:10px;display:flex;flex-direction:column;gap:6px;flex:1 1 auto;min-height:0;box-sizing:border-box;overflow:hidden;padding-right:calc(10px + 5%)}
      .role-only{font-size:12px;color:#2b3b3f;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .desc{font-size:12px;line-height:16px;display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;color:#4d5660;margin-top:2px;flex:1 1 auto}
    `;
  }

  function injectAgentPanelStylesOnce() {
    try {
      if (document.getElementById('ih-agent-panel-styles')) return;
      const css = getAgentPanelStyles();
      const style = document.createElement('style');
      style.id = 'ih-agent-panel-styles';
      style.type = 'text/css';
      style.appendChild(document.createTextNode(css));
      document.head.appendChild(style);
    } catch { }
  }

  function getTypingDotsStyles() {
    return `
      .typing-dots{display:inline-block;vertical-align:middle;height:18px}
      .typing-dots span{display:inline-block;width:6px;height:6px;margin:0 4px;background:var(--typing-dot,#6b7280);border-radius:50%;opacity:.3;transform:translateY(0);animation:ih-typing-dot 1s infinite ease-in-out}
      .typing-dots span:nth-child(2){animation-delay:.12s}
      .typing-dots span:nth-child(3){animation-delay:.24s}
      @keyframes ih-typing-dot{0%{transform:translateY(0);opacity:.3}50%{transform:translateY(-6px);opacity:1}100%{transform:translateY(0);opacity:.3}}
    `;
  }

  function injectTypingDotsStylesOnce() {
    try {
      if (document.getElementById('ih-typing-dots-styles')) return;
      const css = getTypingDotsStyles();
      const style = document.createElement('style');
      style.id = 'ih-typing-dots-styles';
      style.type = 'text/css';
      style.appendChild(document.createTextNode(css));
      document.head.appendChild(style);
    } catch { }
  }

  function getPopupStyles() {
    return `
      .ih-popup{position:absolute;width:min(420px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);background:#FDFAF7;border-radius:10px;box-shadow:0 10px 26px rgba(16,24,40,0.12);z-index:99999;display:flex;flex-direction:column;overflow:hidden;-webkit-overflow-scrolling:touch;touch-action:none;font-family:var(--ih-font-family, system-ui,-apple-system,"Segoe UI",Roboto,Arial);color:#000;line-height:normal;text-transform:none;letter-spacing:normal}
      .ih-header{padding:4px 12px;display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(0,0,0,0.06);background:linear-gradient(90deg,#BFC8E4,#DFE3F1);cursor:grab;user-select:none;flex-shrink:0}
      .ih-title{font-weight:400;font-size:17.5px;line-height:1}
      .header-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;cursor:pointer;border:none;background:transparent;padding:0;position:relative;color:#000;-webkit-tap-highlight-color:transparent}
      .header-icon svg{width:18px;height:18px;display:block;fill:currentColor}
      .header-icon:hover{background:var(--header-icon-hover-bg, rgba(0,0,0,0.05))}
      .ih-clear-history svg,.ih-close svg{fill:none;stroke:currentColor}
      .ih-header-spacer{flex:1 1 auto}
      .ih-body{display:flex;flex-direction:column;padding:10px;padding-bottom:0;overflow:auto;max-height:calc(100vh - 220px);gap:8px;flex:1;min-height:0}
      .ih-body:empty{padding:0}
      .ih-msg{padding:8px 10px;border-radius:8px;max-width:92%;line-height:1.35;white-space:pre-wrap;color:inherit}
      .ih-msg.user{background:var(--user-msg-color,#7E91C8);color:var(--user-text-color,#ffffff);align-self:flex-end}
      .ih-msg.assistant{background:var(--assistant-msg-color,#F6EEE4);color:var(--assistant-text-color,#000000);align-self:flex-start}
      .ih-msg.assistant h1,.ih-msg.assistant h2,.ih-msg.assistant h3{margin:8px 0 4px 0;font-weight:600;line-height:1.2}
      .ih-msg.assistant h1{font-size:1.2em}
      .ih-msg.assistant h2{font-size:1.1em}
      .ih-msg.assistant h3{font-size:1.05em}
      .ih-msg.assistant p{margin:4px 0;line-height:1.4}
      .ih-msg.assistant ul,.ih-msg.assistant ol{margin:4px 0;padding-left:20px}
      .ih-msg.assistant li{margin:2px 0}
      .ih-msg.assistant code{background:rgba(0,0,0,0.08);padding:2px 4px;border-radius:3px;font-family:Monaco,Consolas,'Courier New',monospace;font-size:0.9em}
      .ih-msg.assistant pre{background:rgba(0,0,0,0.05);padding:8px;border-radius:4px;overflow-x:auto;margin:4px 0}
      .ih-msg.assistant pre code{background:none;padding:0}
      .ih-msg.assistant a{color:#4F7DCB;text-decoration:underline}
      .ih-msg.assistant strong{font-weight:600}
      .ih-msg.assistant em{font-style:italic}
      .ih-input-area{padding:10px 10px 6px 10px;flex-shrink:0;background:inherit;display:flex;flex-direction:column}
    .ih-input{display:flex;gap:10px;align-items:center;margin:6px 0px}
      .ih-input textarea{flex:1;min-height:44px;max-height:120px;resize:none;padding:10px;border-radius:8px;border:1px solid rgba(0,0,0,0.06);box-sizing:border-box;line-height:1.4;background:#fff;outline:none;font-family:inherit}
      .ih-send{background:#7E91C8;border:none;color:white;width:44px;height:44px;padding:0;border-radius:50%;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
      .ih-send svg{width:20px;height:20px;display:block;color:white}
      .ih-send:hover{background:var(--send-hover-color, #7E91C8)}
      .ih-branding{font-size:12px;color:var(--muted, #666);line-height:1.2;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;align-self:center}
      .ih-branding a{color:inherit;text-decoration:none}
      .ih-branding a:hover{text-decoration:underline}
    `;
  }

  function injectPopupStylesOnce() {
    try {
      if (document.getElementById('ih-popup-styles')) return;
      const css = getPopupStyles();
      const style = document.createElement('style');
      style.id = 'ih-popup-styles';
      style.type = 'text/css';
      style.appendChild(document.createTextNode(css));
      document.head.appendChild(style);
    } catch { }
  }
  function createAgentPanel(popup, cardJsonOrFallback) {
    if (currentAgentPanel) return currentAgentPanel;

    // Check if popup is in shadow DOM
    if (popup._shadowRoot) {
      // Create panel in the same shadow root
      const panel = document.createElement('div');
      panel.className = 'agent-panel';
      panel.innerHTML = `<div class="compact-card-root" aria-hidden="true"></div>`;
      popup._shadowRoot.appendChild(panel);
      currentAgentPanel = panel;
    } else {
      // Create panel in document body (legacy)
      injectAgentPanelStylesOnce();
      const panel = document.createElement('div');
      panel.className = 'agent-panel';
      panel.innerHTML = `<div class="compact-card-root" aria-hidden="true"></div>`;
      document.body.appendChild(panel);
      currentAgentPanel = panel;
    }

    const root = currentAgentPanel.querySelector('.compact-card-root');
    renderCompactCardInto(root, cardJsonOrFallback);
    return currentAgentPanel;
  }
  function positionAgentPanel(panel, popup) {
    if (!panel || !popup) return;
    const header = popup.querySelector('.ih-header');
    const headerRect = header ? header.getBoundingClientRect() : { height: 40 };
    const popupInnerHeight = popup.clientHeight;
    const popRect = popup.getBoundingClientRect();
    const isFixed = !!popup._shadowContainer;

    // Use a single coordinate space: viewport for fixed overlay, document for legacy
    const baseX = isFixed ? 0 : window.scrollX;
    const baseY = isFixed ? 0 : window.scrollY;
    const popupLeft = Math.round(popRect.left + baseX);
    const popupTop = Math.round(popRect.top + baseY);

    const minPanelHeight = 360;
    const headerHeight = Math.round(headerRect.height);

    let availableInnerHeight = Math.max(0, popupInnerHeight - headerHeight);
    let desiredPanelHeight = Math.min(minPanelHeight, availableInnerHeight);

    // Keep your "grow to fit" behavior, but do it smoothly (one write)
    const inputAreaEl = popup.querySelector('.ih-input-area');
    const inputHeight = inputAreaEl ? inputAreaEl.offsetHeight : 0;
    const currInner = popup.clientHeight;
    const requiredInner = minPanelHeight + headerHeight + inputHeight;
    const extraInnerNeeded = requiredInner - currInner;
    if (extraInnerNeeded > 0) {
      if (!popup._originalHeight) popup._originalHeight = popup.style.height || '';
      const hardCap = window.innerHeight - DEFAULTS.VIEWPORT_MARGIN * 2;
      const targetOuter = Math.min(popup.offsetHeight + extraInnerNeeded, hardCap);
      // kick off a resize, but DO NOT bail — show the panel with current space
      smoothResizePopup(popup, targetOuter, () => {
        requestAnimationFrame(() => positionAgentPanel(panel, popup));
      });
    }
    availableInnerHeight = Math.max(0, popup.clientHeight - headerHeight - inputHeight);
    desiredPanelHeight = Math.min(minPanelHeight, Math.max(0, availableInnerHeight));

    // Position panel top aligned with the bottom of the main panel's header bar
    const top = popupTop + headerHeight;
    const panelW = panelWidth();
    panel._panelWidth = panelW;
    panel._popup = popup;

    panel.style.width = panelW + 'px';
    panel.style.top = top + 'px';
    panel.style.height = Math.max(0, desiredPanelHeight) + 'px';

    const popupW = popup.offsetWidth || 420;

    // Calculate panel position with 5% overlap
    const overlapAmount = Math.round(panelW * 0.05);
    let panelLeftPos = popupLeft - panelW + overlapAmount;

    // Check if panel would go outside viewport on the left
    const margin = DEFAULTS.VIEWPORT_MARGIN;
    const minPanelLeft = baseX + margin;
    const maxPopupLeft = baseX + window.innerWidth - popupW - margin;

    if (panelLeftPos < minPanelLeft) {
      // Panel would go outside viewport, shift popup to the right
      const neededShift = minPanelLeft - panelLeftPos;
      const newPopupLeft = Math.min(popupLeft + neededShift, maxPopupLeft);
      const shiftAmount = newPopupLeft - popupLeft;

      if (shiftAmount > 0) {
        // Update popup position
        popup.style.left = newPopupLeft + 'px';

        // Recalculate panel position with the shifted popup
        const newPopRect = popup.getBoundingClientRect();
        const newPopupLeftDoc = Math.round(newPopRect.left + baseX);
        panelLeftPos = newPopupLeftDoc - panelW + overlapAmount;
      }
    }

    // Check if panel would go outside viewport on the bottom
    const panelHeight = Math.max(0, desiredPanelHeight);
    const maxPanelTop = baseY + window.innerHeight - panelHeight - margin;
    let panelTopPos = top;

    if (panelTopPos > maxPanelTop) {
      // Panel would go outside viewport on the bottom, adjust panel position
      panelTopPos = maxPanelTop;

      // Also adjust popup position if needed to maintain proper alignment
      const popupBottom = popupTop + popup.offsetHeight;
      const maxPopupTop = baseY + window.innerHeight - popup.offsetHeight - margin;

      if (popupBottom > baseY + window.innerHeight - margin) {
        // Popup is also too low, adjust it
        const newPopupTop = Math.max(baseY + margin, maxPopupTop);
        popup.style.top = newPopupTop + 'px';

        // Recalculate panel top position with the adjusted popup
        const newPopRect = popup.getBoundingClientRect();
        const newPopupTopDoc = Math.round(newPopRect.top + baseY);
        panelTopPos = newPopupTopDoc + headerHeight;

        // Recheck if panel still goes outside viewport
        if (panelTopPos > maxPanelTop) {
          panelTopPos = maxPanelTop;
        }
      }
    }

    panel.style.left = panelLeftPos + 'px';
    panel.style.top = panelTopPos + 'px';
    panel.classList.add('visible');
  }
  function openAgentPanel(panel, popup) {
    if (!panel || !popup) return;
    // Panel positioning is already handled by positionAgentPanel
    // Just mark it as open
    panel._isOpen = true;
  }
  function closeAgentPanel(panel) {
    if (!panel || !panel._popup) return;
    const popup = panel._popup;
    panel._isOpen = false;

    // Restore popup to original size
    if (popup._originalHeight) {
      popup.style.height = popup._originalHeight;
      delete popup._originalHeight;
    } else {
      popup.style.height = '';
    }

    try {
      const root = panel.querySelector('.compact-card-root');
      try { root?._ro?.disconnect(); } catch { }
      if (root?._onResize) { try { window.removeEventListener('resize', root._onResize); } catch { } root._onResize = null; }
    } catch { }
    try { panel.remove(); } catch { }
    if (currentAgentPanel === panel) currentAgentPanel = null;
  }

  function cleanupAll() {
    // Close any registered popups cleanly
    try { ACTIVE_POPUPS && Array.from(ACTIVE_POPUPS).forEach(p => closePopup(p)); } catch { }
    // Belt-and-suspenders: remove any overlays not tracked
    try { document.querySelectorAll('[data-ih-overlay="1"]').forEach(el => { try { el.remove(); } catch { } }); } catch { }
    if (currentAgentPanel) { try { closeAgentPanel(currentAgentPanel); } catch { } currentAgentPanel = null; }
    detachRepositionHandlers();
    currentPopup = null; currentAnchorRect = null; repositionHandler = null;
  }

  // ========= Custom Element =========
  class InhotelAgent extends HTMLElement {
    constructor() {
      super();
      // Create shadow DOM for style isolation
      this.attachShadow({ mode: 'open' });
      // Host isolation and stable anchor box
      try {
        const iso = document.createElement('style');
        iso.textContent = `
          :host{
            all: initial;
            contain: layout paint size style;
            display: inline-block;
            width: 1px;
            height: 1px;
            background: transparent;
            border: 0;
            padding: 0;
            margin: 0;
            pointer-events: auto;
          }
          :host([hidden]){ display:none; }
        `;
        this.shadowRoot.appendChild(iso);
      } catch { }

    }

    disconnectedCallback() {
      const b = this.__ihBoundTrigger;
      if (b) {
        document.removeEventListener('click', b.onDocClick, true);
        this.__ihBoundTrigger = null;
      }
    }

    async __openFromTrigger(anchorEl) {
      // Prevent multiple opens in same tick
      if (this.__ihOpening) return;
      this.__ihOpening = true;
      setTimeout(() => { this.__ihOpening = false; }, 0);

      cleanupAll();

      const cfgFromAttr = parseConfigAttr(this) || {};
      const cardUrl = getAttributeValue(this, 'agent_card_url');
      let baseUrl = '';
      let allowStreamFromCard = undefined;
      let inboxId = null;

      // Derive inbox id from agent card URL ASAP (supports multiple attribute formats)
      if (!inboxId && cardUrl) inboxId = parseInboxIdFromCardUrl(cardUrl);

      // Find section element for context (no attribute needed)
      const sectionEl = (anchorEl || this).closest('.hotel-section') || (anchorEl || this).parentElement;
      const ctx = extractContext(sectionEl, { maxChars: DEFAULTS.MAX_CONTEXT_CHARS });

      // Fetch agent-card & resolve profile id + base_url + streaming
      let cardJson = null;
      let agentId = DEFAULTS.DEFAULT_AGENT_ID;
      try {
        if (cardUrl) {
          const resp = await fetch(cardUrl, { mode: 'cors' });
          if (resp.ok) {
            cardJson = await resp.json();
            // Resolve CSS variables in the entire card JSON
            cardJson = interpolateCssVarsInObject(cardJson);
            const extParams = cardJson?.capabilities?.extensions?.find(e => (e.uri || '').includes('inhotel-metadata') || (e.uri || '').includes('agent'))?.params;
            if (extParams?.assistant_interaction_profile_id) {
              agentId = extParams.assistant_interaction_profile_id;
            } else {
              const maybe = (cardJson.documentationUrl || '').split('/').pop();
              if (maybe && /[0-9a-f-]{8,}/i.test(maybe)) agentId = maybe;
            }
            // Get endpoint and streaming capability from card
            if (cardJson?.url) baseUrl = cardJson.url;
            if (cardJson?.capabilities && typeof cardJson.capabilities.streaming === 'boolean') {
              allowStreamFromCard = cardJson.capabilities.streaming;
            }
          } else {
            console.warn('Agent card fetch not ok', resp.status);
          }
        }
      } catch (err) {
        console.warn('Agent card fetch failed', err);
      }

      // Fill missing pieces from card
      if (!inboxId && agentId) inboxId = agentId;

      // NEW: choose effective sourceChannel override
      const sourceChannelOverride = getConfigValue(cfgFromAttr, 'source_channel');
      // NEW: compute a human-readable source trigger label
      const explicitLabel = getConfigValue(cfgFromAttr, 'source_trigger') && String(getConfigValue(cfgFromAttr, 'source_trigger')).trim();
      // NEW: allow selecting a node to derive the label (supports "h2" or "<h2>" or any CSS)
      const triggerSelRaw = getConfigValue(cfgFromAttr, 'source_trigger_selector');
      const triggerSel = triggerSelRaw ? normalizeTagOrSelector(triggerSelRaw) : '';
      const fallbackLabel = (anchorEl?.innerText || anchorEl?.textContent || '').replace(/\s+/g, ' ').trim();
      let chosenSourceTriggerLabel = explicitLabel || fallbackLabel || 'unknown';
      // Only use selector's text if no explicit source_trigger was provided
      if (triggerSel && !explicitLabel) {
        const up = findClosestUpwardContext(anchorEl || this, triggerSel);
        const triggerNode = up?.matchEl;
        const txt = triggerNode ? (triggerNode.innerText || triggerNode.textContent || '').trim() : '';
        if (txt) chosenSourceTriggerLabel = txt;
      }

      // Create popup with Shadow DOM isolation
      const popup = createIsolatedPopup();
      popup._hostEl = this;
      window.__ihOpenPopupHost = this;
      ACTIVE_POPUPS.add(popup);
      setPopupTitle(popup, '', sectionEl);

      // Render powered by section with provider info from agent card
      renderPoweredBy(popup, cardJson);

      if (!baseUrl) baseUrl = deriveAgentBaseUrl(cardUrl) || DEFAULTS.BASE_URL;
      if (!baseUrl) { console.error('Missing chat endpoint. Check agent card (url) or agent_card_url/agentCardUrl/agent-card-url attribute host.'); return; }
      if (inboxId) console.log('[InHotel] Derived inbox_id', inboxId);

      const body = popup.querySelector('.ih-body');
      const textarea = popup.querySelector('textarea');
      const sendBtn = popup.querySelector('.ih-send');
      const closeBtn = popup.querySelector('.ih-close');
      const clearBtn = popup.querySelector('.ih-clear-history');
      const avatarBtn = popup.querySelector('.ih-avatar-btn');

      const keyPart =
        (sectionEl?.id ||
          sectionEl?.dataset?.section ||
          'default').toLowerCase();
      const sessionKey = `inhotel_history_${agentId}_${keyPart}`;
      const contextIdKey = `inhotel_contextId_${agentId}_${keyPart}`;

      // Restore per-session history (do not render yet)
      let history = [];
      try { const raw = sessionStorage.getItem(sessionKey); if (raw) history = JSON.parse(raw); } catch { }

      // Restore contextId for session continuity
      let restoredContextId = null;
      try { restoredContextId = sessionStorage.getItem(contextIdKey); } catch { }

      // Resolve effective settings: prefer explicit config attr, then global prefetched, then card metadata
      let effectiveConfig = {};
      (function applyEffectiveConfig() {
        try {
          // 1) from global prefetch by inboxId (middle priority)
          const globalFlat = (inboxId && window.InhotelSettings && typeof window.InhotelSettings.getFlat === 'function')
            ? window.InhotelSettings.getFlat(inboxId)
            : null;
          // 2) from agent-card metadata (lowest priority)
          const metaParams = (cardJson && cardJson.capabilities && Array.isArray(cardJson.capabilities.extensions))
            ? ((cardJson.capabilities.extensions.find(e => (e.uri || '').includes('inhotel-metadata') || (e.uri || '').includes('agent')) || {}).params || {})
            : {};
          const cardName = metaParams.displayName || metaParams.fullName || cardJson?.name || null;
          const cardFlat = {};
          const metaColor = getConfigValue(metaParams, 'color');
          if (metaColor) cardFlat.color = metaColor;
          const metaGreeting = getConfigValue(metaParams, 'greeting');
          if (metaGreeting) cardFlat.greeting = metaGreeting;
          const metaPlaceholder = getConfigValue(metaParams, 'new_message_placeholder');
          if (metaPlaceholder) cardFlat.new_message_placeholder = metaPlaceholder;
          // 3) merge priority: element config > global prefetch > card-derived
          const fromElement = (cfgFromAttr && typeof cfgFromAttr === 'object') ? cfgFromAttr : {};
          const merged = Object.assign({}, cardFlat || {}, globalFlat || {}, fromElement);
          if (!merged.title && cardName) merged.title = `Ask ${cardName}`;
          // Ensure we have a color - use default if none provided
          if (!merged.color) merged.color = DEFAULTS.BRAND_COLOR_DEFAULT;
          // Resolve CSS variables in the merged config
          const resolvedMerged = interpolateCssVarsInObject(merged);
          // Store the merged config for use in send function
          effectiveConfig = resolvedMerged;
          applyWidgetSettingsToPopup(popup, body, textarea, history, resolvedMerged);
        } catch { }
      })();

      // Now render history with correct brand color (skip individual clear button updates)
      history.forEach(m => renderMessage(body, m.role, m.content, false));

      // Set initial clear button visibility based on history
      updateClearButtonVisibility(popup);

      // Position popup next to the anchor element (prefer a visible wrapper if anchor is 0x0)
      function getStableAnchorRect(el) {
        if (!el || !el.getBoundingClientRect) return this.getBoundingClientRect();
        let r = el.getBoundingClientRect();
        if ((r.width || 0) < 1 && (r.height || 0) < 1) {
          const wrapper = el.closest('.agent-chat-button,[role="button"],.cta,button,a,[data-inhotel-open]') || el.parentElement || document.body;
          r = wrapper.getBoundingClientRect();
        }
        return r;
      }

      // Mark the anchor so positioning heuristics recognize it
      try { anchorEl?.classList?.add('agent-chat-button'); } catch { }

      const rect = getStableAnchorRect(anchorEl || this);
      popup._anchorRect = rect;
      positionPopup(popup, rect);
      attachRepositionHandlers(popup, rect);

      try { textarea?.focus({ preventScroll: true }); } catch { try { textarea?.focus(); } catch { } }

      // Controls
      closeBtn.addEventListener('click', () => {
        closePopup(popup);
      });

      setTimeout(() => {
        const onDocClick = (e) => {
          // Don't close popup if it's currently being dragged or recently dragged
          // Never treat avatar/panel clicks as outside
          if (e.target?.closest?.('.ih-avatar-btn')) return;
          if (e.target?.closest?.('.agent-panel')) return;
          if (popup._isDragging || popup._recentlyDragged) return;

          // Check if click is inside shadow DOM container using composedPath for shadow DOM awareness
          const path = e.composedPath ? e.composedPath() : [];
          const insidePopup = path.length > 0 ?
            ((popup._shadowContainer && path.includes(popup._shadowContainer)) || path.includes(popup)) :
            // Fallback for browsers without composedPath
            (popup._shadowContainer ? popup._shadowContainer.contains(e.target) : popup.contains(e.target));
          const insidePanel = currentAgentPanel ? (path.length ? path.includes(currentAgentPanel) : currentAgentPanel.contains(e.target)) : false;
          const isOnHostEl = (e.target === this) || (path.length && path.includes(this));

          if (!insidePopup && !insidePanel && !isOnHostEl) {
            if (popup._shadowContainer) {
              popup._shadowContainer.remove();
            } else {
              popup.remove();
            }
            detachRepositionHandlers();
            if (currentAgentPanel) { try { currentAgentPanel.remove(); } catch { } currentAgentPanel = null; }
            document.removeEventListener('click', onDocClick);
          }
        };
        document.addEventListener('click', onDocClick);
        // Store the handler reference for potential removal during drag
        popup._docClickHandler = onDocClick;
      }, 80);

      avatarBtn.addEventListener('click', (evA) => {
        evA.stopPropagation();
        if (!currentAgentPanel) {
          const panel = createAgentPanel(popup, cardJson || agentId);
          positionAgentPanel(panel, popup);
          openAgentPanel(panel, popup);
          try { avatarBtn.classList.add('active'); } catch { }
        } else {
          try { currentAgentPanel._avatarBtn?.classList?.remove('active'); } catch { }
          closeAgentPanel(currentAgentPanel);
        }
      });

      let currentContextId = restoredContextId; // Use restored contextId if available
      if (currentContextId) console.log('[InHotel Session] Restored contextId from storage:', currentContextId);
      clearBtn.addEventListener('click', (evClear) => {
        evClear.stopPropagation();
        try {
          sessionStorage.removeItem(sessionKey);
          sessionStorage.removeItem(contextIdKey); // Also clear contextId
          const global = readGlobalHistory().filter(e => e.assistant_id !== agentId);
          writeGlobalHistory(global);
          body.innerHTML = '';
          console.log('History cleared.');
          history = [];
          currentContextId = null; // Reset contextId when clearing history
          // Update clear button visibility after clearing
          updateClearButtonVisibility(popup);
        } catch (e) {
          console.error('Clear history error', e);
          console.error('Failed to clear history.');
        }
      });

      // Dragging
      enableDrag(popup);

      // Send flow
      let inflight = false;
      let currentSourceTrigger = chosenSourceTriggerLabel; // Use the computed trigger label
      async function send() {
        const userText = (textarea.value || '').trim();
        if (!userText || inflight) return;
        inflight = true;

        renderMessage(body, 'user', userText);
        textarea.value = '';

        history.push({ role: 'user', content: userText, timestamp: new Date().toISOString() });
        try { sessionStorage.setItem(sessionKey, JSON.stringify(history.slice(-20))); } catch { }
        appendGlobalMessage({ role: 'user', content: userText, timestamp: new Date().toISOString(), assistant_id: null });

        const typingNode = createTypingNode();
        body.appendChild(typingNode);
        body.scrollTop = body.scrollHeight;
        const assistantNode = document.createElement('div');
        assistantNode.className = 'ih-msg assistant';
        assistantNode.textContent = '';

        // Apply font size to streaming assistant node
        const messageFontSize = popup.style.getPropertyValue('--message-font-size');
        if (messageFontSize) {
          assistantNode.style.fontSize = messageFontSize;
        }

        let accumulated = '';

        // Build source_context part if configured
        const ctxSelector = getConfigValue(effectiveConfig, 'source_context');
        const sourceContextPart = ctxSelector
          ? buildSourceContextPartFromConfig(anchorEl || this, ctxSelector, DEFAULTS.MAX_CONTEXT_CHARS)
          : null;

        // Debug logging for context extraction
        if (ctxSelector) {
          console.log('[InHotel Context] source_context selector:', ctxSelector);
          console.log('[InHotel Context] anchor element:', anchorEl || this);
          console.log('[InHotel Context] extracted context part:', sourceContextPart);
        }

        // Prepare the text part
        let userTextToSend = userText;

        const globalHistory = readGlobalHistory();
        const recentGlobal = globalHistory.slice(-DEFAULTS.GLOBAL_HISTORY_LIMIT).map(m => ({
          role: m.role, content: m.content, timestamp: m.timestamp, assistant_id: m.assistant_id || null
        }));

        const rpcId = String(Date.now());
        const messageId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : ('msg-' + Math.random().toString(16).slice(2));
        const sessionHistory = (history || []).slice(-20).map((m, idx) => ({
          messageId: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (`h-${Date.now()}-${idx}-${Math.random().toString(16).slice(2)}`),
          role: m.role === 'assistant' ? 'agent' : 'user',
          parts: [{ kind: 'text', text: String(m.content || '') }]
        }));

        // Build message parts
        const parts = [];
        if (sourceContextPart) parts.push(sourceContextPart);
        parts.push({ kind: 'text', text: userTextToSend });

        const payload = {
          jsonrpc: '2.0',
          id: rpcId,
          method: 'message/stream',
          params: {
            stream: true,
            message: {
              messageId: messageId,
              contextId: currentContextId,
              role: 'user',
              parts: parts,
              history: sessionHistory
            },
            metadata: {
              sourceChannel: sourceChannelOverride || detectSourceChannel(),
              sourceTrigger: currentSourceTrigger,
              flowProfile: "focus-chat"
            }
          }
        };

        try {
          // Streaming preference: card.capabilities.streaming overrides; else config flag; default true
          const allowStream = (allowStreamFromCard !== undefined ? allowStreamFromCard : (getConfigValue(effectiveConfig, 'stream') ?? getConfigValue(effectiveConfig, 'streaming')));
          const useSse = allowStream !== false;
          console.log(useSse ? 'Connecting…' : 'Sending request...');
          console.log('[InHotel Streaming] Starting request, useSse:', useSse, 'baseUrl:', baseUrl);
          console.log('[InHotel Streaming] Payload:', JSON.stringify(payload, null, 2));
          if (useSse && typeof ReadableStream !== 'undefined') {
            // Start streaming; append assistant bubble on first token
            let gotAnyToken = false;
            let appendedAssistant = false;
            console.log('[InHotel Streaming] Starting SSE stream...');
            await streamJsonRpc(baseUrl, payload, (json) => {
              console.log('[InHotel Streaming] Raw event received:', json);

              const kind = json?.result?.kind || json?.kind || '';
              console.log('[InHotel Streaming] Event kind:', kind);
              // Capture contextId from response for session continuity
              const responseContextId = json?.result?.contextId || json?.result?.context_id || json?.result?.task?.contextId || json?.result?.task?.context_id;
              if (responseContextId && !currentContextId) {
                currentContextId = responseContextId;
                console.log('[InHotel Session] Captured contextId:', currentContextId);
                // Persist contextId to sessionStorage for popup reopens
                try { sessionStorage.setItem(contextIdKey, currentContextId); } catch { }
              }

              // Filter out task submission events (these just confirm the task was submitted)
              if (kind === 'task') {
                const taskState = json?.result?.status?.state;
                if (taskState === 'submitted') {
                  console.log('[InHotel Streaming] Skipping task submission event');
                  return;
                }
              }

              // 1) Final artifact-update usually contains the whole text → replace bubble w/ markdown
              if (kind === 'artifact-update') {
                console.log('[InHotel Streaming] Processing artifact-update');
                const full = textFromArtifactUpdate(json) || extractAssistantText(json) || '';
                console.log('[InHotel Streaming] Artifact full text length:', full.length, 'preview:', full.slice(0, 100));
                if (!appendedAssistant) {
                  body.appendChild(assistantNode);
                  appendedAssistant = true;
                  console.log('[InHotel Streaming] Appended assistant node for artifact-update');
                }
                accumulated = full;
                assistantNode.innerHTML = parseMarkdown(full);
                body.scrollTop = body.scrollHeight;
                if (typingNode?.isConnected) { try { typingNode.remove(); } catch { } }
                gotAnyToken = true;
                console.log('[InHotel Streaming] artifact-update processed, accumulated length:', accumulated.length);
                return;
              }

              // 2) Incremental status-updates carry token-ish text in status.message.parts[].text
              if (kind === 'status-update') {
                console.log('[InHotel Streaming] Processing status-update');

                // Check if this is a system/status message that should be filtered out
                const isSystemMessage = (function () {
                  const statusState = json?.result?.status?.state;
                  const isFinal = json?.result?.final;
                  const messageText = json?.result?.status?.message?.parts?.[0]?.text || '';

                  // Filter out completion status updates
                  if (statusState === 'completed' || statusState === 'submitted') {
                    console.log('[InHotel Streaming] Filtering out completion status:', statusState);
                    return true;
                  }

                  // Filter out system messages like "Running the flow..."
                  const systemMessages = [
                    'running the flow',
                    'processing',
                    'starting',
                    'initializing',
                    'loading',
                    'thinking',
                    'working'
                  ];

                  if (systemMessages.some(msg => messageText.toLowerCase().includes(msg))) {
                    console.log('[InHotel Streaming] Filtering out system message:', messageText);
                    return true;
                  }

                  return false;
                })();

                if (isSystemMessage) {
                  console.log('[InHotel Streaming] Skipping system/status message');
                  return;
                }

                const piece = extractAssistantText(json) || '';
                console.log('[InHotel Streaming] Status-update piece:', JSON.stringify(piece));
                if (piece) {
                  gotAnyToken = true;
                  accumulated += piece;
                  if (!appendedAssistant) {
                    body.appendChild(assistantNode);
                    appendedAssistant = true;
                    console.log('[InHotel Streaming] Appended assistant node for status-update');
                  }
                  // show raw as-it-comes for snappy feel
                  assistantNode.textContent = accumulated;
                  body.scrollTop = body.scrollHeight;
                  if (typingNode?.isConnected) { try { typingNode.remove(); } catch { } }
                  console.log('[InHotel Streaming] status-update processed, accumulated length:', accumulated.length);
                } else {
                  console.log('[InHotel Streaming] status-update had no extractable text');
                }
                return;
              }

              // 3) Any other token-like payloads (defensive)
              console.log('[InHotel Streaming] Processing fallback for kind:', kind || 'unknown');
              const fallback = extractAssistantText(json) || '';
              console.log('[InHotel Streaming] Fallback extracted text:', JSON.stringify(fallback));
              if (fallback) {
                gotAnyToken = true;
                accumulated += fallback;
                if (!appendedAssistant) {
                  body.appendChild(assistantNode);
                  appendedAssistant = true;
                  console.log('[InHotel Streaming] Appended assistant node for fallback');
                }
                assistantNode.textContent = accumulated;
                body.scrollTop = body.scrollHeight;
                if (typingNode?.isConnected) { try { typingNode.remove(); } catch { } }
                console.log('[InHotel Streaming] fallback processed, accumulated length:', accumulated.length);
              } else {
                console.log('[InHotel Streaming] No text extracted from event, raw JSON:', JSON.stringify(json));
              }
            });
            // After streaming is complete, convert to markdown
            console.log('[InHotel Streaming] Stream complete. gotAnyToken:', gotAnyToken, 'accumulated length:', accumulated.length);
            if (gotAnyToken && accumulated) {
              // If the final artifact already replaced it, this is a no-op.
              // Otherwise, upgrade the raw bubble to markdown.
              if (!assistantNode.innerHTML || assistantNode.innerHTML === assistantNode.textContent) {
                console.log('[InHotel Streaming] Converting accumulated text to markdown');
                assistantNode.innerHTML = parseMarkdown(accumulated);
              } else {
                console.log('[InHotel Streaming] Skipping markdown conversion, already processed by artifact-update');
              }
            }
            if (!gotAnyToken) {
              console.log('[InHotel Streaming] No tokens received via SSE, falling back to POST');
              const res = await postChat(baseUrl, payload, DEFAULTS.REQUEST_TIMEOUT_MS);
              const assistantText = extractAssistantText(res && res.data) || '';
              console.log('[InHotel Streaming] Fallback POST response:', assistantText.slice(0, 100));
              if (typingNode && typingNode.isConnected) typingNode.remove();
              // render as a normal assistant message
              renderMessage(body, 'assistant', assistantText);
              history.push({ role: 'assistant', content: assistantText, timestamp: new Date().toISOString() });
            } else {
              console.log('[InHotel Streaming] Adding streamed content to history');
              history.push({ role: 'assistant', content: accumulated, timestamp: new Date().toISOString() });
            }
          } else {
            const res = await postChat(baseUrl, payload, DEFAULTS.REQUEST_TIMEOUT_MS);
            const assistantText = extractAssistantText(res && res.data);
            if (typingNode && typingNode.isConnected) typingNode.remove();
            renderMessage(body, 'assistant', assistantText || '');
            history.push({ role: 'assistant', content: assistantText, timestamp: new Date().toISOString() });
          }
          try { sessionStorage.setItem(sessionKey, JSON.stringify(history.slice(-20))); } catch { }
          appendGlobalMessage({ role: 'assistant', content: (accumulated || history[history.length - 1]?.content || ''), timestamp: new Date().toISOString(), assistant_id: agentId });

          console.log('Message delivered.');
        } catch (err) {
          typingNode.remove();
          console.error('Chat error:', err);
          if (err.networkError) {
            console.error(`Network error: ${err.message}. Possible CORS, wrong BASE_URL, or network down. See Console/Network.`);
          } else {
            const preview = (err.data && (err.data.error || err.data.message || err.data.raw))
              ? JSON.stringify(err.data).slice(0, 800)
              : 'no body';
            console.error(`Request failed: ${err.status || '??'} ${err.statusText || ''}. Response: ${preview}`);
          }
        } finally {
          inflight = false;
        }
      }

      sendBtn.addEventListener('click', () => {
        send();
      });
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          send();
        }
      });
    }

    connectedCallback() {
      const hostEl = this;
      const shadowRoot = this.shadowRoot;

      // Install a hidden tip-btn inside shadow DOM
      try {
        if (!shadowRoot.querySelector('button.tip-btn')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tip-btn';
          btn.style.display = 'none';
          console.log('[InHotel] Creating tip button in shadow DOM for:', hostEl.id || hostEl.tagName);

          // Add click handler to tip button
          btn.addEventListener('click', (e) => {
            console.log('[InHotel] Tip button clicked, delegating to host element');
            e.stopPropagation();
            // Trigger the host element's click handler
            hostEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
          });

          shadowRoot.appendChild(btn);
        }
      } catch (error) {
        console.error('[InHotel] Error creating tip button:', error);
      }

      // Parse config now, so we can read source_trigger_selector
      const cfgFromAttr = parseConfigAttr(this) || {};
      const selector = String(getConfigValue(cfgFromAttr, 'source_trigger_selector') || '').trim();

      if (selector && !this.__ihBoundTrigger) {
        const onDocClick = (ev) => {
          // Find a matching element in the composed path
          const path = ev.composedPath ? ev.composedPath() : [ev.target];
          let match = null;
          for (const node of path) {
            if (node && node.nodeType === 1 && typeof node.matches === 'function') {
              if (node.matches(selector) || (node.closest && node.closest(selector))) {
                match = node.matches(selector) ? node : node.closest(selector);
                break;
              }
            }
          }
          if (!match) return;

          // Modified-clicks (new tab etc.) should preserve default
          const isModified = ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button === 1;
          if (!isModified) ev.preventDefault();

          // Open using the matched element as the ANCHOR
          this.__openFromTrigger(match);
        };

        document.addEventListener('click', onDocClick, true);
        this.__ihBoundTrigger = { selector, onDocClick };
      }

      // Add click listener to the host element for backward compatibility (when no source_trigger_selector)
      console.log('[InHotel] Adding click listener to host element:', hostEl.id || hostEl.tagName);

      const clickHandler = async (ev) => {
        // If a deterministic selector exists, we'll let document-level handler call us
        if (selector) return;

        ev.preventDefault();
        console.log('[InHotel] focus-chat element clicked:', hostEl.id || hostEl.tagName, 'Event source:', ev.target);
        // Use the new __openFromTrigger method with the host element as anchor
        this.__openFromTrigger(this);
      };

      hostEl.addEventListener('click', clickHandler);

      // Store reference for debugging
      hostEl._ihClickHandler = clickHandler;
      console.log('[InHotel] Click handler attached, testing...', hostEl._ihClickHandler ? 'SUCCESS' : 'FAILED');
    }
  }

  // Register standards-compliant element
  if (!customElements.get('focus-chat')) {
    customElements.define('focus-chat', InhotelAgent);
  }

  // ========= New Source Trigger System =========
  // Each <focus-chat> element now handles its own source_trigger_selector via per-component delegation.
  // The config.source_trigger_selector specifies which element(s) should trigger this chat popup.
  // This replaces the old data-focus-chat/aria-controls delegation system.

  window.addEventListener('resize', () => { __panelW = null; });

  window.addEventListener('beforeunload', () => {
    detachRepositionHandlers();
    if (currentAgentPanel) try { currentAgentPanel.remove(); } catch { }
  });

  // ========= Registry & centralized closer =========
  const ACTIVE_POPUPS = (window.__ihActivePopups ||= new Set());

  // Debug function to reset all chat states
  window.resetFocusChats = function () {
    console.log('[InHotel Debug] Resetting all focus-chat states...');

    // Clear global state
    window.__ihOpenPopupHost = null;
    window.__ihDraggingPopup = false;

    // Clear all popup references
    ACTIVE_POPUPS.clear();

    // Reset all focus-chat elements
    document.querySelectorAll('focus-chat').forEach(el => {
      el.__ihOpening = false;
      el.__ihDelegating = false;
      console.log('[InHotel Debug] Reset element:', el.id || el.tagName);
    });

    // Remove any existing popups
    document.querySelectorAll('.ih-popup, [data-ih-overlay="1"]').forEach(el => {
      try { el.remove(); } catch { }
    });

    console.log('[InHotel Debug] All states reset. You can now test triggers.');
  };

  function closePopup(popup) {
    try {
      if (!popup) return;
      try { popup._abort?.abort(); } catch { }
      if (popup._docClickHandler) {
        try { document.removeEventListener('click', popup._docClickHandler); } catch { }
        popup._docClickHandler = null;
      }
      if (popup === currentPopup) detachRepositionHandlers();
      if (currentAgentPanel && currentAgentPanel._popup === popup) {
        try { closeAgentPanel(currentAgentPanel); } catch { }
      }
      if (window.__ihOpenPopupHost === popup._hostEl) window.__ihOpenPopupHost = null;
      try {
        if (popup._shadowContainer) popup._shadowContainer.remove();
        else popup.remove();
      } catch { }
      ACTIVE_POPUPS.delete(popup);
    } catch { }
  }

  // Expose helper functions for testing and debugging
  window.InhotelFocusChat = window.InhotelFocusChat || {};
  window.InhotelFocusChat.getAttributeValue = getAttributeValue;
  window.InhotelFocusChat.getConfigValue = getConfigValue;

})(window, document);
