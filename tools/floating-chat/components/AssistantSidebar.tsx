import React from 'react';
import {Box, Flex, Heading, Text} from 'theme-ui';
import SenderAvatar from './SenderAvatar';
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
}: {
  details: AssistantDetails;
  avatarURL?: string;
  ui?: UISettings;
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
      position: 'absolute',
      insetBlock: 0,
      insetInlineEnd: 0,
      width: 'min(280px, 76%)',
      zIndex: 2,
      bg: ui?.values.assistant_sidebar_background_color || 'background',
      color: ui?.values.assistant_sidebar_text_color || 'text',
      borderInlineStart: '1px solid',
      borderColor: 'muted',
      boxShadow: '0 0 24px rgba(0, 0, 0, 0.16)',
      p: 3,
      overflowY: 'auto',
      overscrollBehavior: 'contain',
    }}
  >
    <Text sx={{fontSize: 0, color: 'gray', fontWeight: 'bold'}}>
      {uiText(ui, 'assistant_sidebar_title_text', 'About the assistant')}
    </Text>
    <Flex sx={{alignItems: 'center', gap: 1, mt: 3, mb: 2}}>
      <SenderAvatar name={details.name} avatarURL={avatarURL} isBot size={56} />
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
