// The same resolver is used by the iframe and embedded in the host launcher.
function createUIConfig(schema, catalog) {
  const properties = schema.properties;
  const record = (value) =>
    !!value && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  const code = (value) =>
    typeof value === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(value)
      ? value
      : undefined;
  const brandProfileCode = (value) =>
    code(value) ||
    (typeof value === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}_default$/.test(value)
      ? value
      : undefined);
  const locale = (value) => {
    if (typeof value !== 'string' || value.toLowerCase() === 'all')
      return undefined;
    try {
      return Intl.getCanonicalLocales(value.trim().replace(/_/g, '-'))[0];
    } catch (_) {
      return undefined;
    }
  };
  const url = (value) => {
    if (typeof value !== 'string' || !value || value.length > 2048)
      return undefined;
    try {
      const address = new URL(value);
      if (address.username || address.password) return undefined;
      if (
        address.protocol === 'https:' ||
        (address.protocol === 'http:' &&
          /^(localhost|127\.0\.0\.1|\[::1\])$/.test(address.hostname))
      )
        return address.href;
    } catch (_) {}
    return undefined;
  };
  const localizedUrl = (value, validate = url) => {
    if (!record(value)) return validate(value);
    const result = {};
    for (const key of Object.keys(value).slice(0, 100)) {
      const tag = locale(key),
        address = validate(value[key]);
      if (tag && address) result[tag] = address;
    }
    return Object.keys(result).length ? result : undefined;
  };
  const locales = (value) => {
    if (!Array.isArray(value)) return undefined;
    const result = [
      ...new Set(
        value
          .slice(0, 100)
          .filter(
            (tag) => typeof tag === 'string' && /^[a-z]{2}$/i.test(tag.trim())
          )
          .map(locale)
          .filter((tag) => tag && /^[a-z]{2}$/.test(tag))
      ),
    ].slice(0, properties.supported_locales.max_items);
    return result.length ? result : undefined;
  };
  const supportedPrimaryLocales = (values) => [
    ...new Set(
      values
        .map((value) => locale(value)?.split('-')[0])
        .filter((tag) => tag && /^[a-z]{2}$/.test(tag) && own(catalog, tag))
    ),
  ];
  const runtimeLocales = (language, configured, website = [], country = []) =>
    locales(configured) ||
    supportedPrimaryLocales([language, 'en', ...website, ...country]).slice(
      0,
      properties.supported_locales.max_items
    );
  function pageLocales(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return [];
    return supportedPrimaryLocales(
      Array.from(
        doc.querySelectorAll('link[rel="alternate"][hreflang][href]')
      ).map((link) => link.getAttribute('hreflang'))
    );
  }
  // Preserve the public-agent boundary for destinations and automatically
  // loaded ad images, on both sides of the iframe.
  function isLocalHost(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'localhost' || /\.(localhost|local)$/.test(host)) return true;
    if (
      /^(0|10|127)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(
        host
      )
    )
      return true;
    if (!host.startsWith('[')) return false;
    const ip = host.slice(1, -1);
    return (
      ip === '::1' ||
      ip === '::' ||
      /^f[cd]/.test(ip) ||
      /^fe[89ab]/.test(ip) ||
      ip.startsWith('::ffff:')
    );
  }
  function cardConfiguration(raw, cardUrl) {
    const configuration = sanitize(raw, false);
    const address = url(cardUrl);
    if (address && isLocalHost(new URL(address).hostname)) return configuration;
    const isLocalAddress = (value) =>
      value && isLocalHost(new URL(value).hostname);
    if (isLocalAddress(configuration.privacy_policy_url))
      delete configuration.privacy_policy_url;
    if (isLocalAddress(configuration.chat_launcher_closed_image_url))
      delete configuration.chat_launcher_closed_image_url;
    for (const field of [
      'chat_header_logo_image_url',
      'chat_body_watermark_image_url',
    ]) {
      const asset = themedUrl(configuration[field], (address) =>
        address && !isLocalAddress(address) ? address : undefined
      );
      if (asset) configuration[field] = asset;
      else delete configuration[field];
    }
    if (configuration.about_place_url) {
      const safe = localizedUrl(configuration.about_place_url, (address) =>
        isLocalAddress(address) ? undefined : address
      );
      if (safe) configuration.about_place_url = safe;
      else delete configuration.about_place_url;
    }
    if (configuration.ads) {
      configuration.ads = configuration.ads
        .filter((ad) => !isLocalAddress(ad.target_url))
        .map((ad) => {
          const safe = {...ad};
          for (const field of [
            'icon_image_url',
            'background_image_url',
            'badge_image_url',
          ]) {
            const asset = safe[field];
            if (record(asset)) {
              const filtered = themedUrl(asset, (address) =>
                isLocalAddress(address) ? undefined : address
              );
              if (filtered) safe[field] = filtered;
              else delete safe[field];
            } else if (isLocalAddress(asset)) delete safe[field];
          }
          return safe;
        });
    }
    return configuration;
  }
  const text = (value) =>
    typeof value === 'string' && value.trim()
      ? value.slice(0, 1000)
      : undefined;
  const textMap = (value) => {
    if (!record(value)) return text(value);
    const result = {};
    for (const key of Object.keys(value).slice(0, 100)) {
      const tag = locale(key),
        message = text(value[key]);
      if (tag && message) result[tag] = message;
    }
    return Object.keys(result).length ? result : undefined;
  };
  const languageCandidates = (language) => {
    const parts = (locale(language) || 'en').split('-');
    const wanted = [];
    while (parts.length) {
      wanted.push(parts.join('-'));
      parts.pop();
    }
    return wanted;
  };
  const localized = (value, language, fallback = 'en') => {
    const map = textMap(value);
    if (!record(map)) return map;
    for (const tag of [
      ...languageCandidates(language),
      'und',
      ...languageCandidates(fallback),
    ]) {
      if (own(map, tag)) return map[tag];
    }
    return undefined;
  };
  const cssValue = (value, type) => {
    if (typeof value === 'number' && type === 'dimension') value = `${value}px`;
    if (typeof value === 'number' && ['font_weight', 'opacity'].includes(type))
      value = String(value);
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.length > 500 ||
      /[;{}<>\\]|(?:url|expression|image-set)\s*\(/i.test(value)
    )
      return undefined;
    value = value.trim();
    if (/^var\(--[\w-]+(?:,\s*[^{};<>]+)?\)$/.test(value)) return value;
    const cssProperty = {
      color: 'color',
      gradient: 'background-image',
      dimension: 'padding',
      font_family: 'font-family',
      font_weight: 'font-weight',
      shadow: 'box-shadow',
      opacity: 'opacity',
    }[type];
    if (
      type === 'gradient' &&
      !/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(value) &&
      value !== 'none'
    )
      return undefined;
    if (
      type === 'dimension' &&
      !/^(?:0|\d+(?:\.\d+)?(?:px|em|rem|%|vw|vh))(?: +(?:0|\d+(?:\.\d+)?(?:px|em|rem|%|vw|vh))){0,3}$/.test(
        value
      )
    )
      return undefined;
    if (type === 'opacity' && !/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(value))
      return undefined;
    if (type === 'font_weight' && !/^(?:normal|bold|[1-9]00)$/.test(value))
      return undefined;
    if (
      type === 'color' &&
      !/^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^;{}<>]+\))$/i.test(
        value
      )
    )
      return undefined;
    if (
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      !CSS.supports(cssProperty, value)
    )
      return undefined;
    return value;
  };
  const themed = (value, type) => {
    if (!record(value)) return cssValue(value, type);
    const light = cssValue(value.light, type),
      dark = cssValue(value.dark, type);
    return light || dark
      ? {...(light ? {light} : {}), ...(dark ? {dark} : {})}
      : undefined;
  };
  function sanitize(raw, includeAgents = true) {
    if (!record(raw)) return {};
    const result = {};
    for (const key of Object.keys(properties)) {
      const prop = properties[key];
      if (
        !includeAgents &&
        ['agents', 'default_agent', 'agent_card_url'].includes(key)
      )
        continue;
      const found = [
        key,
        ...(prop.aliases || []),
        ...(prop.inverted_aliases || []),
      ].find(
        (alias) =>
          own(raw, alias) &&
          (!prop.inverted_aliases || typeof raw[alias] === 'boolean')
      );
      if (!found) continue;
      const value = raw[found];
      let checked;
      switch (prop.type) {
        case 'texts':
          checked = textMap(value);
          break;
        case 'text_list':
          checked = Array.isArray(value)
            ? value.slice(0, prop.max_items).map(textMap).filter(Boolean)
            : undefined;
          break;
        case 'localized_url':
          checked = localizedUrl(value);
          break;
        case 'themed_url':
          checked = themedUrl(value);
          break;
        case 'locales':
          checked = locales(value);
          break;
        case 'locale':
          checked = locale(value);
          break;
        case 'phone':
          checked =
            typeof value === 'string' && /^\+[1-9]\d{1,14}$/.test(value.trim())
              ? value.trim()
              : undefined;
          break;
        case 'email':
          checked =
            typeof value === 'string' &&
            value.trim().length <= 254 &&
            /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.trim())
              ? value.trim()
              : undefined;
          break;
        case 'code':
          checked =
            key === 'brand_profile' ? brandProfileCode(value) : code(value);
          break;
        case 'url':
          checked = url(value);
          break;
        case 'option':
          checked = prop.options.includes(value) ? value : undefined;
          break;
        case 'agents':
          checked = agents(value);
          break;
        case 'ads':
          checked = ads(value);
          break;
        case 'boolean':
          checked =
            typeof value === 'boolean'
              ? (prop.inverted_aliases || []).includes(found)
                ? !value
                : value
              : undefined;
          break;
        default:
          checked = themed(value, prop.type);
      }
      if (checked !== undefined) result[key] = checked;
    }
    // Existing GoVisit-specific embeds used a translated product label by default.
    if (
      result.about_place_url &&
      !own(raw, 'about_place_url') &&
      own(raw, 'govisit_place_url') &&
      result.about_place_label === undefined
    ) {
      result.about_place_label = Object.fromEntries(
        Object.entries(catalog).map(([language, messages]) => [
          language,
          messages.govisit_place_link_text,
        ])
      );
    }
    return result;
  }
  function agents(value) {
    if (!Array.isArray(value)) return undefined;
    const seen = new Set(),
      result = [];
    for (const entry of value.slice(0, properties.agents.max_items)) {
      if (!record(entry)) continue;
      const id = code(entry.code),
        address = url(entry.agent_card_url);
      if (!id || !address || seen.has(id)) continue;
      seen.add(id);
      result.push({
        code: id,
        agent_card_url: address,
        name_text: textMap(entry.name_text),
        role_text: textMap(entry.role_text),
        description_text: textMap(entry.description_text),
        organization_name_text: textMap(entry.organization_name_text),
        avatar_url: url(entry.avatar_url),
        appearance_profile: code(entry.appearance_profile),
        configuration: sanitize(entry.configuration, false),
      });
    }
    return result.length ? result : undefined;
  }
  function themedUrl(value, validate = url) {
    if (!record(value)) return validate(value);
    const light = validate(value.light);
    const dark = validate(value.dark);
    return light || dark
      ? {...(light ? {light} : {}), ...(dark ? {dark} : {})}
      : undefined;
  }
  const themeValue = (value, mode) =>
    record(value) ? value[mode] || value.light || value.dark : value;
  function ads(value) {
    if (!Array.isArray(value)) return undefined;
    const seen = new Set();
    const result = [];
    for (const entry of value.slice(0, properties.ads.max_items)) {
      if (!record(entry)) continue;
      const id = code(entry.code);
      const target = url(entry.target_url);
      const description = textMap(entry.text);
      if (!id || !target || !description || seen.has(id)) continue;
      seen.add(id);
      result.push({
        code: id,
        target_url: target,
        text: description,
        tooltip_text: textMap(entry.tooltip_text),
        disclosure_text: textMap(entry.disclosure_text),
        icon_image_url: themedUrl(entry.icon_image_url),
        background_image_url: themedUrl(entry.background_image_url),
        badge_image_url: themedUrl(entry.badge_image_url),
      });
    }
    return result;
  }
  const overlay = (base, overrides) => {
    const result = {...base};
    for (const key of Object.keys(overrides)) {
      const value = overrides[key];
      const previous = result[key];
      if (record(value) && record(previous))
        result[key] = {...previous, ...value};
      else if (
        record(value) &&
        typeof previous === 'string' &&
        properties[key]?.type === 'texts'
      )
        result[key] = {und: previous, ...value};
      else result[key] = value;
    }
    return result;
  };
  function brandingSettings(raw) {
    const chatSettings = record(raw)
      ? Object.fromEntries(
          Object.entries(raw).filter(([key]) => key.startsWith('chat_'))
        )
      : {};
    const configuration = sanitize(chatSettings, false);
    const visualTypes = [
      'color',
      'gradient',
      'dimension',
      'font_family',
      'font_weight',
      'shadow',
      'opacity',
      'themed_url',
    ];
    const visualOptions = [
      'chat_launcher_closed_icon',
      'chat_launcher_closed_image_url',
      'chat_launcher_open_icon',
      'chat_launcher_label_source',
      'chat_launcher_label_text',
      'chat_body_watermark_position',
      'chat_header_title_text',
      'chat_header_subtitle_text',
      'chat_input_message_placeholder_text',
    ];
    const settings = Object.fromEntries(
      Object.entries(configuration).filter(
        ([key]) =>
          visualTypes.includes(properties[key].type) ||
          visualOptions.includes(key)
      )
    );
    for (const field of [
      'chat_header_logo_image_url',
      'chat_body_watermark_image_url',
    ]) {
      const asset = themedUrl(settings[field], (value) => {
        const address = url(value);
        return address && !isLocalHost(new URL(address).hostname)
          ? address
          : undefined;
      });
      if (asset) settings[field] = asset;
      else delete settings[field];
    }
    return settings;
  }
  async function fetchBrandProfile(profile, fetchImpl) {
    if (!brandProfileCode(profile) || typeof fetchImpl !== 'function')
      return {};
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetchImpl(
        `https://govisit.ai/api/brand-profiles/${profile}`,
        {
          credentials: 'omit',
          signal: controller.signal,
        }
      );
      if (!response.ok) return {};
      const data = await response.json();
      return data?.code === profile ? brandingSettings(data.configuration) : {};
    } catch (_) {
      return {};
    } finally {
      clearTimeout(timeout);
    }
  }
  function select(raw, explicitUrl) {
    // The original flat Floating Chat settings are already passed through the
    // legacy loader, with their original precedence and literal text. Do not
    // promote those scalar values to ICU templates in a second configuration.
    const input = {...raw};
    for (const key of [
      'title',
      'subtitle',
      'greeting',
      'newMessagePlaceholder',
      'primaryColor',
      'emailInputPlaceholder',
      'newMessagesNotificationText',
      'agentAvailableText',
      'agentUnavailableText',
    ]) {
      if (!record(input[key])) delete input[key];
    }
    const configuration = sanitize(input);
    const available = configuration.agents || [];
    const direct = url(explicitUrl) || configuration.agent_card_url;
    const agent = direct
      ? available.find((entry) => entry.agent_card_url === direct)
      : available.find((entry) => entry.code === configuration.default_agent) ||
        available[0];
    const selected = overlay(configuration, agent ? agent.configuration : {});
    if (agent && agent.appearance_profile)
      selected.appearance_profile = agent.appearance_profile;
    delete selected.agents;
    delete selected.agent_card_url;
    delete selected.default_agent;
    return {
      agent,
      agent_card_url: direct || (agent && agent.agent_card_url),
      configuration: selected,
      agents: available,
    };
  }
  const mode = (scheme, dark, hostScheme) =>
    scheme === 'dark' ||
    (scheme === 'system' && dark) ||
    (scheme === 'host' && (hostScheme === 'dark' || (!hostScheme && dark)))
      ? 'dark'
      : 'light';
  // Resolve custom properties from the host's computed style, including
  // variables used inside gradients. Bound recursion to handle circular and
  // malformed values, then validate the complete resulting CSS value.
  function resolveVariables(value, variable, depth = 0) {
    if (typeof value !== 'string' || depth > 12) return undefined;
    const start = value.indexOf('var(');
    if (start === -1) return value;
    let balance = 1,
      end = start + 4,
      separator = -1;
    for (; end < value.length; end++) {
      const character = value[end];
      if (character === '(') balance++;
      else if (character === ')') balance--;
      else if (character === ',' && balance === 1 && separator === -1)
        separator = end;
      if (balance === 0) break;
    }
    if (balance !== 0) return undefined;
    const name = value
      .slice(start + 4, separator === -1 ? end : separator)
      .trim();
    if (!/^--[\w-]+$/.test(name)) return undefined;
    const fallback =
      separator === -1 ? undefined : value.slice(separator + 1, end).trim();
    const replacement = resolveVariables(
      (variable && variable(name)) || fallback,
      variable,
      depth + 1
    );
    if (replacement === undefined) return undefined;
    return resolveVariables(
      value.slice(0, start) + replacement + value.slice(end + 1),
      variable,
      depth + 1
    );
  }
  function resolve(
    raw,
    language,
    colorMode,
    variable,
    languageSelected = false
  ) {
    const configuration = sanitize(raw, false),
      result = {};
    for (const key of Object.keys(configuration)) {
      const prop = properties[key],
        value = configuration[key];
      if (prop.type === 'texts') result[key] = localized(value, language);
      else if (prop.type === 'text_list')
        result[key] = value
          .map((entry) =>
            localized(entry, language, languageSelected ? language : 'en')
          )
          .filter(Boolean);
      else if (prop.type === 'localized_url') {
        result[key] = record(value)
          ? [...languageCandidates(language), 'en']
              .map((tag) => value[tag])
              .find(Boolean)
          : value;
      } else if (prop.type === 'themed_url')
        result[key] = themeValue(value, colorMode);
      else if (prop.type === 'ads')
        result[key] = value
          .map((ad) => ({
            ...ad,
            text: localized(ad.text, language),
            tooltip_text: localized(
              ad.tooltip_text,
              language,
              languageSelected ? language : 'en'
            ),
            disclosure_text: localized(
              ad.disclosure_text,
              language,
              languageSelected ? language : 'en'
            ),
            icon_image_url: themeValue(ad.icon_image_url, colorMode),
            background_image_url: themeValue(
              ad.background_image_url,
              colorMode
            ),
            badge_image_url: themeValue(ad.badge_image_url, colorMode),
          }))
          .filter((ad) => ad.text);
      else if (
        [
          'color',
          'gradient',
          'dimension',
          'font_family',
          'font_weight',
          'shadow',
          'opacity',
        ].includes(prop.type)
      ) {
        let chosen = themeValue(value, colorMode);
        if (typeof chosen === 'string' && chosen.includes('var(')) {
          chosen = cssValue(resolveVariables(chosen, variable), prop.type);
        }
        result[key] = chosen;
      } else result[key] = value;
    }
    return result;
  }
  const defaultText = (key, language) => {
    for (const tag of languageCandidates(language)) {
      if (catalog[tag] && catalog[tag][key]) return catalog[tag][key];
    }
    return catalog.en[key];
  };
  function pageLanguage(doc, nav, explicit) {
    const chosen =
      locale(explicit) ||
      locale(doc && doc.documentElement && doc.documentElement.lang);
    if (chosen) return chosen;
    if (doc && doc.location && typeof doc.querySelectorAll === 'function') {
      const current = new URL(doc.location.href);
      current.hash = '';
      const canonical =
        typeof doc.querySelector === 'function'
          ? doc.querySelector('link[rel="canonical"][href]')
          : null;
      for (const link of doc.querySelectorAll(
        'link[rel="alternate"][hreflang][href]'
      )) {
        try {
          const address = new URL(link.href, current.href);
          address.hash = '';
          const tag = locale(link.getAttribute('hreflang'));
          if (
            tag &&
            (address.href === current.href ||
              (canonical && address.href === canonical.href))
          )
            return tag;
        } catch (_) {}
      }
    }
    return locale(nav && nav.language) || 'en';
  }
  return {
    sanitize,
    brandingSettings,
    fetchBrandProfile,
    select,
    resolve,
    overlay,
    mode,
    pageLanguage,
    pageLocales,
    localized,
    locale,
    runtimeLocales,
    maxAds: properties.ads.max_items,
    url,
    languageCandidates,
    defaultText,
    cardConfiguration,
    isLocalHost,
  };
}
module.exports = {
  createUIConfig,
  uiConfig: createUIConfig(
    require('./configuration-schema.json'),
    require('./translations.json')
  ),
};
