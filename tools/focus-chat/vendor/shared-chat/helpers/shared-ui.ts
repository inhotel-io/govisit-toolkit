import IntlMessageFormat from 'intl-messageformat';
import {uiConfig} from '../shared-ui/configuration';
import translations from '../shared-ui/translations.json';
import type {Appearance} from './appearance';
import {GOVISIT_DARK_PALETTE} from './theme';

export type UIValues = Record<string, string>;
export type Ad = {
  code: string;
  text: string;
  target_url: string;
  tooltip_text?: string;
  disclosure_text?: string;
  icon_image_url?: string;
  background_image_url?: string;
  badge_image_url?: string;
};
export type UISettings = {
  values: UIValues;
  locale: string;
  mode: 'light' | 'dark';
  variables?: Record<string, string>;
  ads?: Ad[];
  supportedLocales?: string[];
  suggestionTexts?: string[];
  languageSelected?: boolean;
};

const catalog = translations as Record<string, UIValues>;
const template = (key: string, locale: string): string => {
  for (const tag of uiConfig.languageCandidates(locale)) {
    if (catalog[tag] && catalog[tag][key]) return catalog[tag][key];
  }
  return catalog.en[key];
};

export function uiText(
  ui: UISettings | undefined,
  key: string,
  fallback: string,
  variables: Record<string, string> = {}
): string {
  const string =
    ui?.values[key] || (ui?.locale && template(key, ui.locale)) || fallback;
  if (!string || !string.includes('{')) return string;
  try {
    return String(
      new IntlMessageFormat(string, ui?.locale || 'en').format({
        ...ui?.variables,
        ...variables,
      })
    );
  } catch (_) {
    return fallback;
  }
}

// Text supplied by a legacy deployment is already resolved. Preserve it
// verbatim (including empty values and braces); only new overrides use ICU.
export function legacyUiText(
  ui: UISettings | undefined,
  key: string,
  existing: string | undefined,
  fallback?: string
): string {
  if (ui?.values[key] !== undefined || ui?.languageSelected)
    return uiText(ui, key, existing ?? fallback ?? '');
  return existing === undefined ? uiText(ui, key, fallback) : existing;
}

export function applySharedAppearance(
  base: Appearance,
  configuration: unknown,
  language: string,
  mode: 'light' | 'dark',
  agent: {name?: string; role?: string; organization?: string} = {},
  legacyTextKeys: string[] = [],
  languageSelected = false
): Appearance {
  const locale = uiConfig.locale(language) || 'en';
  const configured = uiConfig.sanitize(configuration, false);
  const {
    ads,
    supported_locales,
    suggestion_texts,
    ...resolved
  } = uiConfig.resolve(configured, locale, mode, undefined, languageSelected);
  const values = resolved as UIValues;
  // Brand texts use the same defaults on initial render and guest language
  // changes. Other labels retain their existing localized fallback on a
  // manual language change. Scalar text and the und locale stay independent
  // of the selected language.
  const brandTextDefaults: Record<string, string> = {
    chat_header_title_text: '{organization_name}',
    chat_header_subtitle_text: '{assistant_role}',
    chat_input_message_placeholder_text: template(
      'chat_input_message_placeholder_text',
      locale
    ),
  };
  for (const key of Object.keys(catalog.en)) {
    if (!languageSelected && !brandTextDefaults[key]) continue;
    const raw = configured[key];
    if (
      raw &&
      typeof raw === 'object' &&
      !uiConfig.localized(raw, locale, locale)
    )
      values[key] = brandTextDefaults[key] || template(key, locale);
  }
  if (
    !languageSelected &&
    !Object.keys(values).length &&
    !ads?.length &&
    !supported_locales?.length &&
    suggestion_texts === undefined &&
    locale === 'en' &&
    mode === 'light'
  )
    return base;
  const variables = {
    assistant_name: agent.name || '',
    assistant_role: agent.role || '',
    organization_name: agent.organization || '',
  };
  // Only configured texts are interpreted as templates. Existing profile
  // translations and agent-supplied content keep their literal meaning.
  const ui = {
    values,
    locale,
    mode,
    variables,
    ads: ads as Ad[],
    supportedLocales: supported_locales as string[],
    suggestionTexts: suggestion_texts as string[],
    languageSelected,
  };
  const display = (key: string, existing?: string) => {
    if (values[key]) {
      const formatted = uiText(
        ui,
        key,
        existing ?? template(key, locale) ?? '',
        variables
      );
      // A pure identity template may be empty before the agent card loads.
      if (
        formatted ||
        !/^\{(?:assistant_name|assistant_role|organization_name)\}$/.test(values[key])
      )
        return formatted;
    }
    if (
      languageSelected &&
      template(key, locale) &&
      (existing === undefined ||
        Object.values(catalog).some((messages) => messages[key] === existing) ||
        (key === 'chat_input_message_placeholder_text' &&
          legacyTextKeys.includes(key)))
    )
      return template(key, locale);
    if (
      existing !== undefined &&
      (base.source === 'profile' ||
        existing === '' ||
        legacyTextKeys.includes(key))
    )
      return existing;
    return existing === undefined || existing === catalog.en[key]
      ? template(key, locale) || existing
      : existing;
  };
  const contact = base.contact;
  const form = contact?.form;
  const field = (key: string, value: typeof form.email) =>
    value && {...value, label: display(key, value.label)};
  const greeting = base.greeting?.text;
  return {
    ...base,
    ui,
    accentColor: values.chat_accent_color || base.accentColor,
    header: base.header && {
      title: display('chat_header_title_text', base.header.title),
      subtitle: display('chat_header_subtitle_text', base.header.subtitle),
    },
    greeting:
      base.greeting || (base.source === 'settings' && values.greeting_text)
        ? {text: display('greeting_text', greeting)}
        : null,
    composer: base.composer && {
      placeholder: display(
        'chat_input_message_placeholder_text',
        base.composer.placeholder
      ),
    },
    messages: {
      ...base.messages,
      assistantBubbleColor:
        values.chat_assistant_message_background_color ||
        (mode === 'dark' &&
        base.messages.assistantBubbleColor.toLowerCase() === '#f5f5f5'
          ? GOVISIT_DARK_PALETTE.surface
          : base.messages.assistantBubbleColor),
      guestBubbleColor:
        values.chat_user_message_background_color || base.messages.guestBubbleColor,
    },
    contact: contact && {
      ...contact,
      firstCopyHint: display(
        'contact_copy_hint_text',
        contact.firstCopyHint === 'Copy to clipboard' &&
          !locale.startsWith('en')
          ? undefined
          : contact.firstCopyHint
      ),
      copyHint: display('contact_copy_hint_text', contact.copyHint),
      copiedNote: display('contact_copied_text', contact.copiedNote),
      copyFailedNote: display(
        'contact_copy_failed_text',
        contact.copyFailedNote
      ),
      form: form && {
        ...form,
        title: display('contact_form_title_text', form.title),
        openHint: display('contact_form_title_text', form.openHint),
        firstName: field('contact_form_first_name_label_text', form.firstName),
        lastName: field('contact_form_last_name_label_text', form.lastName),
        email: field('contact_form_email_label_text', form.email),
        message: field('contact_form_message_label_text', form.message),
        sendLabel: display('contact_form_send_label_text', form.sendLabel),
        sendingLabel: display(
          'contact_form_sending_label_text',
          form.sendingLabel
        ),
        discardLabel: display(
          'contact_form_discard_label_text',
          form.discardLabel
        ),
        sendHint: display(
          'contact_form_send_label_text',
          form.sendHint === 'Send as email' && !locale.startsWith('en')
            ? undefined
            : form.sendHint
        ),
        discardHint: display(
          'contact_form_discard_label_text',
          form.discardHint === 'Discard message' && !locale.startsWith('en')
            ? undefined
            : form.discardHint
        ),
        confirmation: display(
          'contact_form_confirmation_text',
          form.confirmation
        ),
      },
    },
    branding: base.branding && {
      ...base.branding,
      text: display('branding_text', base.branding.text),
    },
  };
}

export function uiStyle(
  values: UIValues | undefined,
  mapping: Record<string, string>
): Record<string, string> {
  const style = {};
  Object.keys(mapping).forEach((key) => {
    if (values?.[key]) style[mapping[key]] = values[key];
  });
  return style;
}
