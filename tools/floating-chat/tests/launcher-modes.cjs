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
