import React from 'react';
import {Box, Flex, Link, Text} from 'theme-ui';
import {UISettings, uiText} from '../helpers/shared-ui';

// A deployment may supply a privacy notice or visible click-out offers. Offer
// links are native links and are never opened or used to send chat data by code.
const SupplementalContent = ({
  ui,
  showOffers = true,
}: {
  ui?: UISettings;
  showOffers?: boolean;
}) => {
  const notice = ui?.values.privacy_notice_text;
  const policy = ui?.values.privacy_policy_url;
  const offers = showOffers ? ui?.offers || [] : [];
  if (!notice && !policy && !offers.length) return null;
  return (
    <Box sx={{bg: 'background', color: 'text', px: 3, pb: 2, fontSize: 1}}>
      {(notice || policy) && (
        <Box data-component="PrivacyNotice" sx={{py: 2, fontSize: '12px'}}>
          {notice && <Text>{uiText(ui, 'privacy_notice_text', notice)} </Text>}
          {policy && (
            <Link href={policy} target="_blank" rel="noopener noreferrer">
              {uiText(ui, 'privacy_policy_link_text', 'Privacy policy')}
            </Link>
          )}
        </Box>
      )}
      {offers.length > 0 && (
        <Box
          data-component="ThirdPartyOffers"
          sx={{display: 'grid', gap: 2, maxHeight: '25vh', overflowY: 'auto'}}
        >
          {offers.map((offer) => (
            <Link
              key={offer.code}
              href={offer.target_url}
              title={offer.tooltip_text}
              target="_blank"
              rel="sponsored noopener noreferrer"
              sx={{
                color: 'text',
                textDecoration: 'none',
                p: 2,
                border: '1px solid',
                borderColor: 'muted',
                borderRadius: 8,
                display: 'block',
                '&:hover': {borderColor: 'primary'},
              }}
            >
              <Flex sx={{alignItems: 'center', gap: 2}}>
                {offer.icon_image_url && (
                  <img
                    src={offer.icon_image_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={{
                      width: 28,
                      height: 28,
                      objectFit: 'contain',
                      flexShrink: 0,
                    }}
                  />
                )}
                <Box sx={{flex: 1, minWidth: 0, overflowWrap: 'anywhere'}}>
                  <Text
                    sx={{fontSize: '11px', color: 'gray', display: 'block'}}
                  >
                    {offer.disclosure_text ||
                      uiText(ui, 'partner_offer_text', 'Partner offer')}
                  </Text>
                  <Text sx={{fontWeight: 'bold'}}>{offer.text}</Text>
                </Box>
                {offer.badge_image_url && (
                  <img
                    src={offer.badge_image_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={{
                      maxWidth: 80,
                      maxHeight: 40,
                      objectFit: 'contain',
                      flexShrink: 0,
                    }}
                  />
                )}
              </Flex>
            </Link>
          ))}
        </Box>
      )}
    </Box>
  );
};

export default SupplementalContent;
