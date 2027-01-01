# Focus Chat

Contextual chat for hotel, travel, and other websites. Focus Chat opens a chat beside the link or button the guest chooses and sends the assistant the configured part of that page.

Focus Chat v0.3.4 is a standalone React/TypeScript implementation using shared chat components and agent transport from Agent Extensions. Its lightweight classic-script launcher registers the existing elements and triggers. The first chat interaction loads a version-matched runtime containing React and the conversation UI.

## Flexible installation

Load the numbered v0.3.4 browser script and mark ordinary links or buttons. Configure a default agent in the head when appropriate.

```html
<script>
  window.InhotelFocusChat = {
    defaults: {
      agentCardUrl: "https://assistant.example.com/.well-known/agent-card.json",
      sourceContext: "body"
    }
  };
</script>
<script defer src="https://embed.agents.inhotel.io/focus-chat/v0.3.4/focus-chat.min.js"></script>

<a href="/contact" data-focus-chat-trigger>Ask the concierge</a>

<section id="spa">
  <h2>Spa</h2>
  <p>Browse the treatment menu.</p>
  <a href="/spa"
     data-focus-chat-trigger
     data-focus-chat-agent-card-url="https://spa.example.com/.well-known/agent-card.json"
     data-focus-chat-source-context="h2"
     data-focus-chat-config='{"chat_header_title_text":"Ask about the spa","chat_header_background_color":"#356174"}'>
    Ask the spa
  </a>
</section>
```

Use `data-focus-chat-trigger` on a link or button. The `data-focus-chat-config` attribute accepts JSON or the ID of a JSON script, such as `#spa-settings`. Individual `data-focus-chat-*` settings override those JSON settings. A button should declare `type="button"` if it is inside a form. Links keep their existing valid fallback destination and modifier-key navigation.

A platform that strips custom attributes can use an explicit marker in its normal fallback destination, for example `/contact?launch=focus-chat`. This uses the global agent by default. The optional `agent-card-url` query parameter on a marked link can specify another card. The loader also accepts the aliases `data-focus-chat-launch` and `?focus-chat=1`.

When scripting is unavailable, an ordinary link still navigates to its own destination. A marked link with no usable configured agent also retains navigation.

The loader may alternatively specify its default agent using `data-agent-card-url` and defaults using `data-config` (inline JSON or `#settings-id`).

## Existing integrations

Direct custom elements and external selector-based triggers continue to work.

```html
<button id="open-agent" type="button">Ask the agent</button>
<focus-chat agent_card_url="/.well-known/agent-card.json"
  config='{"sourceTriggerSelector":"#open-agent","sourceContext":"h2"}'>
</focus-chat>
<script defer src="https://embed.agents.inhotel.io/focus-chat/v0.3.4/focus-chat.min.js"></script>
```

The legacy single-agent head-only script injects one custom element with `sourceTriggerSelector: 'a[href$="/focus-chat"]'` and `sourceContext: "body"`; that exact installation contract works. The historical script controls its own navigation interception. A bare `/focus-chat` link outside such an explicit selector is an ordinary link.

The library accepts `agent_card_url`, `agentCardUrl`, and `agent-card-url`; trim whitespace and resolve relative addresses against the page. The v0.1 tag `<inhotel-agent card_url="...">` and explicit card-bearing `<agent>` upgrade also remain available.

## Configuration

Settings are applied in this order, from highest to lowest priority.

1. Explicit element settings or the Flexible trigger's data attributes.
2. Element or trigger JSON configuration.
3. Loader defaults.
4. Prefetched per-agent configuration from `window.InhotelSettings.getFlat(inboxId)`.
5. Agent card metadata.
6. Focus Chat defaults.

Use the current shared configuration names for new integrations, such as `chat_header_title_text`, `greeting_text`, `chat_header_background_color`, and `chat_input_message_placeholder_text`. CSS variables resolve against the widget host or Flexible link/button.

Existing v0.2 integrations continue to work. The [legacy v0.2 migration reference](https://www.inhotel.io/en/docs/products/focus-chat/api/legacy-v0-2) maps previous names to the current shared names. See the [runtime compatibility reference](docs/compatibility.md) for implementation details.

## Programmatic use

```js
const widget = document.querySelector("focus-chat");
widget.agentCardUrl = "/.well-known/agent-card.json";
widget.config = { sourceContext: "body" };
await widget.openChat();
await widget.sendMessage("What's available today?");
widget.clearChat();
widget.closeChat();
```

`__openFromTrigger(anchor)` stays available to existing integrations. `window.InhotelFocusChat.getAttributeValue`, `getConfigValue`, and `window.resetFocusChats()` are retained.

## Build and test

Node.js 22 or newer.

```sh
npm ci
npm run verify:shared
npm run typecheck
npx playwright install chromium
npm test
```

`npm run build` writes readable and minified browser scripts to `dist/v0.3.4/` and the versioned on-demand runtime, with the license, notices, and SHA-256 manifest. Publish all manifest files together. React 19.3 and TypeScript 7.1 are the current supported build runtime. The standalone asset uses modern browser standards and contains its own React runtime.

The browser tests use controlled loopback routes for agent cards and RPC responses. They compare the historical v0.2/latest fixtures and the current build, exercise v0.1 markup, and reproduce the original head-only snippet.

Generated shared source in `vendor/shared-chat/` ships with a canonical source manifest. When the shared package changes, run its synchronization command from the repo root and commit the resulting Focus snapshot. The runtime reuses the shared agent-card parser, A2A transport, Send button, Close icon, Markdown content, and provider branding. The Focus-specific React popup keeps contextual behavior and the legacy message-bubble and composer appearance.

The Focus Chat workflow generates versioned artifacts for release verification. Publishing numbered releases and promoting `latest` are controlled separately through the release process in issue #7.
