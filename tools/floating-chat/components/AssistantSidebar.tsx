import React from 'react';
import {Box, Flex, Heading, Text} from 'theme-ui';
import SenderAvatar, {AvatarToggle} from './SenderAvatar';
import {UISettings, uiText} from '../helpers/shared-ui';

export type AssistantDetails = {
  name: string;
  role?: string;
  organization?: string;
  description?: string;
};

const AssistantSidebar = ({
  details,
  avatarURL,
  ui,
  onClose,
  side,
}: {
  details: AssistantDetails;
  avatarURL?: string;
  ui?: UISettings;
  onClose: () => void;
  side: 'left' | 'right';
}) => (
  <Box
    as="aside"
    id="assistantSidebar"
    data-component="AssistantSidebar"
    aria-label={uiText(
      ui,
      'assistant_sidebar_title_text',
      'About the assistant'
    )}
    sx={{
      flex: 1,
      minHeight: 0,
      minWidth: 0,
      width: '100%',
      bg: ui?.values.assistant_sidebar_background_color || 'background',
      color: ui?.values.assistant_sidebar_text_color || 'text',
      '@media screen and (min-width: 700px)': {
        flex: '0 0 280px',
        width: '280px',
        height: '100%',
        [side === 'left' ? 'borderRight' : 'borderLeft']: '1px solid',
        borderColor: 'muted',
      },
      p: 3,
      overflowY: 'auto',
      overscrollBehavior: 'contain',
    }}
  >
    <Text sx={{fontSize: 0, color: 'gray', fontWeight: 'bold'}}>
      {uiText(ui, 'assistant_sidebar_title_text', 'About the assistant')}
    </Text>
    <Flex sx={{alignItems: 'center', gap: 1, mt: 3, mb: 2}}>
      <AvatarToggle
        onClick={onClose}
        expanded={true}
        label={uiText(
          ui,
          'close_assistant_sidebar_text',
          'Hide assistant details'
        )}
        alignSelf="center"
      >
        <SenderAvatar
          name={details.name}
          avatarURL={avatarURL}
          isBot
          size={56}
        />
      </AvatarToggle>
      <Box sx={{minWidth: 0, overflowWrap: 'anywhere'}}>
        <Heading as="h3" sx={{fontSize: 3, m: 0, color: 'inherit'}}>
          {details.name}
        </Heading>
        {details.role && (
          <Text sx={{fontSize: 1, display: 'block'}}>{details.role}</Text>
        )}
      </Box>
    </Flex>
    {details.organization && (
      <Text sx={{fontSize: 1, fontWeight: 'bold', display: 'block', mb: 2}}>
        {details.organization}
      </Text>
    )}
    {details.description && (
      <Text
        sx={{fontSize: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}
      >
        {details.description}
      </Text>
    )}
  </Box>
);

export default AssistantSidebar;
