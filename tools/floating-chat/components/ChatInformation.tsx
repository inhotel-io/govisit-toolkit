import React from 'react';
import {Box, Flex, Link, Text} from 'theme-ui';
import SenderAvatar from './SenderAvatar';
import InhotelBranding, {informationLinkStyle} from './InhotelBranding';
import {BrandingAppearance} from '../helpers/appearance';
import {UISettings, uiText} from '../helpers/shared-ui';

export type AssistantDetails = {
  name: string;
  role?: string;
  organization?: string;
  description?: string;
  backgroundImageUrl?: string;
};

const ChatInformation = ({
  details,
  avatarURL,
  branding,
  ui,
}: {
  details?: AssistantDetails;
  avatarURL?: string;
  branding?: BrandingAppearance;
  ui?: UISettings;
}) => {
  const values = ui?.values;
  return (
    <Box
      data-component="ChatInformation"
      sx={{color: values?.information_text_color || 'text'}}
    >
      {details && (
        <Box>
          <Flex
            sx={{
              position: 'relative',
              height: details.backgroundImageUrl ? '112px' : 'auto',
              minHeight: '64px',
              alignItems: 'center',
              gap: 3,
              p: 3,
              overflow: 'hidden',
              borderRadius: '10px',
              bg: 'muted',
              '& > img': {m: 0},
            }}
          >
            {details.backgroundImageUrl && (
              <Box
                aria-hidden="true"
                sx={{position: 'absolute', inset: 0, opacity: 0.38}}
              >
                <img
                  src={details.backgroundImageUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  style={{width: '100%', height: '100%', objectFit: 'cover'}}
                />
              </Box>
            )}
            <Box sx={{position: 'relative', flexShrink: 0, '& > *': {m: 0}}}>
              <SenderAvatar
                name={details.name}
                avatarURL={avatarURL}
                isBot
                size={60}
              />
            </Box>
            <Box
              sx={{
                position: 'relative',
                minWidth: 0,
                flex: 1,
                overflowWrap: 'anywhere',
              }}
            >
              <Text sx={{display: 'block', fontWeight: 700, fontSize: '15px'}}>
                {details.name}
              </Text>
              {details.role && (
                <Text sx={{display: 'block', fontSize: '13px'}}>
                  {details.role}
                </Text>
              )}
              {details.organization && (
                <Text sx={{display: 'block', fontSize: '12px'}}>
                  {details.organization}
                </Text>
              )}
            </Box>
          </Flex>
          {details.description && (
            <Text
              tabIndex={0}
              sx={{
                display: 'block',
                fontSize: '13px',
                lineHeight: 1.5,
                mt: 3,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
                maxHeight: '144px',
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                scrollbarWidth: 'thin',
                '&:focus-visible': {outline: '2px solid currentColor'},
              }}
            >
              {details.description}
            </Text>
          )}
        </Box>
      )}
      <Flex
        sx={{
          flexDirection: 'column',
          gap: 2,
          mt: details ? 3 : 0,
          alignItems: 'center',
          textAlign: 'center',
          color: values?.branding_text_color || 'inherit',
          fontSize: '13px',
        }}
      >
        {values?.govisit_place_url && (
          <Link
            href={values.govisit_place_url}
            target="_blank"
            rel="noopener noreferrer"
            data-component="GoVisitPlaceLink"
            sx={{
              ...informationLinkStyle,
              color: values?.information_text_color || 'text',
              fontWeight: 600,
            }}
          >
            {uiText(ui, 'govisit_place_link_text', 'View on GoVisit')}
          </Link>
        )}
        {branding && <InhotelBranding {...branding} color="inherit" />}
        {values?.privacy_policy_url && (
          <Link
            href={values.privacy_policy_url}
            target="_blank"
            rel="noopener noreferrer"
            data-component="PrivacyPolicy"
            sx={{...informationLinkStyle, fontSize: '0.75rem'}}
          >
            {uiText(ui, 'privacy_policy_link_text', 'Privacy policy')}
          </Link>
        )}
      </Flex>
    </Box>
  );
};

export default ChatInformation;
