/*!
 * InHotel Agent Web Component
 * Drop-in <agent card_url="..."> 
 * */

(function (window, document) {
  'use strict';

  // ========= Defaults =========
  const DEFAULTS = {
    BASE_URL: '',
    REQUEST_TIMEOUT_MS: 15000,
    MAX_CONTEXT_CHARS: 1600,
    VIEWPORT_MARGIN: 12,
    GLOBAL_HISTORY_KEY: 'inhotel_global_history',
    GLOBAL_HISTORY_LIMIT: 200,
    DEFAULT_AGENT_ID: '38573332-48c8-4fbc-b3ff-0c23ce0e84e3',
    BRAND_COLOR_DEFAULT: '#4F7DCB',
    INCLUDE_PAGE_CONTEXT: false,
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

  // ========= Networking =========
  async function postChat(baseUrl, payload, timeoutMs = DEFAULTS.REQUEST_TIMEOUT_MS) {
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        mode: 'cors',
        credentials: 'omit',
        signal: controller.signal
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
  async function streamJsonRpc(baseUrl, payload, onEvent) {
    // Note: some headers like `Connection`, `Host`, `Transfer-Encoding`
    // cannot be set by browsers. These are the *useful & allowed* ones:
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      'Cache-Control': 'no-cache'        // hint proxies to not buffer
    };
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      mode: 'cors',
      credentials: 'omit',
      // keepalive helps if the page is navigating, harmless otherwise
      keepalive: true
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
    try { return JSON.stringify(data); } catch { return 'No response'; }
  }

  // (settings helpers removed; handled externally)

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

      if (settings.title && titleEl) titleEl.textContent = String(settings.title);
      if (titleEl) {
        // Use configurable title font weight, defaulting to '700' for backward compatibility
        const titleFontWeight = settings.title_font_weight || settings.titleFontWeight || '700';
        titleEl.style.fontWeight = String(titleFontWeight);

        // Use configurable title font size, defaulting to '17.5px' for backward compatibility
        const titleFontSize = settings.title_font_size || settings.titleFontSize || '17.5px';
        titleEl.style.fontSize = String(titleFontSize);
      }

      // Apply header colors (title and icons)
      const headerColor = settings.header_color || settings.headerColor || settings.title_color || settings.titleColor || '#000';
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
      if (settings.body_background_color || settings.bodyBackgroundColor || settings.body_color || settings.bodyColor) {
        const bodyColor = settings.body_background_color || settings.bodyBackgroundColor || settings.body_color || settings.bodyColor;
        if (bodyEl) bodyEl.style.backgroundColor = String(bodyColor);

        // Apply the same background color to the input area and status area to ensure consistency
        const inputArea = popup.querySelector('.ih-input');
        if (inputArea) inputArea.style.backgroundColor = String(bodyColor);

        const statusArea = popup.querySelector('.ih-status');
        if (statusArea) statusArea.style.backgroundColor = String(bodyColor);
      }

      // Apply custom input box background color
      if (settings.input_background_color || settings.inputBackgroundColor || settings.input_color || settings.inputColor) {
        const inputColor = settings.input_background_color || settings.inputBackgroundColor || settings.input_color || settings.inputColor;
        if (textareaEl) textareaEl.style.backgroundColor = String(inputColor);
      }

      // Set CSS custom properties for message colors on the popup element
      // Support both old and new naming conventions for backward compatibility
      const assistantBgColor = settings.assistant_message_background_color || settings.assistantMessageBackgroundColor ||
        settings.assistant_message_bg_color || settings.assistantMessageBgColor ||
        settings.assistant_message_color || settings.assistantMessageColor;
      const assistantTextColor = settings.assistant_message_color || settings.assistantMessageColor ||
        settings.assistant_message_text_color || settings.assistantMessageTextColor;
      const userBgColor = settings.user_message_background_color || settings.userMessageBackgroundColor ||
        settings.user_message_bg_color || settings.userMessageBgColor ||
        settings.user_message_color || settings.userMessageColor;
      const userTextColor = settings.user_message_color || settings.userMessageColor ||
        settings.user_message_text_color || settings.userMessageTextColor;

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
      const placeholderText = settings.input_message_placeholder || settings.inputMessagePlaceholder || settings.new_message_placeholder || settings.newMessagePlaceholder;
      if (placeholderText && textareaEl) textareaEl.placeholder = String(placeholderText);

      // Apply input text color
      const inputColor = settings.input_color || settings.inputColor;
      if (inputColor && textareaEl) {
        textareaEl.style.color = String(inputColor);
      }

      // Apply header background color and send button colors
      const headerBgColor = String(settings.header_background_color || settings.headerBackgroundColor || settings.title_background_color || settings.titleBackgroundColor || settings.color || DEFAULTS.BRAND_COLOR_DEFAULT);
      const sendBgColor = settings.send_button_background_color || settings.sendButtonBackgroundColor || headerBgColor;
      const sendHoverBgColor = settings.send_button_hover_background_color || settings.sendButtonHoverBackgroundColor || settings.send_hover_background_color || settings.sendHoverBackgroundColor || sendBgColor;

      applyBrandColor(popup, headerBgColor, sendBgColor);

      // NEW: configurable font family for popup elements
      const fontFamily = settings.font_family || settings.fontFamily || settings['font-family'];
      if (fontFamily) {
        popup.style.setProperty('--ih-font-family', String(fontFamily));
      }

      // NEW: configurable font sizes
      const messageFontSize = settings.message_font_size || settings.messageFontSize;
      if (messageFontSize) {
        popup.style.setProperty('--message-font-size', String(messageFontSize));
        // Apply to existing messages
        const allMsgs = bodyEl ? bodyEl.querySelectorAll('.ih-msg') : [];
        allMsgs.forEach(msg => {
          msg.style.fontSize = String(messageFontSize);
        });
      }

      const inputFontSize = settings.input_font_size || settings.inputFontSize;
      if (inputFontSize && textareaEl) {
        textareaEl.style.fontSize = String(inputFontSize);
      }

      // NEW: configurable header icon hover background
      const headerHover = settings.header_icon_hover_background_color || settings.headerIconHoverBackgroundColor ||
        settings.header_icon_hover_color || settings.headerIconHoverColor || settings['header-icon-hover-bg'];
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


      if (settings.greeting && Array.isArray(historyArr) && historyArr.length === 0 && bodyEl) {
        if (!popup._greetingRendered && !bodyEl.querySelector('.ih-msg.assistant.greeting')) {
          const greet = String(settings.greeting).trim();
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
            const messageFontSize = settings.message_font_size || settings.messageFontSize;
            if (messageFontSize) {
              d.style.fontSize = String(messageFontSize);
            }
            bodyEl.appendChild(d);
            popup._greetingRendered = true;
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
      if (!raw) return null;
      if (raw.startsWith('#')) {
        const node = document.querySelector(raw);
        const txt = node ? (node.textContent || '').trim() : '';
        return txt ? interpolateCssVarsInObject(JSON.parse(txt)) : null;
      }
      if (raw.startsWith('{') || raw.startsWith('[')) return interpolateCssVarsInObject(JSON.parse(raw));
      return null;
    } catch { return null; }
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

  // ========= Markdown processing =========
  function parseMarkdown(text) {
    if (!text || typeof text !== 'string') return '';

    // Split into lines for better processing
    const lines = text.split('\n');
    const processedLines = [];
    let inCodeBlock = false;
    let inList = false;
    let listItems = [];

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];

      // Handle code blocks
      if (line.startsWith('```')) {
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
        processedLines.push(`<h3>${processInlineMarkdown(line.slice(4))}</h3>`);
      } else if (line.startsWith('## ')) {
        processedLines.push(`<h2>${processInlineMarkdown(line.slice(3))}</h2>`);
      } else if (line.startsWith('# ')) {
        processedLines.push(`<h1>${processInlineMarkdown(line.slice(2))}</h1>`);
      } else if (line.trim() === '') {
        // Empty line - paragraph break
        processedLines.push('');
      } else {
        // Regular paragraph
        processedLines.push(`<p>${processInlineMarkdown(line)}</p>`);
      }
    }

    // Close any remaining list
    if (inList) {
      processedLines.push(`<ul>${listItems.join('')}</ul>`);
    }

    return processedLines.join('\n').replace(/\n\n+/g, '\n');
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
        <button class="ih-clear-history header-icon" title="Clear history" aria-label="Clear history">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18m-2 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 5v6m4-6v6M9 6V4h6v2"/></svg>
        </button>
        <button class="ih-close header-icon" title="Close" aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" role="img" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4 L20 20 M20 4 L4 20"></path>
          </svg>
        </button>
      </div>
      <div class="ih-body" role="log" aria-live="polite"></div>
      <div class="ih-input">
        <textarea placeholder="Type your question..." aria-label="Ask a question"></textarea>
        <button class="ih-send" aria-label="Send" title="Send">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" height="24" width="24" aria-hidden="true" focusable="false" role="img">
            <path d="M3 20V4l19 8L3 20Zm1.5 -2.325L18.1 12 4.5 6.25v4.2L10.55 12 4.5 13.5v4.175Z" stroke-width="0.5" fill="currentColor"></path>
          </svg>
        </button>
      </div>
      <div class="ih-status" style="display:none"></div>
    `;
    document.body.appendChild(popup);
    return popup;
  }
  function setPopupTitle(popup, label, sectionEl) {
    const el = popup.querySelector('.ih-title');
    if (label) { el.textContent = `Ask about ${label}`; return; }
    const guess = sectionEl?.querySelector?.('.section-title')?.textContent?.trim();
    el.textContent = 'Ask about ' + (guess || 'this section');
  }
  function renderMessage(body, role, text) {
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
  function renderStatus(popup, text, isError = false) {
    const st = popup.querySelector('.ih-status');
    st.style.display = 'block';
    st.style.color = isError ? '#b00020' : 'var(--muted)';
    st.textContent = text;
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
    const org = (meta.organization && (typeof meta.organization === 'string' ? meta.organization : meta.organization.name)) || data?.provider?.organization || '';
    const role = meta.role || meta.position || meta.jobTitle || '';
    const description = data?.description || meta.bio || meta.tagline || '';
    const agentHref = `https://www.inhotel.io/agents/${encodeURIComponent(id)}/agent-card.html`;
    return `
      <div class="compact-card" role="group" aria-label="Agent card for ${escapeHtml(displayName)}">
        <div class="compact-header">
          <a class="image-link" href="${escapeHtml(agentHref)}" target="_blank" rel="noopener noreferrer" aria-label="Open full agent card for ${escapeHtml(displayName)}">
            <img class="compact-img" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(displayName)}" onerror="this.onerror=null;this.src='${escapeHtml(FALLBACK_IMG)}'"/>
            <div class="display-overlay">${escapeHtml(displayName)}</div>
            ${org ? `<div class="org-overlay">${escapeHtml(org)}</div>` : ''}
          </a>
        </div>
        <div class="compact-body">
          <div class="role-only">${escapeHtml(role)}</div>
          <div class="desc">${escapeHtml(description)}</div>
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
      try { new ResizeObserver(onResize).observe(cardRoot.querySelector('.compact-body')); } catch { }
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
    try { new ResizeObserver(onResize).observe(cardRoot.querySelector('.compact-body')); } catch { }
  }

  // ========= Popup positioning & drag =========
  let currentPopup = null;
  let currentAnchorRect = null;
  let repositionHandler = null;
  let currentAgentPanel = null;

  function getCssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function panelWidth() { return Math.min(parseInt(getCssVar('--agent-panel-w')) || 240, window.innerWidth - 48); }

  function positionPopup(popup, anchorRect) {
    if (!popup) return;
    if (popup._dontRepositionUntil && Date.now() < popup._dontRepositionUntil) return;

    const margin = DEFAULTS.VIEWPORT_MARGIN;
    const panelW = panelWidth();

    popup.style.width = '';
    popup.style.left = '0px'; popup.style.top = '0px'; popup.style.right = 'auto';
    const popupRect = popup.getBoundingClientRect();
    const popupW = Math.min(popupRect.width, Math.min(parseInt(getCssVar('--max-popup-w')) || 420, window.innerWidth - margin * 2));
    let usedW = popupW;
    if (window.innerWidth <= popupW + margin * 2) {
      usedW = window.innerWidth - margin * 2;
      popup.style.width = usedW + 'px';
    } else {
      popup.style.width = usedW + 'px';
    }

    let left = 0, top = 0;
    if (anchorRect && anchorRect._absolute) {
      left = Math.round(anchorRect.left);
      top = Math.round((anchorRect.bottom || (anchorRect.top + (anchorRect.height || 0))) + 8);
    } else if (anchorRect) {
      left = Math.round(anchorRect.left + window.scrollX);
      top = Math.round(anchorRect.bottom + window.scrollY + 8);
    } else {
      left = window.scrollX + margin;
      top = window.scrollY + margin;
    }

    let pos = 'bottom';
    const popupH = popup.offsetHeight || 300;
    const anchorTopDoc = (anchorRect && anchorRect._absolute) ? (anchorRect.top || 0) : (anchorRect ? anchorRect.top + window.scrollY : 0);
    const anchorBottomDoc = (anchorRect && anchorRect._absolute) ? (anchorRect.bottom || (anchorRect.top + (anchorRect.height || 0))) : (anchorRect ? anchorRect.bottom + window.scrollY : 0);
    const spaceBelow = (window.scrollY + window.innerHeight) - anchorBottomDoc;
    const spaceAbove = anchorTopDoc - window.scrollY;
    if (spaceBelow < popupH + 16 && spaceAbove > popupH + 16) {
      top = Math.round(anchorTopDoc - popupH - 8);
      pos = 'top';
    }

    const maxLeft = window.scrollX + window.innerWidth - usedW - margin;
    const minLeftDueToPanel = window.scrollX + margin + panelW;
    if (left < minLeftDueToPanel) left = Math.min(minLeftDueToPanel, maxLeft);
    if (left > maxLeft) left = maxLeft;
    if (left < window.scrollX + margin) left = window.scrollX + margin;

    const minTop = window.scrollY + margin;
    const maxTop = window.scrollY + window.innerHeight - popupH - margin;
    if (top < minTop) top = minTop;
    if (top > maxTop) top = maxTop;

    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
    popup.dataset.pos = pos;

    if (currentAgentPanel && currentAgentPanel._isOpen) {
      positionAgentPanel(currentAgentPanel, popup);
      const panelWnow = currentAgentPanel._panelWidth || panelW;
      const popupLeft = parseFloat(popup.style.left || popup.getBoundingClientRect().left + window.scrollX);
      const vpLeft = window.scrollX + DEFAULTS.VIEWPORT_MARGIN;
      let desiredPanelFinalLeft = popupLeft - panelWnow;
      let neededShift = 0;
      if (desiredPanelFinalLeft < vpLeft) neededShift = vpLeft - desiredPanelFinalLeft;
      // Panel positioning without animation
    }
  }
  function attachRepositionHandlers(popup, anchorRect) {
    detachRepositionHandlers();
    currentPopup = popup; currentAnchorRect = anchorRect;
    repositionHandler = () => { if (!currentPopup || !currentAnchorRect) return; try { positionPopup(currentPopup, currentAnchorRect); } catch (e) { } };
    window.addEventListener('scroll', repositionHandler, { passive: true });
    window.addEventListener('resize', repositionHandler);
    const interval = setInterval(repositionHandler, 500);
    popup._repositionInterval = interval;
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
      const minTop = margin;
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
        currentAgentPanel.style.left = (newLeft + window.scrollX) + 'px';
        currentAgentPanel.style.top = (newTop + window.scrollY + Math.round(headerH / 2)) + 'px';
      }
    }
    function onPointerUp() {
      if (!dragging) return;
      dragging = false;
      document.removeEventListener('mousemove', onPointerMove);
      document.removeEventListener('mouseup', onPointerUp);
      document.removeEventListener('touchmove', onPointerMove);
      document.removeEventListener('touchend', onPointerUp);

      const fixedLeft = parseFloat(popupEl.style.left || 0);
      const fixedTop = parseFloat(popupEl.style.top || 0);
      const absLeft = Math.round(fixedLeft + window.scrollX);
      const absTop = Math.round(fixedTop + window.scrollY);
      popupEl.style.position = 'absolute';
      popupEl.style.left = absLeft + 'px';
      popupEl.style.top = absTop + 'px';
      popupEl.style.transition = prevTransition;

      const fakeAnchor = {
        left: absLeft,
        top: absTop,
        bottom: absTop + popupEl.offsetHeight,
        width: popupEl.offsetWidth,
        height: popupEl.offsetHeight,
        _absolute: true
      };
      popupEl._dontRepositionUntil = Date.now() + 24 * 60 * 60 * 1000; // freeze reposition for a day
      popupEl._anchorRect = fakeAnchor;
      attachRepositionHandlers(popupEl, fakeAnchor);

      if (currentAgentPanel && currentAgentPanel._isOpen) {
        const headerEl = popupEl.querySelector('.ih-header');
        const headerH = headerEl ? headerEl.offsetHeight : 40;
        currentAgentPanel.style.left = (absLeft + window.scrollX) + 'px';
        currentAgentPanel.style.top = (absTop + window.scrollY + Math.round(headerH / 2)) + 'px';
      }
    }

    header.addEventListener('mousedown', onPointerDown);
    header.addEventListener('touchstart', onPointerDown, { passive: false });
  }

  // ========= Agent panel open/close =========
  function injectAgentPanelStylesOnce() {
    try {
      if (document.getElementById('ih-agent-panel-styles')) return;
      const css = `
        .agent-panel{position:absolute;width:var(--agent-panel-w,240px);min-height:360px;overflow:hidden;background:var(--agent-panel-bg,#FDFAF7);border:1px solid rgba(10,20,30,0.06);box-shadow:0 28px 68px rgba(10,20,30,0.18), inset 0 14px 36px rgba(0,0,0,0.06);border-top-left-radius:12px;border-bottom-left-radius:12px;border-top-right-radius:0;border-bottom-right-radius:0;z-index:99998;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:0;opacity:0;background-clip:padding-box;box-sizing:border-box}
        .agent-panel.visible{opacity:1}
        .compact-card-root{width:100%;height:100%;display:block;box-sizing:border-box}
        .compact-card{width:100%;height:100%;border-radius:0;box-shadow:none;overflow:hidden;background:#fff;display:flex;flex-direction:column;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Helvetica Neue,Arial;border:0;box-sizing:border-box}
        .compact-header{position:relative;flex:0 0 40%;min-height:120px;background:#f2f2f2;box-sizing:border-box;padding-top:8px;padding-left:0;padding-right:0;padding-bottom:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
        .image-link{display:block;width:100%;height:100%;text-decoration:none;color:inherit}
        .compact-img{height:100%;width:auto;max-width:100%;object-fit:cover;object-position:center;display:block;background:#f2f2f2;margin:0 auto}
        .display-overlay{position:absolute;left:10px;right:10px;bottom:22px;color:#000;font-weight:900;font-size:.95rem;line-height:1;letter-spacing:.2px;z-index:7;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;text-shadow:-1px -1px 0 #fff,1px -1px 0 #fff,-1px 1px 0 #fff,1px 1px 0 #fff,0 -1px 0 #fff,0 1px 0 #fff,-1px 0 0 #fff,1px 0 0 #fff}
        .org-overlay{position:absolute;left:0;right:0;bottom:0;z-index:5;display:flex;align-items:center;justify-content:flex-start;padding:2px 10px;height:16px;background:linear-gradient(90deg,rgba(0,0,0,0.62) 0%,rgba(0,0,0,0.38) 30%,rgba(0,0,0,0.18) 60%,rgba(0,0,0,0.08) 100%);color:#fff;font-size:11px;font-weight:700;-webkit-font-smoothing:antialiased;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .compact-body{padding:10px;display:flex;flex-direction:column;gap:6px;flex:1 1 auto;min-height:0;box-sizing:border-box;overflow:hidden;padding-right:calc(10px + 5%)}
        .role-only{font-size:12px;color:#2b3b3f;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .desc{font-size:12px;line-height:16px;display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;color:#4d5660;margin-top:2px;flex:1 1 auto}
      `;
      const style = document.createElement('style');
      style.id = 'ih-agent-panel-styles';
      style.type = 'text/css';
      style.appendChild(document.createTextNode(css));
      document.head.appendChild(style);
    } catch { }
  }

  function injectTypingDotsStylesOnce() {
    try {
      if (document.getElementById('ih-typing-dots-styles')) return;
      const css = `
        .typing-dots{display:inline-block;vertical-align:middle;height:18px}
        .typing-dots span{display:inline-block;width:6px;height:6px;margin:0 4px;background:var(--typing-dot,#6b7280);border-radius:50%;opacity:.3;transform:translateY(0);animation:ih-typing-dot 1s infinite ease-in-out}
        .typing-dots span:nth-child(2){animation-delay:.12s}
        .typing-dots span:nth-child(3){animation-delay:.24s}
        @keyframes ih-typing-dot{0%{transform:translateY(0);opacity:.3}50%{transform:translateY(-6px);opacity:1}100%{transform:translateY(0);opacity:.3}}
      `;
      const style = document.createElement('style');
      style.id = 'ih-typing-dots-styles';
      style.type = 'text/css';
      style.appendChild(document.createTextNode(css));
      document.head.appendChild(style);
    } catch { }
  }

  function injectPopupStylesOnce() {
    try {
      if (document.getElementById('ih-popup-styles')) return;
      const css = `
        .ih-popup{position:absolute;width:min(420px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:calc(100vh - 120px);background:#FDFAF7;border-radius:10px;box-shadow:0 10px 26px rgba(16,24,40,0.12);z-index:99999;display:flex;flex-direction:column;overflow:hidden;-webkit-overflow-scrolling:touch;touch-action:none;font-family:var(--ih-font-family, system-ui,-apple-system,"Segoe UI",Roboto,Arial)}
        .ih-header{padding:4px 12px;display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(0,0,0,0.06);background:linear-gradient(90deg,#BFC8E4,#DFE3F1);cursor:grab;user-select:none;flex-shrink:0}
        .ih-title{font-weight:400;font-size:17.5px;line-height:1}
        .header-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;cursor:pointer;border:none;background:transparent;padding:0;position:relative;color:#000;-webkit-tap-highlight-color:transparent}
        .header-icon svg{width:18px;height:18px;display:block;fill:currentColor}
        .header-icon:hover{background:var(--header-icon-hover-bg, rgba(0,0,0,0.05))}
        .ih-clear-history svg,.ih-close svg{fill:none;stroke:currentColor}
        .ih-header-spacer{flex:1 1 auto}
        .ih-body{display:flex;flex-direction:column;padding:10px;overflow:auto;max-height:calc(100vh - 220px);gap:8px;flex:1;min-height:0}
        .ih-body:empty{padding:0}
        .ih-msg{padding:8px 10px;border-radius:8px;margin-bottom:8px;max-width:92%;line-height:1.35;white-space:pre-wrap;color:inherit}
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
        .ih-input{display:flex;gap:8px;padding:8px;align-items:center;flex-shrink:0;background:inherit}
        .ih-body:not(:empty) + .ih-input{padding-top:4px}
        .ih-input textarea{flex:1;min-height:44px;max-height:120px;resize:none;padding:8px 10px;border-radius:8px;border:1px solid rgba(0,0,0,0.06);box-sizing:border-box;line-height:1.4;background:#fff;outline:none;font-family:inherit}
        .ih-send{background:#7E91C8;border:none;color:white;width:44px;height:44px;padding:0;border-radius:50%;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
        .ih-send svg{width:20px;height:20px;display:block;color:white}
        .ih-send:hover{background:var(--send-hover-color, #7E91C8)}
        .ih-status{font-size:12px;color:inherit;padding:0 10px 6px 10px;flex-shrink:0}
      `;
      const style = document.createElement('style');
      style.id = 'ih-popup-styles';
      style.type = 'text/css';
      style.appendChild(document.createTextNode(css));
      document.head.appendChild(style);
    } catch { }
  }
  function createAgentPanel(popup, cardJsonOrFallback) {
    if (currentAgentPanel) return currentAgentPanel;
    injectAgentPanelStylesOnce();
    const panel = document.createElement('div');
    panel.className = 'agent-panel';
    panel.innerHTML = `<div class="compact-card-root" aria-hidden="true"></div>`;
    document.body.appendChild(panel);
    currentAgentPanel = panel;

    const root = panel.querySelector('.compact-card-root');
    renderCompactCardInto(root, cardJsonOrFallback);
    return panel;
  }
  function positionAgentPanel(panel, popup) {
    if (!panel || !popup) return;
    const header = popup.querySelector('.ih-header');
    const headerRect = header ? header.getBoundingClientRect() : { height: 40 };
    const popupInnerHeight = popup.clientHeight;
    const popupRect = popup.getBoundingClientRect();
    const popupTop = Math.round(popupRect.top + window.scrollY);

    const minPanelHeight = 360;
    const headerHeight = Math.round(headerRect.height);

    let availableInnerHeight = Math.max(0, popupInnerHeight - headerHeight);
    let desiredPanelHeight = Math.min(minPanelHeight, availableInnerHeight);

    if (availableInnerHeight < minPanelHeight) {
      const currOuter = popup.offsetHeight;
      const currInner = popup.clientHeight;

      // Store original height before resizing
      if (!popup._originalHeight) {
        popup._originalHeight = popup.style.height || '';
      }

      const inputEl = popup.querySelector('.ih-input');
      const statusEl = popup.querySelector('.ih-status');
      const inputHeight = (inputEl ? inputEl.offsetHeight : 0) + (statusEl ? statusEl.offsetHeight : 0);
      const requiredInner = minPanelHeight + headerHeight + inputHeight;
      const extraInnerNeeded = requiredInner - currInner;
      if (extraInnerNeeded > 0) {
        const maxPopupOuter = window.innerHeight - DEFAULTS.VIEWPORT_MARGIN * 2;
        let newOuter = Math.min(maxPopupOuter, currOuter + extraInnerNeeded);
        popup.style.height = newOuter + 'px';
        const vpTopLimit = window.scrollY + DEFAULTS.VIEWPORT_MARGIN;
        const vpBottom = window.scrollY + window.innerHeight - DEFAULTS.VIEWPORT_MARGIN;
        let newTop = Math.max(vpTopLimit, Math.min(popupTop, vpBottom - newOuter));
        popup.style.top = newTop + 'px';
      }
      const recomputedInner = popup.clientHeight;
      const recomputedInputHeight = (inputEl ? inputEl.offsetHeight : 0) + (statusEl ? statusEl.offsetHeight : 0);
      availableInnerHeight = Math.max(0, recomputedInner - headerHeight - recomputedInputHeight);
      desiredPanelHeight = Math.min(minPanelHeight, availableInnerHeight);
      if (desiredPanelHeight < minPanelHeight) desiredPanelHeight = availableInnerHeight;
    }

    const top = popupTop + Math.round(headerHeight / 2);
    const panelW = panelWidth();
    panel._panelWidth = panelW;
    panel._popup = popup;

    panel.style.width = panelW + 'px';
    panel.style.top = top + 'px';
    panel.style.height = Math.max(0, desiredPanelHeight) + 'px';

    const popupLeftDoc = Math.round(popup.getBoundingClientRect().left + window.scrollX);
    // Position panel to the left of popup
    const panelLeftPos = popupLeftDoc - panelW;
    panel.style.left = panelLeftPos + 'px';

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

    try { panel.remove(); } catch { }
    if (currentAgentPanel === panel) currentAgentPanel = null;
  }

  function cleanupAll() {
    document.querySelectorAll('.ih-popup').forEach(p => { try { p.remove(); } catch { } });
    if (currentAgentPanel) { try { currentAgentPanel.remove(); } catch { } currentAgentPanel = null; }
    if (currentPopup?._repositionInterval) { clearInterval(currentPopup._repositionInterval); }
    currentPopup = null; currentAnchorRect = null; repositionHandler = null;
  }

  // ========= Custom Element =========
  class InhotelAgent extends HTMLElement {
    constructor() { super(); }

    connectedCallback() {
      const hostEl = this;

      // Install a hidden tip-btn so the delegator has a stable target,
      // but DO NOT proxy host clicks to it (avoids double-open).
      try {
        if (!hostEl.querySelector('button.tip-btn')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tip-btn';
          btn.style.display = 'none';
          hostEl.appendChild(btn);
        }
      } catch { }

      hostEl.addEventListener('click', async (ev) => {
        // Dedupe: if already opening on this tick, ignore
        if (hostEl.__ihOpening) return;
        hostEl.__ihOpening = true;
        setTimeout(() => { hostEl.__ihOpening = false; }, 0);
        ev.stopPropagation();
        cleanupAll(); // close other popups/panels & detach handlers

        const cardUrl = this.getAttribute('card_url');
        const configObj = parseConfigAttr(this) || null; // Flat config object (no nested settings)
        let baseUrl = '';
        let allowStreamFromCard = undefined;
        let inboxId = null;

        // Derive inbox id from card_url ASAP
        if (!inboxId && cardUrl) inboxId = parseInboxIdFromCardUrl(cardUrl);

        // Find section element for context (no attribute needed)
        const sectionEl = this.closest('.hotel-section') || this.parentElement;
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
        // Create popup first so we can show any early errors
        const popup = createPopup();
        setPopupTitle(popup, '', sectionEl);
        // Don't apply default brand color yet - wait for config

        if (!baseUrl) baseUrl = deriveAgentBaseUrl(cardUrl) || DEFAULTS.BASE_URL;
        if (!baseUrl) { renderStatus(popup, 'Missing chat endpoint. Check agent card (url) or card_url host.', true); return; }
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

        // Restore per-session history (do not render yet)
        let history = [];
        try { const raw = sessionStorage.getItem(sessionKey); if (raw) history = JSON.parse(raw); } catch { }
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
            if (metaParams && metaParams.color && !cardFlat.color) cardFlat.color = metaParams.color;
            if (metaParams && metaParams.greeting && !cardFlat.greeting) cardFlat.greeting = metaParams.greeting;
            if (metaParams && (metaParams.new_message_placeholder || metaParams.newMessagePlaceholder)) {
              cardFlat.new_message_placeholder = metaParams.new_message_placeholder || metaParams.newMessagePlaceholder;
            }
            // 3) merge priority: element config > global prefetch > card-derived
            const fromElement = (configObj && typeof configObj === 'object') ? configObj : {};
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
        // Now render history with correct brand color
        history.forEach(m => renderMessage(body, m.role, m.content));

        // Position popup next to the button
        const rect = hostEl.getBoundingClientRect();
        popup._anchorRect = rect;
        positionPopup(popup, rect);
        attachRepositionHandlers(popup, rect);

        try { textarea?.focus({ preventScroll: true }); } catch { try { textarea?.focus(); } catch { } }

        // Controls
        closeBtn.addEventListener('click', () => {
          popup.remove(); detachRepositionHandlers();
          if (currentAgentPanel) { try { currentAgentPanel.remove(); } catch { } currentAgentPanel = null; }
        });

        setTimeout(() => {
          const onDocClick = (e) => {
            if (!popup.contains(e.target) && e.target !== hostEl) {
              popup.remove(); detachRepositionHandlers();
              if (currentAgentPanel) { try { currentAgentPanel.remove(); } catch { } currentAgentPanel = null; }
              document.removeEventListener('click', onDocClick);
            }
          };
          document.addEventListener('click', onDocClick);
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

        let currentContextId = null;
        clearBtn.addEventListener('click', (evClear) => {
          evClear.stopPropagation();
          try {
            sessionStorage.removeItem(sessionKey);
            const global = readGlobalHistory().filter(e => e.assistant_id !== agentId);
            writeGlobalHistory(global);
            body.innerHTML = '';
            renderStatus(popup, 'History cleared.');
            history = [];
            currentContextId = null; // Reset contextId when clearing history
          } catch (e) {
            console.error('Clear history error', e);
            renderStatus(popup, 'Failed to clear history.', true);
          }
        });

        // Dragging
        enableDrag(popup);

        // Send flow
        let inflight = false;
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
          let accumulated = '';

          // Check if page context should be included (default: false)
          const includePageContext = effectiveConfig.include_page_context !== undefined
            ? effectiveConfig.include_page_context
            : DEFAULTS.INCLUDE_PAGE_CONTEXT;

          let composedQuery = `User question: ${userText}`;
          if (includePageContext) {
            const metaLines = [ctx.title ? `Document title: ${ctx.title}` : null, ctx.selector ? `Selector: ${ctx.selector}` : null, ctx.url ? `URL: ${ctx.url}` : null].filter(Boolean).join(' | ');
            composedQuery = `${ctx.summary}\n\n${metaLines ? metaLines + '\n\n' : ''}User question: ${userText}`;
          }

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
                parts: [{ kind: 'text', text: composedQuery }],
                history: sessionHistory
              }
            }
          };

          try {
            // Streaming preference: card.capabilities.streaming overrides; else config flag; default true
            const allowStream = (allowStreamFromCard !== undefined ? allowStreamFromCard : (configObj?.stream ?? configObj?.streaming));
            const useSse = allowStream !== false;
            renderStatus(popup, useSse ? 'Connecting…' : 'Sending request...');
            console.log('[InHotel Streaming] Starting request, useSse:', useSse, 'baseUrl:', baseUrl);
            console.log('[InHotel Streaming] Payload:', JSON.stringify(payload, null, 2));
            if (useSse && typeof ReadableStream !== 'undefined') {
              // Start streaming; append assistant bubble on first token
              let gotAnyToken = false;
              let appendedAssistant = false;
              console.log('[InHotel Streaming] Starting SSE stream...');
              await streamJsonRpc(baseUrl, payload, (json) => {
                console.log('[InHotel Streaming] Raw event received:', json);

                // Capture contextId from response for session continuity
                const responseContextId = json?.result?.contextId || json?.result?.context_id || json?.result?.task?.contextId || json?.result?.task?.context_id;
                if (responseContextId && !currentContextId) {
                  currentContextId = responseContextId;
                  console.log('[InHotel Session] Captured contextId:', currentContextId);
                }
                const kind = json?.result?.kind || json?.kind || '';
                console.log('[InHotel Streaming] Event kind:', kind);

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

            renderStatus(popup, 'Delivered.');
          } catch (err) {
            typingNode.remove();
            console.error('Chat error:', err);
            if (err.networkError) {
              renderStatus(popup, `Network error: ${err.message}. Possible CORS, wrong BASE_URL, or network down. See Console/Network.`, true);
            } else {
              const preview = (err.data && (err.data.error || err.data.message || err.data.raw))
                ? JSON.stringify(err.data).slice(0, 800)
                : 'no body';
              renderStatus(popup, `Request failed: ${err.status || '??'} ${err.statusText || ''}. Response: ${preview}`, true);
            }
          } finally {
            inflight = false;
          }
        }

        sendBtn.addEventListener('click', send);
        textarea.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
      });
    }
  }

  // Register standards-compliant element
  if (!customElements.get('inhotel-agent')) {
    customElements.define('inhotel-agent', InhotelAgent);
  }

  // Upgrade <agent> → <inhotel-agent> so you can keep using <agent>
  function upgradeNode(n) {
    if (n.tagName && n.tagName.toLowerCase() === 'agent') {
      const repl = document.createElement('inhotel-agent');
      for (const { name, value } of Array.from(n.attributes)) {
        if (!name || !name.trim()) continue;
        try { repl.setAttribute(name, value); } catch { }
      }
      while (n.firstChild) repl.appendChild(n.firstChild);
      n.replaceWith(repl);
    }
  }
  function upgradeAll(root = document) {
    root.querySelectorAll('agent').forEach(upgradeNode);
  }
  upgradeAll();
  const mo = new MutationObserver(muts => {
    muts.forEach(m => {
      m.addedNodes && m.addedNodes.forEach(node => {
        if (node.nodeType === 1) {
          if (node.tagName && node.tagName.toLowerCase() === 'agent') upgradeNode(node);
          if (node.querySelectorAll) node.querySelectorAll('agent').forEach(upgradeNode);
        }
      });
    });
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });

  // ========= Bounded, safe, built-in delegator (with sibling check) =========
  (function setupBoundedAgentClickDelegation() {
    try {
      if (window.__ihAgentDelegationInstalled) return;
      window.__ihAgentDelegationInstalled = true;

      const MAX_ASCEND_DEFAULT = 1; // keep tight by default
      const isAgentTag = el => !!el && el.nodeType === 1 && /^(inhotel-agent|agent)$/i.test(el.tagName);

      function getMaxAscend() {
        const opt = (window.InhotelAgentOptions && Number(window.InhotelAgentOptions.delegateDepth));
        return Number.isFinite(opt) ? Math.max(0, Math.min(4, opt)) : MAX_ASCEND_DEFAULT;
      }

      function directChildAgent(container) {
        if (!container || container.nodeType !== 1) return null;
        if (isAgentTag(container)) return container; // clicked the agent itself
        if (!container.querySelector) return null;
        try {
          // If descendant delegation enabled, allow any nested agent under container
          const allowDesc = (window.InhotelAgentOptions && window.InhotelAgentOptions.delegateDescendants) === true;
          if (allowDesc) {
            // Check for data-delegate-ignore attribute to allow opt-out
            const agent = container.querySelector('inhotel-agent:not([data-delegate-ignore="1"]), agent:not([data-delegate-ignore="1"])');
            return agent;
          }
          // Backwards-compatible behavior: direct child only
          return container.querySelector(':scope > inhotel-agent, :scope > agent');
        } catch { return null; }
      }

      // NEW: prefer the immediate sibling agent, then any agent under the same parent
      function siblingAgent(node) {
        const p = node && node.parentElement;
        if (!p) return null;
        const prev = node.previousElementSibling;
        if (isAgentTag(prev)) return prev;
        const next = node.nextElementSibling;
        if (isAgentTag(next)) return next;

        try {
          const allowDesc = (window.InhotelAgentOptions && window.InhotelAgentOptions.delegateDescendants) === true;
          // Prefer immediate direct-child agent under same parent (fast, low-risk)
          const direct = p.querySelector(':scope > inhotel-agent, :scope > agent');
          if (direct) return direct;

          if (allowDesc) {
            // If enabled, search anywhere under the parent (includes grandchildren)
            // This will find agents nested inside other wrappers that are siblings of the clicked element
            return p.querySelector('inhotel-agent:not([data-delegate-ignore="1"]), agent:not([data-delegate-ignore="1"])');
          }
          return null;
        } catch { return null; }
      }

      document.addEventListener('click', (ev) => {
        try {
          if (ev.defaultPrevented) return;
          if (ev.target?.closest?.('.ih-popup')) return;
          // Early-out: if click originated inside an agent, let the component handle it
          try {
            const insideAgent = ev.target && ev.target.closest && ev.target.closest('inhotel-agent, agent');
            if (insideAgent) return;
          } catch { }

          const MAX_ASCEND = getMaxAscend();
          let node = ev.target, host = null;

          for (let i = 0; i <= MAX_ASCEND && node; i++) {
            // 1) agent is the node or a direct child
            host = directChildAgent(node);
            if (host) break;

            // 2) agent is an immediate sibling (or any direct child of the same parent)
            host = siblingAgent(node);
            if (host) break;

            // 3) climb one level and try again
            node = node.parentElement;
          }
          if (!host) return;

          if (ev.target === host) return;           // let component handle self-click
          if (host.__ihDelegating) return;          // dedupe
          host.__ihDelegating = true;

          ev.preventDefault();
          ev.stopImmediatePropagation();

          // Optional: enrich config from prefetched settings
          if (host.dataset.configReady !== '1') {
            const id = (window.InhotelSettings && window.InhotelSettings.parseIdFromCardUrl(host.getAttribute('card_url') || '')) || null;
            const flat = id && window.InhotelSettings && window.InhotelSettings.getFlat && window.InhotelSettings.getFlat(id);
            const existing = parseConfigAttr(host) || {};
            const cfg = Object.assign({}, flat || {}, existing || {});
            // Resolve CSS variables in the merged config
            const resolvedCfg = interpolateCssVarsInObject(cfg);
            // Title will be set from agent card metadata if available
            try { host.setAttribute('config', JSON.stringify(resolvedCfg)); } catch { }
            host.dataset.configReady = '1';
            setTimeout(() => { delete host.dataset.configReady; }, 0);
          }

          try { host.querySelector('.tip-btn')?.click(); }
          finally { host.__ihDelegating = false; }
        } catch { /* swallow safely */ }
      }, true); // capture
    } catch { /* swallow safely */ }
  })();

  window.addEventListener('beforeunload', () => {
    try { mo.disconnect(); } catch { }
    detachRepositionHandlers();
    if (currentAgentPanel) try { currentAgentPanel.remove(); } catch { }
  });

})(window, document);
