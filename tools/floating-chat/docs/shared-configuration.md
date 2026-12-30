# Shared chat UI configuration (version 1)

Floating Chat accepts the shared, product-neutral properties in
[`shared-ui/configuration-schema.json`](../shared-ui/configuration-schema.json).
The registry describes each code, its type, its purpose, and accepted legacy
aliases. The launcher and the iframe use the same portable resolver. Other chat
UI products can consume this registry and implement matching semantics. The
[configuration reference](configuration-reference.md) lists every option,
its accepted type, legacy aliases, and effective defaults or fallbacks.

## Community installation

The standard one-script installation still works. Supply additional properties
in `window.FloatingChatWindow.config` before the script loads.

```html
<script>
  window.FloatingChatWindow = {
    config: {
      agent_card_url: 'https://agent.example/.well-known/agent-card.json',
      color_scheme: 'system',
      chat_header_background_color: {light: '#465EA4', dark: '#1f2937'},
      chat_header_background_gradient: {
        light: 'linear-gradient(90deg, #465EA4, #7E91C8)',
        dark: 'linear-gradient(90deg, #1f2937, #334155)',
      },
      chat_header_text_color: '#ffffff',
      greeting_text: {
        en: 'Hello! How can I help?',
        cs: 'Dobrý den! Jak vám mohu pomoci?',
      },
      chat_input_message_placeholder_text: {
        en: 'Ask a question…',
        cs: 'Položte dotaz…',
      },
    },
  };
</script>
<script defer src="https://floating-chat.govisit.ai/widget.js"></script>
```

The community package can use any compatible A2A agent, with no managed
configuration service required. The schema covers the foundational text,
identity and style properties. The existing appearance component graph remains
available to control which blocks the widget renders.

## Centrally managed brand profiles

A brand profile lets a GoVisit installation keep its website code concise while
reusing centrally managed visual settings and interface text. Choose the connected assistant with
its agent card URL and the product brand with a profile code:

```html
<script
  defer
  src="https://floating-chat.govisit.ai/widget.js"
  data-agent-card-url="https://ASSISTANT_ID.agents.inhotel.io/.well-known/agent-card.json"
  data-brand-profile="govisit_demo"
  data-launcher-mode="basic"
></script>
```

Set `brand_profile` in `window.FloatingChatWindow.config` to select the same
profile in JSON-based installations. The public profile is loaded from GoVisit
and supplies shared visual settings including theme colors, gradients,
typography, images, launcher styling and localized product text. Explicit website settings can override
individual values. See the [brand profile guide](https://govisit.ai/en/docs/products/key-concepts/brand-profile)
and [Floating Chat installation](https://govisit.ai/en/docs/products/floating-chat/installation).

## Assistant appearance profiles

The assistant's appearance profile is a separate existing configuration source.
For inHotel assistants, `appearance_profile` or `data-appearance-profile`
selects an assistant-specific profile; without a code, its default
`floating_chat` profile is read from inHotel's public v2 endpoint. Existing
component-based profiles and their localized texts continue to work. The shared
schema additionally accepts a `configuration` object on a returned assistant
appearance profile (alongside `elements`) using the public embed codes. This is
an additive client contract for richer assistant appearance profiles, pending
storage and API support in
[data-platform #532](https://github.com/inhotel-io/data-platform/issues/532).
The same property is accepted in an A2A card's Floating Chat appearance
extension or in the legacy `appearance` object supplied by a page.

The effective order is built-in settings, assistant appearance settings, the
shared visual settings and product text from the selected brand profile, explicit website
configuration, and overrides for the selected agent. Theme and language maps
merge keys so another theme or locale is preserved. The page's existing
`appearance` graph continues to take precedence over an agent-provided graph.
Canonical codes win over aliases in the same input.

## Language and texts

Use a locale-keyed object for new natural-language text. The resolver accepts
BCP 47 tags, including regional and script variants. It chooses the page's
configured `locale`, else `<html lang>`, a self-referencing `hreflang` link,
the browser language, and finally English. If a configured translation is
missing, it tries less-specific language tags, then English. Untranslated
built-in UI messages use the shipped catalog for the requested language and
fall back to English. The built-in catalog covers 58 languages (see
[Chat information and language](#chat-information-and-language)), and custom
language maps may supply any well-formed locale.
Legacy plain strings are supported as language-independent text. A localized override of a language-independent
brand text preserves the inherited value for other languages. The locale key
`und` can explicitly represent a language-independent fallback in a map.

### Brand profile and assistant text

Every brand setting used by chat products uses the `chat_` namespace,
including colors, gradients, typography, dimensions, images and localized
interface text. Compatible chat products can reuse these settings while
other product categories can define their own settings in the same profile.
For example, `chat_header_background_color` controls chat headers independently
of the headers in other interfaces. Floating Chat reads its own namespace
from the hosted brand profile.

The brand profile may centrally define the header and input copy using these
same shared configuration codes. For example:

```json
{
  "chat_header_title_text": "{organization_name}",
  "chat_header_subtitle_text": "{assistant_role}",
  "chat_input_message_placeholder_text": {
    "en": "Ask a question…",
    "cs": "Zeptejte se…"
  }
}
```

Both GoVisit profiles use the organization and assistant role templates, plus
localized input placeholder text for all supported languages. The templates
use identity metadata from the connected agent; a custom brand may instead
provide its own locale-keyed heading and subtitle. When a localized brand
title, subtitle or message placeholder has no value for the active locale
and no `und` fallback, the title and subtitle use the identity templates and
the placeholder uses the built-in translation, on initial load and after a
guest switches languages. Supported standard
assistant roles use the built-in translations. Custom roles can supply a
localized `role_text` map in the agent card's identity metadata.

The opening message `greeting_text` belongs to the assistant configuration
and is excluded from brand profiles. Agents can publish it in the existing
Floating Chat appearance extension's `params.configuration`. GoVisit/inHotel
agent cards can also provide it in the inHotel metadata extension's
`params.greeting_text`. For Basic and Flexible installations, when an
assistant has no configured greeting, Floating Chat reads the card's greeting
or uses its localized generic welcome. Explicit deployment and selected-agent
configuration can still override the greeting.


The controls, form, delivery states, timestamps and accessibility labels use
the resolved locale. The chat sends that locale as A2A request metadata to
communicate its preference; the connected agent decides its response language.
The existing managed appearance API receives the compatible locale format it
already supports. Right-to-left host languages set the chat document direction.

Shared UI label, heading, greeting and placeholder text supports ICU
MessageFormat with named arguments. The available identity variables are
`assistant_name`, `assistant_role`, and `organization_name`, derived from the
selected agent configuration and card metadata. `message_sent_text` also
supports `{timestamp}`. Legacy component-profile text, assistant identity and
description fields, ad copy and starter questions are literal localized text,
as are conversation messages.

## Theme and styling

`color_scheme` is `light` (the backward-compatible default), `dark`, `system`,
or `host`. System follows the device media query, and host follows an explicit
`data-theme="light"`/`data-theme="dark"` on the page or the page's computed
`color-scheme`, falling back to the device preference. The launcher observes
changes and updates the iframe without starting a new conversation.

Styling values accept either one scalar or a map with `light` and `dark`
values. A missing variant uses the provided other variant. Colors accept CSS
color values including valid host CSS custom properties. Host variables are
resolved before crossing into the iframe. Background gradients are a separate
property on supported UI elements and overlay the solid fallback color. Message
bubble foreground contrast is inferred for hex, RGB, HSL and named colors. For
advanced CSS color formats such as `oklch()` or `color(display-p3 ...)`, specify
`chat_assistant_message_text_color` and `chat_user_message_text_color` explicitly to ensure
sufficient contrast.
Dimensions use non-negative CSS lengths, typography uses typed font family
and weight values, and the window supports a radius and box shadow. Unsafe URL
functions, executable style content and invalid values are discarded. This
is a typed style interface, with no arbitrary CSS injection.

Text selection inside the chat follows the browser’s native selection styling and the host page’s general `::selection` colors when present. Use `chat_selection_background_color` and `chat_selection_text_color` for explicit theme-aware overrides in a brand profile, assistant appearance profile or embed configuration.

## Multiple agents

An installation can describe up to 50 agents, so the profile
and agent presentation are independent. Each entry has a stable `code`, its
`agent_card_url`, and optional language maps for `name_text`, `role_text`, and
`organization_name_text`, an `avatar_url`, an `appearance_profile` code, and
shared `configuration` overrides:

```json
{
  "default_agent": "reservations",
  "chat_header_background_color": "#1f2937",
  "agents": [
    {
      "code": "concierge",
      "agent_card_url": "https://concierge.example/agent-card.json",
      "role_text": {"en": "Concierge", "cs": "Concierge"}
    },
    {
      "code": "reservations",
      "agent_card_url": "https://reservations.example/agent-card.json",
      "name_text": {"en": "Alice"},
      "role_text": {"en": "Reservations", "cs": "Rezervace"},
      "avatar_url": "https://reservations.example/alice.webp",
      "appearance_profile": "reservations",
      "configuration": {
        "greeting_text": {
          "en": "Hello, I'm {assistant_name}. Can I help with a reservation?",
          "cs": "Dobrý den, pomohu vám s rezervací?"
        }
      }
    }
  ]
}
```

An explicit script `data-agent-card-url` takes precedence over the global
`agent_card_url`; either selects the corresponding configured agent by URL
when present. Otherwise the widget selects `default_agent`, or the first valid
agent when there is no matching code. Only that agent's card and messaging
endpoint are used. The selected identity can supply a message avatar and
localized ICU variables. Flexible launcher links can select a configured agent
by its code. For example:

```html
<a href="/contact" data-floating-chat-trigger data-floating-chat-agent="concierge">Ask the concierge</a>
<a href="/reservations" data-floating-chat-trigger data-floating-chat-agent="reservations">Ask reservations</a>
```

The selected agent opens in the shared chat panel. A link for the current agent
toggles the panel, including while its configuration is loading. Unknown agent
codes retain normal link navigation. Unmarked Flexible triggers continue to
toggle the currently selected agent. For a client-rendered installation, set
`window.FloatingChatWindow.script` to the script element before appending it.
`window.FloatingChatWindow.destroy()` disposes the installed launcher when its
host component is removed. The chat opens fullscreen on viewports at most
600 pixels wide, including phones with wider screens.
See [Launcher modes](../README.md#launcher-modes) for the standard and custom
HTML launchers. A configuration with the original single card URL
uses the same widget behavior as before.

## Maintenance

The shared portable resolver lives in `shared-ui/configuration.js`. The legacy
host bundle is checked in, so after changing the resolver, schema or catalog,
run `node scripts/sync-ui-config.cjs` to update its generated segment and
`node scripts/sync-configuration-reference.cjs` to refresh the reference. The
iframe imports the same source directly. `npm test` checks the generated segment
and the reference for synchronization. The shared registry is the contract for future products;
consumer-specific adapters may map to their existing component APIs.

## Privacy and optional browser storage

A deployment can supply a localized `privacy_notice_text`, a
`privacy_policy_url`, and an optional `privacy_policy_link_text`. These are
available in the widget. The notice is optional above the composer, and the policy link appears in the header information panel with any branding. The deployment must present the relevant privacy information at the time it collects personal data. Set `browser_storage_mode` to `memory` to keep
conversation state and launcher storage in memory only (no reads or writes
of the widget's existing browser history, context, or launcher identifiers).
The backward-compatible `persistent` mode keeps the existing browser storage
behavior. Set `analytics_tracking_enabled: false` to disable the widget's
optional error-monitoring initialization. Configure these choices before the
widget loads, including when the website uses a consent-management platform.
For a privacy-sensitive deployment, specify the storage and analytics choices in
the initial embed configuration and use the current launcher. Settings that
arrive after initialization cannot undo prior browser-storage access or analytics
initialization. Existing `disableAnalyticsTracking` and `disable_analytics_tracking`
booleans remain supported with inverted semantics.

These controls describe specific client behavior. An organization must
establish the lawful bases and notices for each processing purpose, including
agent and contact-form processing, under applicable law. A purpose-specific
consent collection, record, withdrawal and backend retention/deletion flow
needs coordination with the website's consent mechanism and the connected
services.

## Ads

A page or managed assistant appearance profile can supply `ads`, a list
of website or third-party promotions and recommendations to surface inside the open chat. Each entry has
a stable `code`, a required localized `text`, an HTTPS `target_url`, and
optional `tooltip_text`, `disclosure_text`, `background_image_url`, `icon_image_url` and
`badge_image_url`. The card fills the available width and is 100 CSS pixels high. A background image is centered in a 320 × 100 CSS pixel artwork area that narrows on smaller screens, with a softly blurred version of the image filling any extra width. Prepare background artwork at 640 × 200 pixels for crisp rendering on high-density displays. The image sits behind the optional icon, badge and live localized text. A deployment controls the ad wording and actual
activation URL. Supplying an empty list disables its ads. Up to five entries are accepted. Multiple ads
rotate every eight seconds with a crossfade. A vertical stack of compact
dot selectors in the ad bar highlights the active ad and allows
direct selection. A single ad has no selectors. Rotation pauses on hover
and keyboard focus, resumes when neither is present, and is disabled for
reduced-motion preferences.

The `chat_ads_background_color`, `chat_ad_background_color`,
`chat_ad_background_gradient`, `chat_ad_text_color`, `chat_ad_label_color` and
`chat_ad_border_color` settings accept light/dark variants, as do the background, icon and
badge image URLs. Each image can specify distinct light and dark URLs or a single URL for both themes. If only one theme URL is supplied, the other theme uses that image. A badge can contain call-to-action artwork; the entire card is the clickable link. Use `chat_ad_background_image_overlay_gradient` to override the automatic text contrast gradient; it supports light/dark variants. When a contact line is present, the ad surround shares `chat_contact_background_color` with the contact line, while the individual ad card keeps its own background. `chat_ads_background_color` applies when the ad area stands alone. The composer background can be set independently with
`chat_composer_background_color`. The older `third_party_offers` and
`partner_offer_text` names are accepted as aliases. The `offers` key is reserved for pricing and rates.

```json
{
  "ads": [
    {
      "code": "direct_booking_reward",
      "text": {
        "en": "Claim your direct booking reward",
        "cs": "Získejte odměnu za přímou rezervaci"
      },
      "tooltip_text": {
        "en": "See the partner's offer and redemption conditions"
      },
      "target_url": "https://partner.example/activate",
      "background_image_url": {
        "light": "https://hotel.example/assets/booking-banner-light.webp",
        "dark": "https://hotel.example/assets/booking-banner-dark.webp"
      },
      "icon_image_url": {
        "light": "https://hotel.example/assets/partner-icon-light.svg",
        "dark": "https://hotel.example/assets/partner-icon-dark.svg"
      },
      "badge_image_url": {
        "light": "https://hotel.example/assets/reward-badge-light.webp",
        "dark": "https://hotel.example/assets/reward-badge-dark.webp"
      }
    }
  ]
}
```

Ads are native, disclosed click-out links. Floating Chat does not contact
an activation URL or send conversation content on its own. Configured image
URLs are loaded by the browser when rendered, so use trusted static assets
and account for any third-party requests in the deployment's privacy choices.
A reward or activation is handled by the destination website after the visitor
follows the link. Configure a real ad only after its activation destination
and terms are available.

## Chat information and language

The information button in the header opens a compact panel with the active assistant’s name, avatar, role, organization, background image and biography from its agent card. Managed deployments can supply a localized `agents[].description_text` override. The panel includes profile branding, the privacy policy when configured, and an optional link to further information about the place.

- `about_place_label` is the visible link label, for example `"View on GoVisit"` or `"Visit our website"`.
- `about_place_url` is the destination page URL, which can be a single URL or a map keyed by language. A single configured URL remains the destination when a guest changes languages. Supply a localized map to choose a different link in each language.

An explicit URL is required to display the place link. The agent card supplies assistant details independently. Existing integrations can still use the aliases `govisit_place_link_text` and `govisit_place_url`. The `chat_information_background_color` and `chat_information_text_color` settings accept light/dark variants.

The language button opens a full-width pull-down panel with alphabetically ordered native language names and representative national flags. Set `supported_locales` to up to eight distinct two-letter BCP 47 primary language codes, for example `["en", "cs", "de", "fr", "es", "it", "pl", "ja"]`. Regional tags such as `en-US` remain valid for localized text maps and page-language detection, but the selector accepts only two-letter codes. If omitted, the widget automatically offers the detected page language, English, languages declared by the website through `hreflang`, and the official and common languages of the place’s country in their configured priority order. The automatic list includes only languages in the built-in translation catalog and is limited to eight. For an inHotel assistant, the place comes from the agent card’s country code or stable GERS place identifier. On a GoVisit destination page, the country code in the embedding page URL is also used when the card has neither identifier. If the country cannot be determined, the detected page language, English and website language alternatives remain available. A single available language hides the control. The built-in catalog covers 58 languages (Afar, Amharic, Arabic, Basque, Bulgarian, Catalan, Chinese, Croatian, Czech, Danish, Dhivehi, Dutch, English, Estonian, Finnish, French, Galician, German, Greek, Hindi, Hungarian, Icelandic, Inuktitut, Irish, Italian, Japanese, Korean, Latvian, Lithuanian, Luxembourgish, Maltese, Māori, Northern Sámi, Norwegian Bokmål, Norwegian Nynorsk, Occitan, Oromo, Polish, Portuguese, Quechua, Romanian, Romansh, Russian, Scottish Gaelic, Sinhala, Slovak, Slovenian, Somali, Spanish, Swedish, Tamil, Thai, Tigrinya, Turkish, Ukrainian, Vietnamese, Welsh and Western Frisian). Additional two-letter languages may be enabled using localized configuration; missing text falls back to the English catalog. Selecting a language updates the interface, including standard UI headings, form labels, placeholders, tooltips, feedback controls, launcher labels and notices, as well as configured localized place links and the locale sent with subsequent agent messages, without clearing the conversation. When a configured label map lacks the selected language, the widget uses its localized UI default if one exists. Customer-written text such as greetings, ad copy and assistant descriptions should supply translations for all enabled languages. To localize the starter questions, provide `suggestion_texts` as an array of localized strings or language maps; it overrides the examples in the active agent card. Starter questions lacking a translation in a manually selected language are omitted. Actual conversation messages retain their original text.

`chat_language_selector_background_color`, `chat_language_selector_text_color` and `chat_language_selector_hover_background_color` accept light/dark variants. By default the panel inherits the information panel or chat colors, and hovering a row applies a subtle theme-matched tint. The selected language has no permanent background highlight.

On screens up to 480 CSS pixels wide, and compact touch-screen landscape layouts,
the open widget fills the viewport and the header close button returns to the
floating launcher.
