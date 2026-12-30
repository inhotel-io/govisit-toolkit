// This factory is embedded in the host bundle by sync-ui-config.cjs.
function createLauncherModes() {
  const marker = 'a[data-floating-chat-trigger][href], a[href*="govisit.ai" i]';
  const localizedPlace = /^\/[a-z]{2}\/places\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/i;
  const placeById = /^\/places\/(?:gers\/)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/[a-z]{2})?\/?$/i;
  const closeImage =
    'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22M6%206l12%2012M18%206L6%2018%22%20fill%3D%22none%22%20stroke%3D%22white%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fsvg%3E';

  function mode(value) {
    return value === 'basic' || value === 'flexible' ? value : undefined;
  }

  function size(value) {
    const match = /^(\d+(?:\.\d+)?)px$/.exec(String(value || ''));
    return match ? `${Math.min(88, Math.max(32, Number(match[1])))}px` : '60px';
  }

  function basicColor(value) {
    const color =
      value && typeof value === 'object' ? value.light || value.dark : value;
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color || '')
      ? color
      : '#465ea4';
  }

  function isTrigger(link) {
    if (!link || !link.hasAttribute('href') || link.hasAttribute('download'))
      return false;
    if (link.hasAttribute('data-floating-chat-trigger')) return true;
    try {
      const url = new URL(link.getAttribute('href'), link.baseURI);
      return (
        url.protocol === 'https:' &&
        (url.hostname === 'govisit.ai' || url.hostname === 'www.govisit.ai') &&
        !url.port && !url.username && !url.password &&
        (localizedPlace.test(url.pathname) || placeById.test(url.pathname)) &&
        url.searchParams.get('launch') === 'floating-chat'
      );
    } catch (_) {
      return false;
    }
  }

  function getTrigger(event) {
    if (
      event.defaultPrevented ||
      (event.button !== undefined && event.button !== 0) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return null;
    const link =
      event.target && event.target.closest && event.target.closest(marker);
    return isTrigger(link) ? link : null;
  }

  // Register independently of iframe readiness so marked agents can be
  // selected while the initial brand profile or a previous agent is loading.
  function bindAgentLinks(doc, codes, onSelect) {
    const click = (event) => {
      const link = getTrigger(event);
      const code = link?.getAttribute('data-floating-chat-agent');
      if (code && codes.includes(code) && onSelect(code, link) !== false)
        event.preventDefault();
    };
    doc.addEventListener('click', click);
    return () => doc.removeEventListener('click', click);
  }

  function cardIdentity(card, cardUrl, webAddress, isLocalHost) {
    if (!card || typeof card !== 'object') return {};
    const extensions = Array.isArray(
      card.capabilities && card.capabilities.extensions
    )
      ? card.capabilities.extensions
      : [];
    const metadata = extensions.find(
      (extension) =>
        extension &&
        extension.uri ===
          'https://www.inhotel.io/agents/extensions/inhotel-metadata'
    );
    const details =
      metadata ||
      extensions.find(
        (extension) =>
          extension?.params?.displayName ||
          extension?.params?.fullName ||
          extension?.params?.role
      );
    const identity = (details && details.params) || {};
    let avatar;
    if (typeof card.iconUrl === 'string' && card.iconUrl) {
      try {
        avatar = webAddress(new URL(card.iconUrl, cardUrl).href);
        if (
          avatar &&
          !isLocalHost(new URL(cardUrl).hostname) &&
          isLocalHost(new URL(avatar).hostname)
        )
          avatar = undefined;
      } catch (_) {}
    }
    const text = (value) =>
      typeof value === 'string' ? value.trim().slice(0, 160) : undefined;
    return {
      avatar,
      name: text(
        identity.displayName || identity.fullName || (!details ? card.name : '')
      ),
      role: text(
        identity.role || identity.position || identity.jobTitle
      )?.replace(/\s+Assistant$/i, ''),
    };
  }

  function bindFlexible(doc, getState, onToggle) {
    const originals = new Map();
    const remember = (link) => {
      const image = link.querySelector('[data-floating-chat-launcher-image]');
      const label = link.querySelector('[data-floating-chat-launcher-label]');
      const saved = {
        expanded: link.getAttribute('aria-expanded'),
        controls: link.getAttribute('aria-controls'),
        ariaLabel: link.getAttribute('aria-label'),
        image,
        source: image && image.getAttribute('src'),
        style: image && image.getAttribute('style'),
        label,
        labelText: label && label.textContent,
        labelHidden: label && label.hidden,
      };
      originals.set(link, saved);
      return saved;
    };
    const attribute = (element, name, value) => {
      if (value === null) element.removeAttribute(name);
      else element.setAttribute(name, value);
    };
    const restore = (link, saved) => {
      attribute(link, 'aria-expanded', saved.expanded);
      attribute(link, 'aria-controls', saved.controls);
      attribute(link, 'aria-label', saved.ariaLabel);
      if (saved.image) {
        attribute(saved.image, 'src', saved.source);
        attribute(saved.image, 'style', saved.style);
      }
      if (saved.label) {
        saved.label.textContent = saved.labelText;
        saved.label.hidden = saved.labelHidden;
      }
    };
    const sync = () => {
      const state = getState();
      for (const [link, saved] of originals) {
        const agent = link.getAttribute('data-floating-chat-agent');
        if (!link.isConnected || !state.ready || !isTrigger(link) || (agent && !state.agentCodes?.includes(agent))) {
          restore(link, saved);
          originals.delete(link);
        }
      }
      if (!state.ready) return;
      for (const link of doc.querySelectorAll(marker)) {
        if (!isTrigger(link)) continue;
        const agent = link.getAttribute('data-floating-chat-agent');
        if (agent && !state.agentCodes?.includes(agent)) continue;
        const saved = originals.get(link) || remember(link);
        if (agent && agent !== state.selectedAgent) {
          restore(link, saved);
          link.setAttribute('aria-expanded', 'false');
          link.setAttribute('aria-controls', 'InhotelChatWindowFrame');
          continue;
        }
        const values = state.values || {};
        link.setAttribute('aria-expanded', String(state.open));
        link.setAttribute('aria-controls', 'InhotelChatWindowFrame');
        link.setAttribute(
          'aria-label',
          (agent && !state.open && saved.ariaLabel) || (state.open ? state.closeLabel : state.openLabel) ||
            (state.open ? 'Close chat widget' : 'Open chat widget')
        );
        if (saved.image) {
          const image = saved.image;
          const closed =
            values.chat_launcher_closed_icon === 'avatar' && state.avatar
              ? state.avatar
              : values.chat_launcher_closed_image_url || saved.source;
          attribute(image, 'style', saved.style);
          attribute(
            image,
            'src',
            state.open && values.chat_launcher_open_icon === 'close'
              ? closeImage
              : closed
          );
          if (values.chat_launcher_background_color)
            image.style.backgroundColor = values.chat_launcher_background_color;
          if (values.chat_launcher_background_gradient)
            image.style.backgroundImage = values.chat_launcher_background_gradient;
          if (values.chat_launcher_border_radius)
            image.style.borderRadius = values.chat_launcher_border_radius;
          if (values.chat_launcher_size)
            image.style.width = image.style.height = size(values.chat_launcher_size);
          if (values.chat_launcher_closed_icon === 'avatar' && state.avatar) {
            image.style.padding = '0';
            image.style.objectFit = 'cover';
            image.style.filter = 'none';
          }
          if (state.open && values.chat_launcher_open_icon === 'mask')
            image.style.filter = 'brightness(.65)';
          if (state.open && values.chat_launcher_open_icon === 'close') {
            const width = values.chat_launcher_size
              ? Number.parseFloat(size(values.chat_launcher_size))
              : image.getBoundingClientRect?.().width || image.width || 60;
            image.style.padding = `${Math.round(width * 14 / 60)}px`;
            image.style.boxSizing = 'border-box';
            image.style.filter =
              values.chat_launcher_background_color === 'transparent' &&
              (!values.chat_launcher_background_gradient || values.chat_launcher_background_gradient === 'none') &&
              state.colorMode === 'light'
                ? 'brightness(.3)'
                : 'none';
          }
        }
        if (saved.label && values.chat_launcher_label_source) {
          const text = {
            name: state.name,
            role: state.role,
            custom: values.chat_launcher_label_text,
            none: '',
          }[values.chat_launcher_label_source];
          saved.label.textContent = text || '';
          saved.label.hidden = !text;
        }
      }
    };
    const click = (event) => {
      const link = getTrigger(event);
      const state = getState();
      if (!link || !state.ready) return;
      const agent = link.getAttribute('data-floating-chat-agent');
      if (agent && !state.agentCodes?.includes(agent)) return;
      event.preventDefault();
      onToggle(link);
    };
    doc.addEventListener('click', click);
    const Observer = doc.defaultView && doc.defaultView.MutationObserver;
    const observer =
      Observer &&
      new Observer((records) => {
        if (
          records.some((record) =>
            record.type === 'attributes'
              ? originals.has(record.target) || record.target.matches(marker)
              : [...record.addedNodes, ...record.removedNodes].some(
                  (node) =>
                    node.nodeType === 1 &&
                    (node.matches(marker) || node.querySelector(marker))
                )
          )
        )
          sync();
      });
    if (observer)
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'data-floating-chat-trigger', 'data-floating-chat-agent', 'download'],
      });
    return {
      sync,
      dispose() {
        doc.removeEventListener('click', click);
        if (observer) observer.disconnect();
        for (const [link, saved] of originals) restore(link, saved);
        originals.clear();
      },
    };
  }

  return {mode, size, basicColor, bindFlexible, bindAgentLinks, getTrigger, cardIdentity};
}

module.exports = {createLauncherModes};
