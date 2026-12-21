import React from 'react';
import {Box, Button, Heading, Text} from 'theme-ui';
import AgentAvailability from './AgentAvailability';
import CloseIcon from './CloseIcon';
import {UISettings, uiText, uiStyle} from '../helpers/shared-ui';

type Props = {
  // What the look gives the header, or null when it has none.
  header: {title: string; subtitle: string} | null;
  ui?: UISettings;
  canClose: boolean;
  onClose: (e: any) => void;
  showAgentAvailability: boolean;
  hasAvailableAgents: boolean;
  agentAvailableText: string;
  agentUnavailableText: string;
};

// The bar at the top of the chat: `Header` in the UI's library.
const ChatHeader = ({
  header,
  ui,
  canClose,
  onClose,
  showAgentAvailability,
  hasAvailableAgents,
  agentAvailableText,
  agentUnavailableText,
}: Props) => {
  const values = ui?.values;
  const headerStyle = uiStyle(values, {
    header_background_color: 'backgroundColor',
    header_background_gradient: 'backgroundImage',
  });
  const headerText = values?.header_text_color;
  const close = canClose ? (
    <Button
      variant="unstyled"
      type="button"
      aria-label={uiText(ui, 'close_chat_text', 'Close chat widget')}
      onClick={onClose}
      sx={{
        position: 'absolute',
        insetInlineEnd: '8px',
        zIndex: 1,
        top: '8px',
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
        '&:hover, &:focus-visible': {
          bg:
            values?.header_icon_hover_background_color ||
            'rgba(255,255,255,.22)',
        },
        '&:focus-visible': {
          outline: '2px solid currentColor',
          outlineOffset: '2px',
        },
      }}
    >
      <CloseIcon width={24} height={24} />
    </Button>
  ) : null;

  if (!header) {
    // A page can hide the launcher's button, and this control is then the only
    // way to close the chat. So it stays when the look leaves the header out.
    return close ? (
      <Box
        sx={{
          bg: 'primary',
          position: 'relative',
          flexShrink: 0,
          height: 40,
          ...headerStyle,
        }}
      >
        {close}
      </Box>
    ) : null;
  }

  return (
    <Box
      sx={{bg: 'primary', position: 'relative', flexShrink: 0, ...headerStyle}}
      data-component="Header"
    >
      <Box
        pt={3}
        pb={showAgentAvailability ? 12 : 16}
        px={20}
        sx={{
          ...uiStyle(values, {header_padding: 'padding'}),
          ...(canClose ? {paddingInlineEnd: '48px'} : {}),
        }}
      >
        {close}
        <Heading
          as="h2"
          className="Inhotel-heading"
          sx={{
            color: headerText || (ui?.mode === 'dark' ? '#fff' : 'background'),
            my: 1,
            mr: 12,
            ...uiStyle(values, {
              header_title_font_size: 'fontSize',
              header_title_font_weight: 'fontWeight',
            }),
          }}
        >
          {header.title}
        </Heading>
        <Text sx={{color: headerText || 'offset'}}>{header.subtitle}</Text>
      </Box>

      {showAgentAvailability && (
        <AgentAvailability
          hasAvailableAgents={hasAvailableAgents}
          agentAvailableText={agentAvailableText}
          agentUnavailableText={agentUnavailableText}
        />
      )}
    </Box>
  );
};

export default ChatHeader;
