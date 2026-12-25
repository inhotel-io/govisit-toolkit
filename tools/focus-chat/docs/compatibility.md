# Focus Chat compatibility reference

## Historical baselines

The regression fixtures in `tests/fixtures/` are copies of the published source from inHotel Backend commit `b74ca39aa3c4e9f918a726e780d6a57e7c94ade6`, path `src/app/static/cdn/focus-chat/`. The code is archived strictly for local controlled compatibility tests; the browser build takes no source from these snapshots.

| Source | SHA-256 |
| --- | --- |
| v0.1.0/focus-chat.js | 5bd1bd192985d102f2c44f50881d5404a1dd08a6784e8a9ab21b6fd47c0cf1ca |
| v0.2.0/focus-chat.js | b7e2aa067dac7742260045289ca52936a966346fa353c486aba103a2912192bf |
| latest/focus-chat.js | be01c133f675f2eaba66a21f42c8eb1893e3c3c50ca86a580ad70452a695419e |

The v0.1 source registers `inhotel-agent` and upgrades older card-bearing `agent` elements. Its trigger is the element or an adjacent legacy control and its hidden button is in light DOM. v0.2/latest registers `focus-chat`, supports selector-based delegation and an open Shadow DOM, and persists context IDs. Latest and v0.2 differ in callback statement order; both have separate browser tests.

The historic head-only injection fixture originates from inHotel Content commit `fdaf5549dd155b3e17b7f7077a4cbf6c5ce64b63`, `docs/help-center/focus-chat-fallback-embed-for-restricted-hosting-platforms.en.mdx`. The test changes only the placeholder agent card address to a local fixture.

## Shared appearance defaults

Focus Chat v0.3.x accepts the current shared settings listed below. The [legacy v0.2 migration reference](https://www.inhotel.io/en/docs/products/focus-chat/api/legacy-v0-2) is the public mapping of previous names and alternate spellings, including historical text and background color semantics.

| Shared setting | Focus Chat default |
| --- | --- |
| `chat_font_family` | System fonts |
| `chat_header_title_text` | Ask a question; agent card name prefixed with Ask when supplied |
| `chat_header_title_font_weight` | 500 |
| `chat_header_title_font_size` | 16px |
| `chat_header_text_color` | white |
| `chat_header_background_color` | #465EA4 |
| `chat_header_icon_hover_background_color` | #34457A |
| `chat_body_background_color` | #F0F0F0 |
| `chat_message_font_size` | 15px |
| `chat_assistant_message_text_color` | #0F0F0F |
| `chat_assistant_message_background_color` | #FBFBFB |
| `chat_user_message_text_color` | white |
| `chat_user_message_background_color` | #465EA4 |
| `chat_input_text_color` | #0F0F0F |
| `chat_input_background_color` | white |
| `chat_input_font_size` | 15px |
| `chat_input_message_placeholder_text` | Ask me anything... |
| `chat_input_message_placeholder_color` | #A6A6A6 |
| `chat_send_button_background_color` | #465EA4 |
| `chat_send_button_hover_background_color` | #34457A |
| `chat_send_button_icon_color` | white |
| `chat_branding_text_color` | #424242 |
| `greeting_text` | empty |

Equivalent snake_case, camelCase and kebab-case spellings are supported for deployed integrations. At the same setting level, snake_case takes precedence over camelCase and kebab-case. If both the legacy Focus key and an alternate shared alias are supplied at the same level, the legacy key takes precedence. Supply only the current shared name in new integrations.

CSS custom properties `--max-popup-w` (420px default) and `--agent-panel-w` (240px default) control popup and panel widths.

## Context and requests

`source_context` accepts a tag or CSS selector. Starting at the clicked anchor, the widget finds the closest ancestor that matches or contains a match, then extracts the matching element's parent container. Examples include `h2`, `<h2>`, `.sourceContext_` and `body`. On send, the JSON-RPC message includes an untrusted DOM data part with the page URL, container selector, matching rule metadata, and up to 10,000 characters of page text, followed by the user text part. Script, style, form input, hidden and chat content are excluded.

The widget uses `source_trigger` when configured. Otherwise it derives a label from the trigger selector and clicked element. `source_channel` overrides detection of `web.page` or `web.embed`. The established JSON-RPC inHotel message uses `message/stream`, history and `flowProfile: focus-chat`. When the card declares `capabilities.streaming` that takes precedence over the configured `stream` flag (default true, legacy alias `streaming`); a non-streaming request accepts JSON. v0.3.0 selects the final answer for display and retains context IDs for subsequent messages.

## Storage and runtime hooks

The legacy history key is `inhotel_history_<agentId>_<keyPart>` and context ID key is `inhotel_contextId_<agentId>_<keyPart>`. For an identified section, the key part uses its lower-case ID or `data-section`. A single direct embed with one trigger continues to use its legacy key. v0.3.0 also partitions unlabelled contextual containers when the same card has multiple triggers, and accepts `context_key` to give those contexts a stable application-defined identity. Generic page-level chat uses `default`. Cards without an inHotel profile identifier receive a stable per-card identifier instead of sharing the historical generic fallback ID. The per-session history stores the last 20 messages and retains `inhotel_global_history` in local storage. Clearing removes the selected history and context ID and removes the agent's assistant entries from global history. Reopening restores stored messages and IDs.

A connected `focus-chat` has an open shadow root and a hidden `button.tip-btn`. Each popup is rendered in a direct body-child shadow host with `data-ih-overlay="1"`. The popup keeps `.ih-popup`, `.ih-header`, `.ih-title`, `.ih-close`, `.ih-clear-history`, `.ih-msg`, `.ih-body`, `.ih-input`, `.ih-send`, `.ih-branding` and the `textarea` hooks. The popup exposes `_hostEl`, `_anchorRect`, `_isDragging`, `_recentlyDragged`, `_shadowContainer`, `_shadowRoot` and `_abort`. Dragging sets an absolute anchor rectangle and preserves positioning on viewport changes. Existing outside-click and explicit close behavior are supported.

## v0.3.0 compatibility behavior

The new loader handles modified clicks without launching a popup, resolves scoped CSS variables at Flexible triggers, accepts the shared settings listed above, and provides error feedback inside the popup. The send control uses the shared native Send button with the shared paper-plane icon. The compact agent profile panel uses the shared parsed card model and safe link handling. An absent card image is represented by the local profile icon. The shared Markdown renderer accepts standard Markdown and tables while retaining native emoji and the Focus message-bubble layout. Raw HTML is rendered safely. Request and DOM listeners are cancelled when the host or active popup is removed.

A browser cannot replace a custom element definition that has already been registered by an older loader. Load v0.3.0 first to use its new features on pages that retain old script tags during migration; existing tag definitions continue to work when the older loader registers first.

In v0.3.0 the sidecar keeps its identity strip with or without organization metadata. It snaps to the main popup at the measured header bottom with 5% horizontal overlap, follows pointer movement and external placement changes, chooses a fitting side when possible, and occupies the message area without obscuring the header or composer in narrow viewports.
