const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createLauncherModes} = require('../shared-ui/launcher-modes');
const {uiConfig} = require('../shared-ui/configuration');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const modes = createLauncherModes();

test('the bundled launcher reads the explicit script mode before the page configuration', () => {
  const script = fs.readFileSync(
    path.join(__dirname, '../public/widget.js'),
    'utf8'
  );
  const bootstrap = script.slice(
    script.indexOf('    // shared-ui:start'),
    script.indexOf('    var sr = document.createElement')
  );
  const read = (attribute, config) =>
    vm.runInNewContext(bootstrap + '\nlauncherMode;', {
      URL,
      ACCOUNT_ID: -1,
      window: {
        FloatingChatWindow: {
          config: {
            agent_card_url: 'https://example.test/card.json',
            launcher_mode: config,
          },
        },
      },
      document: {
        currentScript: {
          getAttribute: (name) =>
            name === 'data-launcher-mode' ? attribute : null,
        },
      },
    });
  assert.equal(read('basic', 'flexible'), 'basic');
  assert.equal(read(null, 'flexible'), 'flexible');
  assert.equal(read(null, undefined), undefined);
  assert.equal(
    uiConfig.cardConfiguration(
      {chat_launcher_closed_image_url: 'https://127.0.0.1/icon.svg'},
      'https://example.test/card.json'
    ).chat_launcher_closed_image_url,
    undefined
  );
});

test('a managed launcher uses the display name and short assistant role', () => {
  const address = 'https://example.test/card.json';
  const identity = (displayName) =>
    modes.cardIdentity(
      {
        name: 'Hotel – Admin',
        capabilities: {
          extensions: [
            {
              uri: 'https://www.inhotel.io/agents/extensions/inhotel-metadata',
              params: {displayName, role: 'Admin Assistant'},
            },
          ],
        },
      },
      address,
      uiConfig.url,
      uiConfig.isLocalHost
    );
  assert.equal(identity('Alex').name, 'Alex');
  assert.equal(identity('').name, '');
  assert.equal(identity('Alex').role, 'Admin');
});

test('Basic and Flexible are explicit modes; omitted and invalid modes preserve the legacy path', () => {
  for (const mode of ['basic', 'flexible']) {
    assert.equal(modes.mode(mode), mode);
    assert.equal(uiConfig.sanitize({launcher_mode: mode}).launcher_mode, mode);
  }
  assert.equal(modes.mode(undefined), undefined);
  assert.equal(modes.mode('automatic'), undefined);
  assert.equal(
    uiConfig.sanitize({launcher_mode: 'unknown'}).launcher_mode,
    undefined
  );
  assert.equal(modes.size('20px'), '32px');
  assert.equal(modes.size('100px'), '88px');
  assert.equal(modes.size('64px'), '64px');
  assert.equal(modes.basicColor('transparent'), '#465ea4');
  assert.equal(
    modes.basicColor({light: '#112233', dark: '#445566'}),
    '#112233'
  );
});

function element(attributes = {}) {
  const attrs = new Map(Object.entries(attributes));
  return {
    isConnected: true,
    hidden: false,
    style: {},
    textContent: '',
    getAttribute: (key) => (attrs.has(key) ? attrs.get(key) : null),
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: (key) => attrs.delete(key),
    hasAttribute: (key) => attrs.has(key),
  };
}

test('Flexible links retain normal navigation before readiness, and marked launchers share the chat state', () => {
  const href = 'https://govisit.ai/en/places/example-hotel';
  const links = [
    element({href, 'data-floating-chat-trigger': '', 'aria-label': 'Visit the hotel'}),
    element({href: href + '?launch=floating-chat', target: '_blank'}),
  ];
  const ordinary = element({href});
  const image = element({src: 'https://example.test/chat.svg'});
  const label = element();
  links[0].querySelector = (selector) =>
    selector.includes('image') ? image : label;
  links[1].querySelector = () => null;
  let listener;
  const doc = {
    querySelectorAll: () => [...links, ordinary],
    addEventListener: (event, fn) => {
      assert.equal(event, 'click');
      listener = fn;
    },
    removeEventListener: (event, fn) => {
      assert.equal(event, 'click');
      assert.equal(fn, listener);
      listener = undefined;
    },
  };
  const state = {
    ready: false,
    open: false,
    values: {
      chat_launcher_open_icon: 'close',
      chat_launcher_size: '32px',
      chat_launcher_background_gradient: 'linear-gradient(145deg, #465ea4, #232f52)',
      chat_launcher_label_source: 'custom',
      chat_launcher_label_text: 'Ask us',
    },
  };
  let controller;
  controller = modes.bindFlexible(
    doc,
    () => state,
    () => {
      state.open = !state.open;
      controller.sync();
    }
  );
  function click(link, extra = {}) {
    let prevented = false;
    listener({
      target: {closest: () => link},
      button: 0,
      preventDefault: () => {
        prevented = true;
      },
      ...extra,
    });
    return prevented;
  }
  assert.equal(click(links[0]), false);
  state.ready = true;
  controller.sync();
  assert.equal(links[0].getAttribute('aria-expanded'), 'false');
  assert.equal(image.style.backgroundImage, state.values.chat_launcher_background_gradient);
  assert.equal(click(null), false);
  assert.equal(click(ordinary), false);
  assert.equal(ordinary.getAttribute('aria-expanded'), null);
  assert.equal(click(links[0], {ctrlKey: true}), false);
  assert.equal(click(links[0]), true);
  assert.ok(
    links.every((link) => link.getAttribute('aria-expanded') === 'true')
  );
  assert.match(image.getAttribute('src'), /^data:image\/svg\+xml,/);
  assert.equal(image.style.padding, '7px');
  assert.equal(label.textContent, 'Ask us');
  assert.equal(click(links[1]), true);
  assert.ok(
    links.every((link) => link.getAttribute('aria-expanded') === 'false')
  );
  assert.equal(image.getAttribute('src'), 'https://example.test/chat.svg');
  assert.equal(links[0].getAttribute('href'), href);
  assert.equal(links[1].getAttribute('href'), href + '?launch=floating-chat');
  links[1].setAttribute('href', href);
  controller.sync();
  assert.equal(links[1].getAttribute('aria-expanded'), null);
  assert.equal(click(links[1]), false);
  assert.equal(links[1].getAttribute('target'), '_blank');
  controller.dispose();
  assert.equal(links[0].getAttribute('aria-label'), 'Visit the hotel');
  assert.equal(links[0].getAttribute('aria-expanded'), null);
  assert.equal(label.textContent, '');
  assert.equal(listener, undefined);
});


test('agent-specific Flexible links select only configured agents and expose the active panel', () => {
  const links = ['admin', 'reservations', 'unknown'].map(code => element({
    href: '/contact', 'data-floating-chat-trigger': '', 'data-floating-chat-agent': code,
  }));
  for (const link of links) link.querySelector = () => null;
  let listener;
  const doc = {
    querySelectorAll: () => links,
    addEventListener: (_, fn) => { listener = fn; },
    removeEventListener() {},
  };
  const state = {ready: true, open: true, agentCodes: ['admin', 'reservations'], selectedAgent: 'admin'};
  const selected = [];
  const controller = modes.bindFlexible(doc, () => state, link => selected.push(link.getAttribute('data-floating-chat-agent')));
  controller.sync();
  assert.equal(links[0].getAttribute('aria-expanded'), 'true');
  assert.equal(links[1].getAttribute('aria-expanded'), 'false');
  assert.equal(links[2].getAttribute('aria-expanded'), null);
  for (const link of links.slice(1)) listener({target: {closest: () => link}, button: 0, preventDefault() {}});
  assert.deepEqual(selected, ['reservations']);
  state.selectedAgent = 'reservations';
  controller.sync();
  assert.equal(links[0].getAttribute('aria-expanded'), 'false');
  assert.equal(links[1].getAttribute('aria-expanded'), 'true');
  controller.dispose();
});

test('the public launcher preserves the last marked agent and close intent during loading', async () => {
  const script = fs.readFileSync(path.join(__dirname, '../public/widget.js'), 'utf8');
  const bootstrap = script.slice(script.indexOf('    // shared-ui:start'), script.lastIndexOf('  })();'));
  let finishBrand;
  const brand = new Promise(resolve => { finishBrand = resolve; });
  const listeners = new Map(), windowListeners = new Map(), rendered = [];
  const codes = ['admin', 'reservations', 'concierge'];
  const installation = {config: {
    brand_profile: 'govisit_default', launcher_mode: 'flexible',
    agents: codes.map(code => ({code, agent_card_url: `https://${code}.agents.inhotel.io/.well-known/agent-card.json`})),
  }};
  const node = {isConnected: false, remove() { this.isConnected = false; }};
  let instance;
  const document = {
    currentScript: {getAttribute: name => name === 'data-appearance-profile' ? 'explicit_profile' : null},
    createElement: () => node,
    body: {appendChild: item => { item.isConnected = true; }},
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: name => listeners.delete(name),
  };
  vm.runInNewContext(bootstrap, {
    URL, AbortController, setTimeout, clearTimeout, ACCOUNT_ID: -1, ND: '', OD: '', Zq: {}, qs: {}, document,
    window: {
      FloatingChatWindow: installation, fetch: () => brand,
      addEventListener: (name, handler) => windowListeners.set(name, handler),
      removeEventListener: name => windowListeners.delete(name),
    },
    za: () => ({d: {render(props, target) {
      assert.equal(target, node);
      rendered.push(props);
      instance = {
        props, state: {isLoaded: false, isOpen: !!props.initialOpen, config: {}},
        setPendingVisibility(open) { this.state.isOpen = open; },
      };
      props.widgetRef(instance);
    }, unmountComponentAtNode() {}}}),
    Q: {d: {createElement: (_, value) => value}},
  });
  function click(code) {
    let prevented = false;
    const link = element({href: '/contact', 'data-floating-chat-trigger': '', 'data-floating-chat-agent': code});
    listeners.get('click')({target: {closest: () => link}, button: 0, preventDefault() { prevented = true; }});
    return prevented;
  }
  assert.equal(click('unknown'), false);
  assert.equal(click('reservations'), true);
  assert.equal(click('concierge'), true);
  windowListeners.get('inhotel:close')();
  finishBrand({ok: true, json: async () => ({code: 'govisit_default', configuration: {}})});
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(rendered.at(-1).inbox, 'concierge');
  assert.equal(rendered.at(-1).appearanceProfile, 'explicit_profile');
  assert.equal(rendered.at(-1).initialOpen, false);
  assert.equal(click('admin'), true);
  assert.equal(rendered.at(-1).inbox, 'admin');
  assert.equal(rendered.at(-1).initialOpen, true);
  assert.equal(click('reservations'), true);
  assert.equal(rendered.at(-1).inbox, 'reservations');
  assert.equal(rendered.at(-1).appearanceProfile, 'explicit_profile');
  windowListeners.get('inhotel:close')();
  assert.equal(instance.state.isOpen, false);
  assert.equal(click('reservations'), true);
  assert.equal(instance.state.isOpen, true);
  instance.props.hideOutsideWorkingHours = true;
  instance.state.config.isOutsideWorkingHours = true;
  assert.equal(click('reservations'), false);
  installation.destroy();
  assert.equal(listeners.size, 0);
  assert.equal(windowListeners.size, 0);
  assert.equal(node.isConnected, false);
});

test('a detached or replaced script cannot take ownership of a new installation', () => {
  const script = fs.readFileSync(path.join(__dirname, '../public/widget.js'), 'utf8');
  for (const currentScript of [{isConnected: false}, {isConnected: true}]) {
    const installation = {script: {isConnected: true}};
    vm.runInNewContext(script, {window: {FloatingChatWindow: installation}, document: {currentScript}});
    assert.equal(installation.destroy, undefined);
  }
});

test('URL launch markers require a real HTTPS GoVisit place and the exact query value', () => {
  const id = '2cc8dcaa-a919-4735-9dd4-31d2a891b82b';
  const trigger = (href, attrs = {}) => {
    const link = element({href, ...attrs});
    return modes.getTrigger({target: {closest: () => link}, button: 0}) === link;
  };
  for (const url of [
    'https://govisit.ai/en/places/example?launch=floating-chat',
    'https://www.govisit.ai/de/places/example/?ref=web&launch=floating-chat#contact',
    `https://govisit.ai/places/gers/${id}/en?launch=floating-chat`,
    `https://govisit.ai/places/${id}?launch=floating-chat`,
  ]) assert.equal(trigger(url), true, url);
  for (const url of [
    'https://govisit.ai/en/places/example',
    'https://govisit.ai/en/places/example?launch=other',
    'https://govisit.ai/en/places/example#launch=floating-chat',
    'https://govisit.ai/en/places/example?next=launch=floating-chat',
    'https://govisit.ai/en/places/example/blog?launch=floating-chat',
    'https://govisit.ai/en/destinations/ch?launch=floating-chat',
    'https://govisit.ai.example.org/en/places/example?launch=floating-chat',
    'https://govisit.ai@example.org/en/places/example?launch=floating-chat',
    'https://example.org/?next=https://govisit.ai/en/places/example&launch=floating-chat',
    'http://govisit.ai/en/places/example?launch=floating-chat',
  ]) assert.equal(trigger(url), false, url);
  assert.equal(trigger('https://example.org/custom-chat', {'data-floating-chat-trigger': ''}), true);
  assert.equal(trigger('https://govisit.ai/en/places/example?launch=floating-chat', {download: ''}), false);
});

test('a hosted brand supplies visual defaults before website overrides', async () => {
  const calls = [];
  const brand = await uiConfig.fetchBrandProfile('govisit_demo', async (url, options) => {
    calls.push({url, credentials: options.credentials});
    return {ok: true, json: async () => ({code: 'govisit_demo', configuration: {
      chat_header_background_color: {light: '#334455', dark: '#112233'},
      chat_launcher_size: '64px',
      chat_launcher_closed_icon: 'avatar',
      map_header_background_color: '#cc0000',
      header_background_color: '#cc0000',
      primaryColor: '#cc0000',
      agent_card_url: 'https://other.example/card.json',
      greeting_text: 'A different greeting',
      analytics_tracking_enabled: true,
    }})};
  });
  assert.deepEqual(calls, [{url: 'https://govisit.ai/api/brand-profiles/govisit_demo', credentials: 'omit'}]);
  assert.deepEqual(brand, {
    chat_header_background_color: {light: '#334455', dark: '#112233'},
    chat_launcher_size: '64px', chat_launcher_closed_icon: 'avatar',
  });
  assert.deepEqual(uiConfig.overlay(brand, {chat_header_background_color: {light: '#ffffff'}}).chat_header_background_color, {light: '#ffffff', dark: '#112233'});
  const localizedTitle = uiConfig.overlay(
    {chat_header_title_text: '{organization_name}'},
    {chat_header_title_text: {en: 'Ask our team'}}
  );
  assert.deepEqual(localizedTitle.chat_header_title_text, {
    und: '{organization_name}',
    en: 'Ask our team',
  });
  assert.equal(uiConfig.resolve(localizedTitle, 'en', 'light').chat_header_title_text, 'Ask our team');
  assert.equal(uiConfig.resolve(localizedTitle, 'cs', 'light', undefined, true).chat_header_title_text, '{organization_name}');
  assert.deepEqual(await uiConfig.fetchBrandProfile('invalid/path', () => {throw Error('unexpected request');}), {});
  assert.deepEqual(await uiConfig.fetchBrandProfile('missing', async () => ({ok: false})), {});
});

test('the real bundled launcher accepts both brand profile attribute spellings and configuration codes', async () => {
  const script = fs.readFileSync(path.join(__dirname, '../public/widget.js'), 'utf8');
  const bootstrap = script.slice(script.indexOf('    // shared-ui:start'), script.lastIndexOf('  })();'));
  for (const [attribute, config] of [['data-brand-profile', {}], ['data-branding-profile', {}], [null, {brand_profile: 'govisit_demo'}], [null, {branding_profile: 'govisit_demo'}]]) {
  const props = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('launcher did not render')), 1000);
    vm.runInNewContext(bootstrap, {
      URL, AbortController, setTimeout, clearTimeout, ACCOUNT_ID: -1, ND: '', OD: '', Zq: {}, qs: {},
      window: {FloatingChatWindow: {config: {agent_card_url: 'https://example.test/card.json', chat_header_title_font_size: '24px', ...config}}, fetch: async () => ({ok: true, json: async () => ({code: 'govisit_demo', configuration: {chat_header_title_font_size: '22px', chat_header_background_color: '#334455'}})})},
      document: {currentScript: {getAttribute: name => name === attribute ? 'govisit_demo' : null}, createElement: () => ({}), body: {appendChild() {}}, getElementById: () => ({})},
      za: () => ({d: {render: value => {clearTimeout(timer); resolve(value);}}}),
      Q: {d: {createElement: (_, value) => value}},
    });
  });
  assert.equal(props.sharedConfig.chat_header_title_font_size, '24px');
  assert.equal(props.sharedConfig.chat_header_background_color, '#334455');
  }
  assert.equal(uiConfig.sanitize({brand_profile: 'new', branding_profile: 'old'}).brand_profile, 'new');
});

test('place-specific default brand profile codes resolve without relaxing other code fields', async () => {
  const profile = '12a45678-abcd-1234-abcd-123456789abc_default';
  assert.equal(
    uiConfig.sanitize({brand_profile: profile}).brand_profile,
    profile
  );
  assert.equal(
    uiConfig.sanitize({appearance_profile: profile}).appearance_profile,
    undefined
  );
  assert.deepEqual(
    await uiConfig.fetchBrandProfile(profile, async (url) => {
      assert.equal(url, 'https://govisit.ai/api/brand-profiles/' + profile);
      return {
        ok: true,
        json: async () => ({
          code: profile,
          configuration: {chat_header_background_color: '#334455'},
        }),
      };
    }),
    {chat_header_background_color: '#334455'}
  );
});

test('the bundled mobile iframe tracks visual viewport height and panning and removes listeners', async () => {
  const served = fs.readFileSync(path.join(__dirname, '../public/widget.js'), 'utf8');
  const start = served.indexOf('      observeMobileChatViewport = function');
  const end = served.indexOf('      Xq = (function', start);
  assert.ok(start >= 0 && end > start, 'mobile viewport observer must be in the served launcher');
  const definition = served.slice(start, end).trimEnd().replace(/,$/, ';');
  const observe = vm.runInNewContext('var ' + definition + '\nobserveMobileChatViewport;');
  const values = new Map();
  let topShift = 0;
  let hidden = false;
  let mobile = true;
  let onAttributeChange;
  const original = 'width=device-width, initial-scale=1, interactive-widget=resizes-visual';
  const meta = {
    content: original,
    getAttribute() { return this.content; },
  };
  const document = { querySelector: () => meta };
  const iframe = {
    style: { getPropertyValue: (name) => values.get(name) || '', setProperty: (name, value) => values.set(name, value) },
    getAttribute: () => String(hidden),
    getBoundingClientRect: () => ({
      top: Number.parseFloat(values.get('--floating-chat-viewport-top') || '0px') + topShift,
      left: Number.parseFloat(values.get('--floating-chat-viewport-left') || '0px'),
    }),
  };
  const viewport = Object.assign(new EventTarget(), { width: 390, height: 844, offsetLeft: 0, offsetTop: 0 });
  const host = Object.assign(new EventTarget(), {
    visualViewport: viewport, innerWidth: 390, innerHeight: 844,
    setTimeout, clearTimeout,
    document,
    MutationObserver: class {
      constructor(callback) { onAttributeChange = callback; }
      observe() {}
      disconnect() { onAttributeChange = null; }
    },
    matchMedia: () => ({matches: mobile}),
    getComputedStyle: () => ({
      top: values.get('--floating-chat-viewport-top') || '0px',
      left: values.get('--floating-chat-viewport-left') || '0px',
    }),
  });
  const cleanup = observe(iframe, host);
  assert.equal(meta.content, 'width=device-width, initial-scale=1, interactive-widget=resizes-content');
  hidden = true;
  onAttributeChange();
  assert.equal(meta.content, original);
  hidden = false;
  onAttributeChange();
  assert.match(meta.content, /interactive-widget=resizes-content/);
  mobile = false;
  host.dispatchEvent(new Event('resize'));
  assert.equal(meta.content, original);
  mobile = true;
  host.dispatchEvent(new Event('resize'));
  assert.match(meta.content, /interactive-widget=resizes-content/);
  assert.equal(values.get('--floating-chat-viewport-height'), '844px');
  assert.equal(values.get('--floating-chat-viewport-top'), '0px');
  viewport.height = 500;
  viewport.width = 340;
  viewport.offsetLeft = 25;
  viewport.offsetTop = 40;
  viewport.dispatchEvent(new Event('resize'));
  viewport.dispatchEvent(new Event('scroll'));
  assert.equal(values.get('--floating-chat-viewport-height'), '500px');
  assert.equal(values.get('--floating-chat-viewport-top'), '40px');
  assert.equal(values.get('--floating-chat-viewport-width'), '340px');
  assert.equal(values.get('--floating-chat-viewport-left'), '25px');
  topShift = -28;
  viewport.dispatchEvent(new Event('scrollend'));
  assert.equal(values.get('--floating-chat-viewport-top'), '68px');
  assert.equal(iframe.getBoundingClientRect().top, 40);
  topShift = 0;
  viewport.width = 390;
  viewport.offsetLeft = 0;
  // WebKit can emit the resize event before reporting the final pan. The
  // visible area begins at 40px, but the event initially reports zero.
  viewport.height = 500;
  viewport.offsetTop = 0;
  viewport.dispatchEvent(new Event('resize'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  viewport.offsetTop = 40;
  // No further browser event is guaranteed when the measurement settles.
  await new Promise((resolve) => setTimeout(resolve, 250));
  const bottom = () => iframe.getBoundingClientRect().top + Number.parseFloat(values.get('--floating-chat-viewport-height'));
  assert.equal(bottom(), 540);
  // The same race can change only the height, leaving the header aligned.
  viewport.height = 450;
  viewport.dispatchEvent(new Event('resize'));
  await new Promise((resolve) => setTimeout(resolve, 80));
  viewport.height = 500;
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(bottom(), 540);
  viewport.height = 844;
  viewport.offsetTop = 0;
  viewport.dispatchEvent(new Event('resize'));
  assert.equal(values.get('--floating-chat-viewport-height'), '844px');
  assert.equal(values.get('--floating-chat-viewport-top'), '0px');
  cleanup();
  assert.equal(meta.content, original);
  assert.equal(onAttributeChange, null);
  viewport.height = 450;
  viewport.dispatchEvent(new Event('resize'));
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(values.get('--floating-chat-viewport-height'), '844px');
  assert.match(served, /top: 'var\(--floating-chat-viewport-top, 0px\) !important'/);
  assert.match(served, /height: 'var\(--floating-chat-viewport-height, 100dvh\) !important'/);
});
