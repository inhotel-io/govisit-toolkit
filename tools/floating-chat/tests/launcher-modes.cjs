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
      {launcher_closed_image_url: 'https://127.0.0.1/icon.svg'},
      'https://example.test/card.json'
    ).launcher_closed_image_url,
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
    element({href, 'aria-label': 'Visit the hotel'}),
    element({href, target: '_blank'}),
  ];
  const image = element({src: 'https://example.test/chat.svg'});
  const label = element();
  links[0].querySelector = (selector) =>
    selector.includes('image') ? image : label;
  links[1].querySelector = () => null;
  let listener;
  const doc = {
    querySelectorAll: () => links,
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
      launcher_open_icon: 'close',
      launcher_background_gradient: 'linear-gradient(145deg, #465ea4, #232f52)',
      launcher_label_source: 'custom',
      launcher_label_text: 'Ask us',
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
  assert.equal(image.style.backgroundImage, state.values.launcher_background_gradient);
  assert.equal(click(null), false);
  assert.equal(click(links[0], {ctrlKey: true}), false);
  assert.equal(click(links[0]), true);
  assert.ok(
    links.every((link) => link.getAttribute('aria-expanded') === 'true')
  );
  assert.match(image.getAttribute('src'), /^data:image\/svg\+xml,/);
  assert.equal(label.textContent, 'Ask us');
  assert.equal(click(links[1]), true);
  assert.ok(
    links.every((link) => link.getAttribute('aria-expanded') === 'false')
  );
  assert.equal(image.getAttribute('src'), 'https://example.test/chat.svg');
  assert.ok(links.every((link) => link.getAttribute('href') === href));
  assert.equal(links[1].getAttribute('target'), '_blank');
  controller.dispose();
  assert.equal(links[0].getAttribute('aria-label'), 'Visit the hotel');
  assert.equal(links[0].getAttribute('aria-expanded'), null);
  assert.equal(label.textContent, '');
  assert.equal(listener, undefined);
});


test('a hosted brand supplies visual defaults before website overrides', async () => {
  const calls = [];
  const brand = await uiConfig.fetchBrandProfile('govisit_demo', async (url, options) => {
    calls.push({url, credentials: options.credentials});
    return {ok: true, json: async () => ({code: 'govisit_demo', configuration: {
      header_background_color: {light: '#334455', dark: '#112233'},
      launcher_size: '64px',
      launcher_closed_icon: 'avatar',
      agent_card_url: 'https://other.example/card.json',
      greeting_text: 'A different greeting',
      analytics_tracking_enabled: true,
    }})};
  });
  assert.deepEqual(calls, [{url: 'https://govisit.ai/api/brand-profiles/govisit_demo', credentials: 'omit'}]);
  assert.deepEqual(brand, {
    header_background_color: {light: '#334455', dark: '#112233'},
    launcher_size: '64px', launcher_closed_icon: 'avatar',
  });
  assert.deepEqual(uiConfig.overlay(brand, {header_background_color: {light: '#ffffff'}}).header_background_color, {light: '#ffffff', dark: '#112233'});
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
      window: {FloatingChatWindow: {config: {agent_card_url: 'https://example.test/card.json', header_title_font_size: '24px', ...config}}, fetch: async () => ({ok: true, json: async () => ({code: 'govisit_demo', configuration: {header_title_font_size: '22px', header_background_color: '#334455'}})})},
      document: {currentScript: {getAttribute: name => name === attribute ? 'govisit_demo' : null}, createElement: () => ({}), body: {appendChild() {}}, getElementById: () => ({})},
      za: () => ({d: {render: value => {clearTimeout(timer); resolve(value);}}}),
      Q: {d: {createElement: (_, value) => value}},
    });
  });
  assert.equal(props.sharedConfig.header_title_font_size, '24px');
  assert.equal(props.sharedConfig.header_background_color, '#334455');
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
          configuration: {header_background_color: '#334455'},
        }),
      };
    }),
    {header_background_color: '#334455'}
  );
});
