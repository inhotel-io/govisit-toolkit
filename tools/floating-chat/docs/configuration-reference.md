# Floating Chat configuration reference

This reference lists every property in the [shared UI configuration schema](../shared-ui/configuration-schema.json). See the [installation and usage guide](shared-configuration.md) for complete embed examples, hosted profiles, configuration precedence, localization, and theme selection. The same shared codes work in a community embed and a supported managed profile.

All top-level options are optional individually. An installation needs a usable A2A agent card, supplied directly or through `agents`. If an option is omitted, the existing profile and legacy widget settings continue to apply. The fallback column describes what the default widget uses when those sources do not provide a value. Defaults are resolved after overrides so omitted values never replace an existing profile setting.

Text options accept a language map such as `{ "en": "Hello", "cs": "Ahoj" }` or a string. The [translation catalog](../shared-ui/translations.json) contains the built-in UI translations. English examples in the table are localized when a corresponding translation is available. Colors, gradients, dimensions, typography and shadows accept a scalar or a `{ "light": ..., "dark": ... }` theme map. An invalid value is ignored. Ad background, icon and badge image URLs also accept a theme map. URLs require HTTPS (HTTP is permitted on localhost).

Aliases are accepted for compatibility. A canonical code takes precedence when supplied alongside a valid alias. The original scalar Floating Chat settings retain their legacy literal-text and precedence behavior. Inverted analytics aliases maintain their original meaning.

## Chat

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `locale` | `locale` | Explicit UI language, using a BCP 47 language tag. | Detect the page language (HTML lang, matching hreflang, then browser). Fall back to English. | — |
| `color_scheme` | `light`, `dark`, `system`, `host` | Select the source of the light or dark theme. | `"light"`. Light, preserving the existing widget theme. | — |
| `appearance_profile` | `code` | Code of a hosted appearance profile. | The selected agent’s profile code, then the assistant’s default profile when available. | — |
| `chat_accent_color` | `color` | Shared accent | Existing profile or legacy primary color. Fallback light #465EA4, dark #34457A. | `primaryColor`, `primary_color` |
| `chat_body_background_color` | `color` | Chat content background | Light #FFFFFF. Dark #111627. | — |
| `chat_body_text_color` | `color` | Chat foreground | Light #141414. Dark #F0F0F0. | — |
| `chat_selection_background_color` | `color` | Background color of highlighted text. | Host page selection background when configured, otherwise the browser default. | — |
| `chat_selection_text_color` | `color` | Foreground color of highlighted text. | Host page selection foreground when configured, otherwise the browser default. | — |
| `chat_body_background_gradient` | `gradient` | Gradient overlay on the solid body background for the conversation and contact form. | None. Use the solid background color. | — |
| `chat_body_watermark_image_url` | `themed_url` | Optional decorative watermark centered behind conversation messages and the contact form, with light and dark image variants. | No watermark. | — |
| `chat_body_watermark_opacity` | `opacity` | Watermark opacity from 0 to 1. Supports light and dark values. | 0.08. | — |
| `chat_body_watermark_width` | `dimension` | Maximum watermark width within the body area, preserving the original image aspect ratio. | 52% of the body width. | — |
| `chat_body_watermark_height` | `dimension` | Maximum watermark height within the body area, preserving the original image aspect ratio. | 72% of the body height. | — |
| `chat_body_watermark_position` | `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right` | Position of the watermark within the body area. | center. | — |
| `chat_window_border_radius` | `dimension` | Window corner radius | 16px for the floating window. | — |
| `chat_font_family` | `font_family` | Base UI font family. | Existing system sans-serif stack. | — |
| `chat_window_box_shadow` | `shadow` | Outer window shadow. | rgba(0, 0, 0, 0.16) 0px 5px 40px. | — |
| `browser_storage_mode` | `persistent`, `memory` | Choose legacy browser storage or in-memory-only chat state. | `"persistent"`. Persistent, preserving the existing browser storage behavior. | — |
| `analytics_tracking_enabled` | `boolean` | Enable optional Floating Chat error monitoring/analytics initialization when available. | `true`. Enabled when the widget has an analytics/error-monitoring DSN. Explicit false disables initialization. | `disable_analytics_tracking` (inverted), `disableAnalyticsTracking` (inverted) |

## Agent

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `agent_card_url` | `url` | The single-agent card URL. | The script’s data-agent-card-url or the selected entry in agents. A usable card is required. | — |
| `agent_card_required_text` | `texts` | Setup message when no usable agent card is available. | Localized catalog (English: Provide a valid agent card URL.). | — |
| `chat_agent_card_required_background_color` | `color` | Background of the setup guidance shown when no usable agent card is available. | The configured chat body background color, or the theme's muted surface. | — |
| `agent_card_discovery_text` | `texts` | Instructions for finding the agent card URL. The {govisit_place_link} variable inserts the GoVisit Places link. | Localized catalog. | — |
| `agent_card_place_link_text` | `texts` | The clickable GoVisit Place label in the agent card setup instructions. | Localized catalog (English: GoVisit Place’s). | — |
| `agents` | `agents` | Up to 50 available agent definitions, keyed by their stable code. | Single-agent installation. No list is required. | — |
| `default_agent` | `code` | Agent code selected when no explicit card URL is provided. | First valid agent in agents when an explicit card URL is absent. | — |

## Branding

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `brand_profile` | `code` | Code of a publicly hosted brand profile, loaded from GoVisit. Accepts an ordinary profile code or a place GERS UUID followed by _default. Visual settings and product interface texts (including the header title, subtitle and input placeholder) are applied; explicit website settings take precedence. | Existing assistant appearance and website settings when no public brand profile is selected or available. | `branding_profile` |
| `branding_text` | `texts` | Provider attribution prefix | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Powered by). | — |
| `chat_branding_text_color` | `color` | Attribution text color | Light rgba(0, 0, 0, 0.45). Dark #BFC8E4. | `branding_color` |

## Header

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `chat_header_title_text` | `texts` | Localized chat title, configurable in a brand profile. Supports {organization_name}. | Basic and Flexible default to the agent card’s organization name when published. Existing explicit profile or embed text takes precedence. Legacy installations retain their original title fallback. | `title` |
| `chat_header_subtitle_text` | `texts` | Localized chat subtitle, configurable in a brand profile. Supports {assistant_role}. | Basic and Flexible default to the agent card’s role, with translations for supported standard roles. Existing explicit profile or embed text takes precedence. Legacy installations retain their original subtitle fallback. | `subtitle` |
| `agent_available_text` | `texts` | Available status | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: We're online right now!). | `agentAvailableText` |
| `agent_unavailable_text` | `texts` | Unavailable status | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: We're away at the moment.). | `agentUnavailableText` |
| `close_chat_text` | `texts` | Accessible close control name and header button tooltip. | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Close chat widget). | — |
| `chat_header_logo_image_url` | `themed_url` | Optional company logo in the header, sized to align with the assistant message avatar. Supports light and dark image variants. | No logo. | — |
| `chat_header_text_color` | `color` | Header foreground | Existing theme foreground (white header text in the default theme. Subtitle uses translucent white). | `header_color`, `title_color` |
| `chat_header_background_color` | `color` | Header background | The accent color. | `title_background_color` |
| `chat_header_icon_hover_background_color` | `color` | Header icon hover fill | rgba(255, 255, 255, 0.15). | `header_icon_hover_color` |
| `chat_header_background_gradient` | `gradient` | Gradient overlay on the solid background color. | None. Use the solid background color. | — |
| `chat_header_title_font_size` | `dimension` | Title text size | Existing heading size (theme/CSS and responsive layout). | `title_font_size` |
| `chat_header_padding` | `dimension` | Header inner spacing | 16px top. 12px/16px bottom depending on availability. 20px horizontal. | — |
| `chat_header_title_font_weight` | `font_weight` | Header title weight | Existing heading weight (600). | `title_font_weight` |

## Greeting

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `greeting_text` | `texts` | Localized opening message from the assistant. Configurable in the agent card or assistant configuration. | Existing configured or profile greeting, if present. Basic and Flexible use the agent card’s localized greeting if provided, otherwise a localized welcome when the agent card is available. Legacy installations retain their original fallback. | `greeting` |

## Composer

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `chat_input_message_placeholder_text` | `texts` | Localized message input placeholder, configurable in a brand profile. | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Start typing...). | `input_message_placeholder`, `newMessagePlaceholder`, `new_message_placeholder` |
| `email_input_placeholder_text` | `texts` | Guest email placeholder | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Enter your email). | `emailInputPlaceholder` |
| `send_message_button_text` | `texts` | Accessible send button name | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Send message). | — |
| `chat_input_background_color` | `color` | Message input and contact form field background. The contact form may override it separately. | Existing transparent message input over the composer background. | `input_color` |
| `chat_input_text_color` | `color` | Message input and contact form field text color. | Light black. Dark theme text color. | — |
| `chat_input_message_placeholder_color` | `color` | Message input and contact form placeholder color. | Browser/theme placeholder color. | — |
| `chat_send_button_background_color` | `color` | Send button fill in the conversation and contact form. | Accent color. | — |
| `chat_send_button_disabled_background_color` | `color` | Fill of the disabled conversation send button. | The theme's muted button color. | — |
| `chat_send_button_hover_background_color` | `color` | Send button hover fill in the conversation and contact form. | Lightened accent color from the theme. | `send_hover_background_color` |
| `chat_send_button_icon_color` | `color` | Send button icon foreground | White (#FFFFFF). | — |
| `chat_input_border_color` | `color` | Input border color | No input border unless a border width is configured. Then currentColor. | — |
| `chat_send_button_background_gradient` | `gradient` | Gradient overlay on the solid background color. | None. Use the solid background color. | — |
| `chat_input_font_size` | `dimension` | Message input and contact form field text size. | Existing theme textarea size. | — |
| `chat_input_message_padding` | `dimension` | Inner spacing of the conversation message input. | 8px. | — |
| `chat_input_border_radius` | `dimension` | Message input and contact form field corner radius. | Existing textarea radius (theme/browser default). | — |
| `chat_input_border_width` | `dimension` | Message input and contact form field border width. | No border. Specifying only chat_input_border_color enables a 1px border. | — |
| `chat_composer_background_color` | `color` | Background of the message composer area. | Chat content background. | — |

## Launcher

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `new_messages_notification_text` | `texts` | Unread message notification | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: View new messages). | `newMessagesNotificationText` |
| `open_chat_text` | `texts` | Accessible open control name | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Open chat widget). | — |
| `chat_launcher_background_color` | `color` | Automatic launcher fill | Accent color. | — |
| `chat_launcher_icon_color` | `color` | Automatic launcher foreground | White (#FFFFFF). | — |
| `launcher_mode` | `basic`, `flexible` | Basic creates a standard bottom-right launcher. Flexible connects HTML links marked by data-floating-chat-trigger or a GoVisit place URL with launch=floating-chat to the chat window. | Omit to preserve the existing automatic launcher and its legacy customization. | — |
| `chat_launcher_size` | `dimension` | Launcher width and height in pixels (32 to 88 px). | 60px when explicitly using Basic; Flexible keeps the HTML launcher's size unless set. | — |
| `chat_launcher_closed_icon` | `chat`, `bubbles`, `message`, `sparkle`, `concierge`, `headset`, `avatar`, `custom` | Flexible launcher icon preset supplied by the HTML link markup, or the assistant's avatar. | Keep the image in the HTML launcher. | — |
| `chat_launcher_closed_image_url` | `url` | Custom Flexible launcher image URL. | Use the image in the HTML launcher. | — |
| `chat_launcher_open_icon` | `close`, `same`, `mask` | Visual treatment of the Flexible launcher image when chat is open. | Keep the closed image. | — |
| `chat_launcher_border_radius` | `dimension` | Flexible launcher image corner radius. | Keep the radius from the HTML launcher. | — |
| `chat_launcher_label_source` | `none`, `name`, `role`, `custom` | Flexible launcher label source. Name uses the published display name; role uses the published role without a trailing Assistant. | Keep the label in the HTML launcher. | — |
| `chat_launcher_label_text` | `texts` | Localized custom label for a Flexible launcher. | Keep the label in the HTML launcher. | — |
| `chat_launcher_background_gradient` | `gradient` | Gradient overlay on the solid launcher background in Basic and Flexible mode. | None. Use the solid background color. | — |

## Messages

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `message_sending_text` | `texts` | Message delivery pending label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Sending…). | — |
| `message_failed_text` | `texts` | Message delivery failure label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Not delivered). | — |
| `message_retry_text` | `texts` | Message retry button label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Retry). | — |
| `message_feedback_positive_text` | `texts` | Accessible positive feedback control label. | Localized catalog (English: Thumbs up). | — |
| `message_feedback_negative_text` | `texts` | Accessible negative feedback control label. | Localized catalog (English: Thumbs down). | — |
| `message_sent_text` | `texts` | Sent timestamp text, with {timestamp} | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Sent {timestamp}). | — |
| `chat_assistant_message_background_color` | `color` | Assistant bubble background | Existing profile bubble color. Default light #F5F5F5, dark #232F52. | `assistant_message_bg_color` |
| `chat_assistant_message_text_color` | `color` | Assistant bubble foreground | Contrast-based foreground for the assistant bubble. | `assistant_message_color` |
| `chat_user_message_background_color` | `color` | Guest bubble background | Existing profile bubble color, otherwise accent color. | `user_message_bg_color` |
| `chat_user_message_text_color` | `color` | Guest bubble foreground | Contrast-based foreground for the guest bubble. | `user_message_color` |
| `chat_assistant_message_background_gradient` | `gradient` | Gradient overlay on the solid background color. | None. Use the solid background color. | — |
| `chat_user_message_background_gradient` | `gradient` | Gradient overlay on the solid background color. | None. Use the solid background color. | — |
| `chat_message_font_size` | `dimension` | Message text size | 16px. | — |
| `chat_message_border_radius` | `dimension` | Message bubble corner radius | 16px (assistant bubble tail keeps its original shape). | — |
| `chat_message_padding` | `dimension` | Message inner spacing | 8px vertical and 14px horizontal. | — |

## Contact

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `contact_phone` | `phone` | Public fallback telephone number in E.164 format, configured by the website deploying the chat. | Used only when the selected assistant and its existing contact settings supply no phone. Omit to hide the phone when no other source provides it. | — |
| `contact_email` | `email` | Public fallback email address, configured by the website deploying the chat. Does not change the contact form recipient. | Used only when the selected assistant and its existing contact settings supply no email. Omit to hide the email when no other source provides it. | — |
| `contact_copy_hint_text` | `texts` | Copy contact info hint | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Click to copy). | — |
| `contact_copied_text` | `texts` | Copy succeeded notice | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Copied!). | — |
| `contact_copy_failed_text` | `texts` | Copy failed notice | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Failed to copy). | — |
| `chat_contact_background_color` | `color` | Shared background for the contact line and the adjacent ads area. | Light #EFEFEF. Dark muted theme color. | — |

## ContactForm

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `contact_form_title_text` | `texts` | Contact form heading | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Contact Us). | — |
| `contact_form_first_name_label_text` | `texts` | First name field label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: First Name). | — |
| `contact_form_last_name_label_text` | `texts` | Last name field label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Last Name). | — |
| `contact_form_email_label_text` | `texts` | Email field label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Email). | — |
| `contact_form_message_label_text` | `texts` | Message field label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Message). | — |
| `contact_form_send_label_text` | `texts` | Submit control label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Send). | — |
| `contact_form_sending_label_text` | `texts` | Submitting control label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Sending). | — |
| `contact_form_discard_label_text` | `texts` | Discard control label | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Discard). | — |
| `contact_form_confirmation_text` | `texts` | Successful submission notice | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Thank you for your message.). | — |
| `contact_form_confirmation_email_failed_text` | `texts` | Localized notice when a contact message is sent but its confirmation email fails. | Localized catalog. | — |
| `contact_form_error_text` | `texts` | Submission failure notice | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Your message could not be sent. Please try again.). | — |
| `contact_form_timeout_text` | `texts` | Submission timeout notice | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: No confirmation was received. Please try again.). | — |
| `contact_form_required_fields_text` | `texts` | Required fields validation notice | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Please complete the required fields.). | — |
| `chat_contact_form_input_background_color` | `color` | Optional dedicated background for contact form fields, including translucent colors. Supports light and dark values. | Shared chat_input_background_color when set, otherwise the existing contact form colors. | — |
| `chat_contact_form_discard_button_background_color` | `color` | Background color of the contact form discard/back button. Supports light and dark variants. | Existing theme muted button color. | — |

## PrivacyNotice

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `privacy_notice_text` | `texts` | Optional localized notice about processing data in this conversation, displayed above the composer. | No notice unless configured. | — |
| `privacy_policy_url` | `url` | HTTPS privacy policy link displayed in the information panel. | No policy link unless configured. | — |
| `privacy_policy_link_text` | `texts` | Label of the privacy policy link. | Existing legacy or profile value if supplied. Otherwise the localized catalog (English: Privacy policy). | — |

## Suggestions

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `suggestion_texts` | `text_list` | Optional list of localized starter questions, each supplied as a string or language map. Up to six entries are accepted before the profile limit is applied. | Basic and Flexible hide starter questions by default. Legacy card installations use example questions from the active agent card. An empty list hides suggested questions. | — |

## Ads

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `ad_label_text` | `texts` | Default localized label for promotional or recommended content. | Localized catalog (English: Ad). | `partner_offer_text` |
| `ads` | `ads` | Optional list of up to five ads or recommendations in a responsive, 100 CSS pixel high card with centered 320 × 100 pixel artwork. | Empty list. No ads are displayed. | `third_party_offers` |
| `chat_ads_background_color` | `color` | Background of the ads area, independently of the message composer and contact area. | Contact background when a contact line is displayed. Otherwise light #F1F4F5 or dark #111627. | — |
| `chat_ad_background_color` | `color` | Individual ad card background. | Light #FFFFFF. Dark #232F52. | — |
| `chat_ad_background_gradient` | `gradient` | Optional individual ad card background gradient. | No gradient. | — |
| `chat_ad_background_image_overlay_gradient` | `gradient` | Optional theme-specific gradient above the background image and below the ad text and badge. | A translucent gradient derived from the ad card background for text contrast. | — |
| `chat_ad_text_color` | `color` | Ad text foreground. | Chat text color. | — |
| `chat_ad_label_color` | `color` | Ad label foreground. | Light #596576. Dark #BFC8E4. | — |
| `chat_ad_border_color` | `color` | Ad card border. | Light #DBE3E9. Dark #34457A. | — |
| `ad_position_text` | `texts` | Accessible selector label with {current} and {total}. | Localized catalog. | — |

## Information

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `information_title_text` | `texts` | Accessible heading of the chat information panel. | Localized catalog. | — |
| `open_information_text` | `texts` | Accessible label for opening chat information and header button tooltip. | Localized catalog. | — |
| `close_information_text` | `texts` | Accessible label for closing chat information and header button tooltip. | Localized catalog. | — |
| `chat_information_background_color` | `color` | Information panel background. | Chat background color. | — |
| `chat_information_text_color` | `color` | Information panel foreground. | Chat text color. | — |
| `about_place_url` | `localized_url` | Optional link to a page with more information about the place, supplied as a URL or a BCP 47 language map. | The information panel omits the place link when no URL is configured. | `govisit_place_url` |
| `about_place_label` | `texts` | Visible label for the place information link. Accepts a string or localized text map. | Localized catalog (English: View place). Legacy GoVisit link settings retain their previous localized label. | `govisit_place_link_text` |

## Language

| Code | Type | Purpose | Default or fallback | Legacy aliases |
| --- | --- | --- | --- | --- |
| `supported_locales` | `locales` | Up to eight distinct two-letter BCP 47 primary language codes offered in the language selector. | The detected page language, English, website hreflang languages, and the place country's official and common languages, filtered to the built-in translation catalog and capped at eight. A single available language hides the selector. | — |
| `chat_language_selector_background_color` | `color` | Language pull-down panel background. | Information panel background, then chat body background. | — |
| `chat_language_selector_text_color` | `color` | Language pull-down panel foreground. | Information panel text color, then chat body text color. | — |
| `chat_language_selector_hover_background_color` | `color` | Background of a language option on pointer hover. | A subtle translucent tint derived from the panel text color and theme. | — |
| `language_selector_text` | `texts` | Accessible label for the language selector and header button tooltip. | Localized catalog. | — |

## Agent entries

Each object in `agents` uses the following fields.

| Code | Type | Required | Purpose | Default or fallback |
| --- | --- | --- | --- | --- |
| `code` | `code` | Yes | Stable agent identifier within the embed. | Required (no default). |
| `agent_card_url` | `url` | Yes | Address of this agent’s A2A card. | Required (no default). |
| `name_text` | `texts` | No | Optional localized display name. | Name from the agent card or existing settings. |
| `role_text` | `texts` | No | Optional localized role. | Role from the agent card if available. |
| `organization_name_text` | `texts` | No | Optional localized organization name. | Organization from the agent card if available. |
| `avatar_url` | `url` | No | Optional override of the card’s avatar. | Agent-card avatar. Default widget avatar if unavailable. |
| `appearance_profile` | `code` | No | Optional assistant-specific hosted appearance profile. | The embed’s or assistant’s default profile. |
| `configuration` | `configuration` | No | Per-agent overrides of the shared settings. | No per-agent overrides. |
| `description_text` | `texts` | No | Optional localized assistant description in the information panel. | Description from the agent card. |

## Ad entries

Each object in `ads` uses the following fields.

| Code | Type | Required | Purpose | Default or fallback |
| --- | --- | --- | --- | --- |
| `code` | `code` | Yes | Stable ad identifier. | Required (no default). |
| `text` | `texts` | Yes | Localized ad text shown in the chat. | Required (no default). |
| `tooltip_text` | `texts` | No | Localized ad tooltip. | The localized ad text. |
| `disclosure_text` | `texts` | No | Optional localized label for this ad, including a promotion disclosure when appropriate. | Localized ad_label_text. |
| `icon_image_url` | `themed_url` | No | Optional icon image URL. Accepts a URL or a light/dark URL map. | No icon. |
| `background_image_url` | `themed_url` | No | Optional background photo or artwork. Accepts a URL or a light/dark URL map. Artwork is centered in a 320 × 100 CSS pixel area that narrows on small screens. A softly blurred version of the image fills any extra width. Recommended artwork is 640 × 200 pixels. | No background image. The configured card color or gradient remains visible. |
| `badge_image_url` | `themed_url` | No | Optional badge image URL. Accepts a URL or a light/dark URL map. | No badge. |
| `target_url` | `url` | Yes | Destination URL for a guest-initiated click. | Required (no default). |

## Existing Floating Chat installation options

The existing community and managed embed options below continue to work. Omitting `launcher_mode` preserves the existing automatic launcher behavior.

| Option | Type | Default or fallback | Purpose |
| --- | --- | --- | --- |
| `position` | `left`, `right` | `right`. An existing profile or server setting can take precedence | Screen side for the launcher and window |
| `iconVariant` | `outlined`, `filled` | Outlined, or existing profile/server selection | Built-in launcher icon |
| `customIconUrl` | URL string | No custom image | Legacy custom launcher image |
| `hideToggleButton` | Boolean | `false`, subject to profile visibility | Hide the automatic launcher |
| `defaultIsOpen`, `isOpenByDefault` | Boolean | `false` | Open automatically |
| `persistOpenState` | Boolean | `false` | Remember launcher open state within its storage mode |
| `popUpInitialMessage` | Boolean or delay in milliseconds | `false`, subject to profile settings | Display the greeting preview |
| `hideOutsideWorkingHours` | Boolean | `false` | Honor a managed assistant’s working-hours status |
| `requireEmailUpfront` | Boolean | `false` or existing server setting | Require an email before sending |
| `showAgentAvailability` | Boolean | `false` or existing server setting | Display availability status |
| `customer` | Object | Empty object | Explicit customer metadata supplied by the website |
| `appearance` | Object | Existing hosted/default appearance | Legacy component graph. See the [assistant appearance guide](../README.md#assistant-appearance-profiles) |
| `debug` | Boolean | `false` | Enable debug logging |
| `onChatLoaded`, `onChatOpened`, `onChatClosed`, `onMessageSent`, `onMessageReceived` | JavaScript functions | No callback | Lifecycle and conversation events |
| `onContactFormSubmit` | JavaScript function | No custom handler | Receive contact submissions for an external agent |

Use `data-agent-card-url`, the optional `data-brand-profile`, and `data-launcher-mode="basic"` or `data-launcher-mode="flexible"` on the launcher script for a concise embed. The corresponding configuration keys are `agent_card_url`, `brand_profile`, and `launcher_mode`. Existing `data-appearance-profile` and `appearance_profile` remain available to select an assistant appearance profile. See [Brand profiles](../README.md#brand-profiles) and [Launcher modes](../README.md#launcher-modes).
