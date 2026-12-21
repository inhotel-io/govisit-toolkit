import React from 'react';
import {Box, Button, Flex, Heading, Text} from 'theme-ui';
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
const languageName = (locale: string) => {
  try {
    const DisplayNames = (Intl as any).DisplayNames;
    if (DisplayNames)
      return new DisplayNames([locale], {type: 'language'}).of(locale);
  } catch (_) {}
  return locale;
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
    header_background_color: 'backgroundColor',
    header_background_gradient: 'backgroundImage',
  });
  const headerText = values?.header_text_color;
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
      bg: values?.header_icon_hover_background_color || 'rgba(255,255,255,.22)',
    },
    '&:focus-visible': {
      outline: '2px solid currentColor',
      outlineOffset: '2px',
    },
  };
  const count = Number(hasLanguages) + Number(!!information) + Number(canClose);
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
          ...uiStyle(values, {header_padding: 'padding'}),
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
            <Button
              variant="unstyled"
              type="button"
              sx={buttonStyle}
              aria-label={uiText(
                ui,
                'language_selector_text',
                'Change language'
              )}
              aria-expanded={panel === 'language'}
              aria-controls="chatLanguagePanel"
              onClick={() => onTogglePanel?.('language')}
            >
              <LanguageIcon />
            </Button>
          )}
          {information && (
            <Button
              variant="unstyled"
              type="button"
              sx={buttonStyle}
              aria-label={uiText(
                ui,
                panel === 'information'
                  ? 'close_information_text'
                  : 'open_information_text',
                panel === 'information'
                  ? 'Hide chat information'
                  : 'Show chat information'
              )}
              aria-expanded={panel === 'information'}
              aria-controls="chatInformationPanel"
              onClick={() => onTogglePanel?.('information')}
            >
              <InfoIcon />
            </Button>
          )}
          {canClose && (
            <Button
              variant="unstyled"
              type="button"
              sx={buttonStyle}
              aria-label={uiText(ui, 'close_chat_text', 'Close chat widget')}
              onClick={onClose}
            >
              <CloseIcon width={24} height={24} />
            </Button>
          )}
        </Flex>
        {header && (
          <>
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
                  header_title_font_size: 'fontSize',
                  header_title_font_weight: 'fontWeight',
                }),
              }}
            >
              {header.title}
            </Heading>
            <Text sx={{color: headerText || 'offset'}}>{header.subtitle}</Text>
          </>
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
            top: '100%',
            insetInlineStart: 0,
            insetInlineEnd: 0,
            zIndex: 3,
            maxHeight: 'min(430px, calc(100vh - 115px))',
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            bg: values?.information_background_color || 'background',
            color: values?.information_text_color || 'text',
            borderRadius: '0 0 14px 14px',
            boxShadow: '0 9px 20px rgba(0,0,0,.17)',
            p: 3,
          }}
        >
          {panel === 'information'
            ? information
            : locales.map((language) => (
                <Button
                  key={language}
                  variant="unstyled"
                  type="button"
                  aria-pressed={language === locale}
                  lang={language}
                  onClick={() => onSelectLocale(language)}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    textAlign: 'start',
                    width: '100%',
                    bg: language === locale ? 'muted' : 'transparent',
                    color: 'inherit',
                    p: 2,
                    borderRadius: 6,
                    cursor: 'pointer',
                    '&:hover': {bg: 'muted'},
                    '&:focus-visible': {outline: '2px solid currentColor'},
                  }}
                >
                  {languageName(language)}
                  {language === locale && <Text aria-hidden="true">✓</Text>}
                </Button>
              ))}
        </Box>
      )}
    </Box>
  );
};

export default ChatHeader;
