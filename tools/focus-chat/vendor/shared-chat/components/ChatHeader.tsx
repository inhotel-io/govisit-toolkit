import React from 'react';
import tinycolor from 'tinycolor2';
import {Box, Button, Flex, Heading, Image, Text} from 'theme-ui';
import Tippy from '@tippyjs/react';
import AgentAvailability from './AgentAvailability';
import CloseIcon from './CloseIcon';
import {UISettings, uiText, uiStyle} from '../helpers/shared-ui';

export type HeaderPanel = 'information' | 'language' | null;

type Props = {
  header: {title: string; subtitle: string} | null;
  ui?: UISettings;
  canClose: boolean;
  onClose: (e: any) => void;
  showAgentAvailability: boolean;
  hasAvailableAgents: boolean;
  agentAvailableText: string;
  agentUnavailableText: string;
  panel?: HeaderPanel;
  onTogglePanel?: (panel: HeaderPanel) => void;
  information?: React.ReactNode;
  locales?: string[];
  locale?: string;
  onSelectLocale?: (locale: string) => void;
};

const InfoIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 10.7v5.5" strokeLinecap="round" />
    <circle cx="12" cy="7.7" r=".9" fill="currentColor" stroke="none" />
  </svg>
);
const LanguageIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width="21"
    height="21"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 5h12M9 3v2M6 8c1.8 3.8 4 5.7 7.5 7.5M13.4 5c-.9 4-4.2 8.1-10.5 11M14 21l4.2-10 4.2 10M15.3 18h5.8" />
  </svg>
);
// Show every language in its own language so visitors can identify it.
// Use a representative country for flags when no region is specified.
const defaultRegions: Record<string, string> = {
  en: 'GB',
  cs: 'CZ',
  de: 'DE',
  fr: 'FR',
  es: 'ES',
  el: 'GR',
  th: 'TH',
  vi: 'VN',
  sv: 'SE',
  fi: 'FI',
  cy: 'GB',
  is: 'IS',
  lb: 'LU',
  ca: 'ES',
  eu: 'ES',
  gl: 'ES',
  ga: 'IE',
  fy: 'NL',
  mi: 'NZ',
  am: 'ET',
  om: 'ET',
  so: 'SO',
  ti: 'ET',
  mt: 'MT',
  aa: 'ET',
  bg: 'BG',
  da: 'DK',
  dv: 'MV',
  et: 'EE',
  gd: 'GB',
  hr: 'HR',
  hu: 'HU',
  iu: 'CA',
  lt: 'LT',
  lv: 'LV',
  nb: 'NO',
  nn: 'NO',
  oc: 'ES',
  qu: 'EC',
  rm: 'CH',
  ro: 'RO',
  se: 'NO',
  si: 'LK',
  sl: 'SI',
  ta: 'LK',
};
const nativeLanguageNames: Record<string, string> = {
  ar: 'العربية',
  cs: 'Čeština',
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  hi: 'हिन्दी',
  it: 'Italiano',
  ja: '日本語',
  ko: '한국어',
  nl: 'Nederlands',
  pl: 'Polski',
  pt: 'Português',
  ru: 'Русский',
  sk: 'Slovenčina',
  tr: 'Türkçe',
  uk: 'Українська',
  zh: '中文',
  el: 'Ελληνικά',
  th: 'ไทย',
  vi: 'Tiếng Việt',
  sv: 'Svenska',
  fi: 'Suomi',
  cy: 'Cymraeg',
  is: 'Íslenska',
  lb: 'Lëtzebuergesch',
  ca: 'Català',
  eu: 'Euskara',
  gl: 'Galego',
  ga: 'Gaeilge',
  fy: 'Frysk',
  mi: 'Māori',
  am: 'አማርኛ',
  om: 'Afaan Oromoo',
  so: 'Soomaali',
  ti: 'ትግርኛ',
  mt: 'Malti',
  aa: 'Qafar af',
  bg: 'Български',
  da: 'Dansk',
  dv: 'ދިވެހި',
  et: 'Eesti',
  gd: 'Gàidhlig',
  hr: 'Hrvatski',
  hu: 'Magyar',
  iu: 'ᐃᓄᒃᑎᑐᑦ',
  lt: 'Lietuvių',
  lv: 'Latviešu',
  nb: 'Norsk bokmål',
  nn: 'Norsk nynorsk',
  oc: 'Occitan',
  qu: 'Runasimi',
  rm: 'Rumantsch',
  ro: 'Română',
  se: 'Davvisámegiella',
  si: 'සිංහල',
  sl: 'Slovenščina',
  ta: 'தமிழ்',
};
const languageOption = (language: string) => {
  let label = nativeLanguageNames[language] || language;
  let region: string | undefined;
  try {
    const DisplayNames = (Intl as any).DisplayNames;
    const Locale = (Intl as any).Locale;
    if (DisplayNames && DisplayNames.supportedLocalesOf([language]).length)
      label =
        new DisplayNames([language], {type: 'language', fallback: 'none'}).of(
          language
        ) || label;
    if (Locale) {
      const locale = new Locale(language);
      region = /^[A-Z]{2}$/.test(locale.region || '')
        ? locale.region
        : defaultRegions[locale.language] || locale.maximize().region;
    }
  } catch (_) {}
  region = region || defaultRegions[language.split('-')[0]];
  const flag =
    region && /^[A-Z]{2}$/.test(region)
      ? String.fromCodePoint(
          ...region
            .split('')
            .map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)
        )
      : undefined;
  return {
    language,
    label: label.charAt(0).toLocaleUpperCase(language) + label.slice(1),
    flag,
  };
};

const ChatHeader = ({
  header,
  ui,
  canClose,
  onClose,
  showAgentAvailability,
  hasAvailableAgents,
  agentAvailableText,
  agentUnavailableText,
  panel,
  onTogglePanel,
  information,
  locales = [],
  locale,
  onSelectLocale,
}: Props) => {
  const values = ui?.values;
  const headerStyle = uiStyle(values, {
    chat_header_background_color: 'backgroundColor',
    chat_header_background_gradient: 'backgroundImage',
  });
  const headerText = values?.chat_header_text_color;
  const hasLanguages = locales.length > 1 && !!onSelectLocale;
  const buttonStyle = {
    border: 0,
    bg: 'rgba(255,255,255,.10)',
    color: headerText || '#fff',
    borderRadius: '50%',
    width: '32px',
    height: '32px',
    display: 'grid',
    placeItems: 'center',
    lineHeight: 0,
    p: 0,
    cursor: 'pointer',
    transition: 'background-color 0.2s',
    flexShrink: 0,
    '&:hover, &:focus-visible, &[aria-expanded="true"]': {
      bg: values?.chat_header_icon_hover_background_color || 'rgba(255,255,255,.22)',
    },
    '&:focus-visible': {
      outline: '2px solid currentColor',
      outlineOffset: '2px',
    },
  };
  const count = Number(hasLanguages) + Number(!!information) + Number(canClose);
  const languageBackground =
    values?.chat_language_selector_background_color ||
    values?.chat_information_background_color ||
    'background';
  const languageColor =
    values?.chat_language_selector_text_color ||
    values?.chat_information_text_color ||
    values?.chat_body_text_color;
  const tint = tinycolor(languageColor);
  const languageHover =
    values?.chat_language_selector_hover_background_color ||
    (tint.isValid()
      ? tint.setAlpha(0.08).toRgbString()
      : ui?.mode === 'dark'
      ? 'rgba(255,255,255,.08)'
      : 'rgba(0,0,0,.06)');
  const languageLabel = uiText(ui, 'language_selector_text', 'Change language');
  const informationLabel = uiText(
    ui,
    panel === 'information' ? 'close_information_text' : 'open_information_text',
    panel === 'information' ? 'Hide chat information' : 'Show chat information'
  );
  const closeLabel = uiText(ui, 'close_chat_text', 'Close chat widget');
  const currentLanguage = locale?.split('-')[0];
  const languageOrder = new Intl.Collator('en', {
    sensitivity: 'base',
  });
  if (!header && !count) return null;
  return (
    <Box
      sx={{bg: 'primary', position: 'relative', flexShrink: 0, ...headerStyle}}
      data-component={header ? 'Header' : undefined}
    >
      <Box
        pt={header ? 3 : 0}
        pb={header ? (showAgentAvailability ? 12 : 16) : 0}
        px={20}
        sx={{
          ...uiStyle(values, {chat_header_padding: 'padding'}),
          minHeight: count ? '48px' : undefined,
        }}
      >
        <Flex
          sx={{
            position: 'absolute',
            insetInlineEnd: '8px',
            top: '8px',
            gap: '4px',
            zIndex: 2,
          }}
        >
          {hasLanguages && (
            <Tippy content={languageLabel} placement="bottom" delay={[350, 0]} aria={{content: null, expanded: false}}>
              <Button
                variant="unstyled"
                type="button"
                sx={buttonStyle}
                aria-label={languageLabel}
                aria-expanded={panel === 'language'}
                aria-controls="chatLanguagePanel"
                onClick={() => onTogglePanel?.('language')}
              >
                <LanguageIcon />
              </Button>
            </Tippy>
          )}
          {information && (
            <Tippy content={informationLabel} placement="bottom" delay={[350, 0]} aria={{content: null, expanded: false}}>
              <Button
                variant="unstyled"
                type="button"
                sx={buttonStyle}
                aria-label={informationLabel}
                aria-expanded={panel === 'information'}
                aria-controls="chatInformationPanel"
                onClick={() => onTogglePanel?.('information')}
              >
                <InfoIcon />
              </Button>
            </Tippy>
          )}
          {canClose && (
            <Tippy content={closeLabel} placement="bottom" delay={[350, 0]} aria={{content: null, expanded: false}}>
              <Button
                variant="unstyled"
                type="button"
                sx={buttonStyle}
                aria-label={closeLabel}
                onClick={onClose}
              >
                <CloseIcon width={24} height={24} />
              </Button>
            </Tippy>
          )}
        </Flex>
        {header && (
          <Flex sx={{alignItems: 'flex-start', gap: '8px'}}>
            {values?.chat_header_logo_image_url && (
              <Image
                data-component="HeaderLogo"
                src={values.chat_header_logo_image_url}
                alt=""
                sx={{
                  width: '32px',
                  height: '32px',
                  flexShrink: 0,
                  objectFit: 'contain',
                  mt: '4px',
                }}
              />
            )}
            <Box sx={{minWidth: 0, flex: 1}}>
              <Heading
                as="h2"
                className="Inhotel-heading"
                sx={{
                  color:
                    headerText || (ui?.mode === 'dark' ? '#fff' : 'background'),
                  my: 1,
                  ...(count
                    ? {
                        marginInlineEnd: `${Math.max(0, count * 36 - 8)}px`,
                        minHeight: '24px',
                      }
                    : {}),
                  ...uiStyle(values, {
                    chat_header_title_font_size: 'fontSize',
                    chat_header_title_font_weight: 'fontWeight',
                  }),
                }}
              >
                {header.title}
              </Heading>
              <Text sx={{color: headerText || 'offset'}}>{header.subtitle}</Text>
            </Box>
          </Flex>
        )}
      </Box>
      {header && showAgentAvailability && (
        <AgentAvailability
          hasAvailableAgents={hasAvailableAgents}
          agentAvailableText={agentAvailableText}
          agentUnavailableText={agentUnavailableText}
        />
      )}
      {panel && (panel === 'information' ? !!information : hasLanguages) && (
        <Box
          as="section"
          id={
            panel === 'information'
              ? 'chatInformationPanel'
              : 'chatLanguagePanel'
          }
          aria-label={uiText(
            ui,
            panel === 'information'
              ? 'information_title_text'
              : 'language_selector_text',
            panel === 'information' ? 'About this chat' : 'Change language'
          )}
          sx={{
            position: 'absolute',
            zIndex: 3,
            maxHeight: 'min(430px, calc(100vh - 115px))',
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            top: '100%',
            insetInlineStart: 0,
            insetInlineEnd: 0,
            bg:
              panel === 'language'
                ? languageBackground
                : values?.chat_information_background_color || 'background',
            color:
              panel === 'language'
                ? languageColor || 'text'
                : values?.chat_information_text_color || 'text',
            borderRadius: '0 0 14px 14px',
            boxShadow: '0 9px 20px rgba(0,0,0,.17)',
            p: 3,
          }}
        >
          {panel === 'information'
            ? information
            : locales
                .map(languageOption)
                .sort((left, right) =>
                  languageOrder.compare(left.label, right.label)
                )
                .map(({language, label, flag}) => (
                  <Button
                    key={language}
                    variant="unstyled"
                    type="button"
                    aria-pressed={language === currentLanguage}
                    lang={language}
                    value={language}
                    onClick={() => onSelectLocale(language)}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: '22px minmax(0, 1fr) auto 16px',
                      alignItems: 'center',
                      gap: '8px',
                      textAlign: 'start',
                      width: '100%',
                      bg: 'transparent',
                      color: 'inherit',
                      fontSize: '14px',
                      fontWeight: 400,
                      py: '10px',
                      px: '12px',
                      borderRadius: 6,
                      cursor: 'pointer',
                      '&:hover': {bg: languageHover},
                      '&:focus-visible': {outline: '2px solid currentColor'},
                    }}
                  >
                    <Text
                      aria-hidden="true"
                      sx={{fontSize: '16px', lineHeight: 1, color: 'inherit'}}
                    >
                      {flag}
                    </Text>
                    <Text sx={{color: 'inherit'}}>{label}</Text>
                    <Text
                      aria-hidden="true"
                      sx={{
                        fontSize: '11px',
                        opacity: 0.72,
                        fontWeight: 600,
                        marginInlineEnd: '8px',
                        color: 'inherit',
                      }}
                    >
                      {language.toUpperCase()}
                    </Text>
                    {language === currentLanguage && (
                      <svg
                        data-component="LanguageSelectionMark"
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3 8l3.2 3.2L13 4.5" />
                      </svg>
                    )}
                  </Button>
                ))}
        </Box>
      )}
    </Box>
  );
};

export default ChatHeader;
