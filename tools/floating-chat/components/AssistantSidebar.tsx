import React from 'react';
import {Box, Flex, Text} from 'theme-ui';
import SenderAvatar, {AvatarToggle} from './SenderAvatar';
import {UISettings, uiText} from '../helpers/shared-ui';

export type AssistantDetails = {
  name: string;
  role?: string;
  organization?: string;
  description?: string;
  backgroundImageUrl?: string;
};

const AssistantSidebar = ({
  details,
  avatarURL,
  ui,
  onClose,
  side,
  headerHeight,
  visible,
}: {
  details: AssistantDetails;
  avatarURL?: string;
  ui?: UISettings;
  onClose: () => void;
  side: 'left' | 'right';
  headerHeight: number;
  visible: boolean;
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
    aria-hidden={!visible}
    sx={{
      display: visible ? 'block' : 'none',
      flex: 1,
      minHeight: 0,
      minWidth: 0,
      width: '100%',
      bg: ui?.values.assistant_sidebar_background_color || 'background',
      color: ui?.values.assistant_sidebar_text_color || 'text',
      '@media screen and (min-width: 680px)': {
        display: 'block',
        position: 'absolute',
        [side]: 0,
        top: headerHeight + 'px',
        width: '240px',
        zIndex: 1,
        transform: visible
          ? 'translateX(0)'
          : side === 'left'
          ? 'translateX(100%)'
          : 'translateX(-100%)',
        transition: 'transform 240ms cubic-bezier(.25,.8,.25,1)',
        pointerEvents: visible ? 'auto' : 'none',
        '@media (prefers-reduced-motion: reduce)': {transition: 'none'},
        height: 'auto',
        maxHeight: `min(360px, calc(100% - ${headerHeight}px))`,
        borderRadius: side === 'left' ? '12px 0 0 12px' : '0 12px 12px 0',
      },
      overflowY: 'auto',
      overscrollBehavior: 'contain',
    }}
  >
    <Flex
      sx={{
        position: 'relative',
        height: '144px',
        minHeight: '144px',
        alignItems: 'flex-end',
        justifyContent: 'center',
        bg: 'muted',
        overflow: 'hidden',
        '& > button': {marginInlineEnd: 0, borderRadius: 0, zIndex: 1},
      }}
    >
      {details.backgroundImageUrl && (
        <img
          src={details.backgroundImageUrl}
          alt=""
          referrerPolicy="no-referrer"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      )}
      <AvatarToggle
        onClick={onClose}
        tabIndex={visible ? 0 : -1}
        expanded={true}
        label={uiText(
          ui,
          'close_assistant_sidebar_text',
          'Hide assistant details'
        )}
      >
        <SenderAvatar
          name={details.name}
          avatarURL={avatarURL}
          isBot
          size={135}
          rounded={false}
        />
      </AvatarToggle>
      <Text
        sx={{
          position: 'absolute',
          left: '10px',
          right: '10px',
          bottom: details.organization ? '22px' : '8px',
          zIndex: 2,
          pointerEvents: 'none',
          color: '#111',
          fontSize: '15px',
          lineHeight: 1.1,
          fontWeight: 900,
          textShadow:
            '0 1px 2px #fff, 0 -1px 2px #fff, 1px 0 2px #fff, -1px 0 2px #fff',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {details.name}
      </Text>
      {details.organization && (
        <Text
          sx={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 2,
            pointerEvents: 'none',
            backgroundImage:
              'linear-gradient(90deg, rgba(0,0,0,.55), rgba(0,0,0,.12))',
            color: '#fff',
            fontSize: '11px',
            fontWeight: 'bold',
            lineHeight: '20px',
            px: '10px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {details.organization}
        </Text>
      )}
    </Flex>
    <Box sx={{p: '10px', fontSize: '12px', lineHeight: '16px'}}>
      {details.role && (
        <Text sx={{display: 'block', fontWeight: 'bold', mb: 1}}>
          {details.role}
        </Text>
      )}
      {details.description && (
        <Text
          sx={{
            display: 'block',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            '@media screen and (min-width: 680px)': {
              maxHeight: '176px',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
            },
          }}
        >
          {details.description}
        </Text>
      )}
    </Box>
  </Box>
);

export default AssistantSidebar;
