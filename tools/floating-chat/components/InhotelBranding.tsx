import React from 'react';
import {Box, Link} from 'theme-ui';
import {BrandingAppearance} from '../helpers/appearance';

export const footerLinkStyle = {
  color: 'inherit',
  opacity: 0.8,
  textDecoration: 'none',
  transition: '0.2s',
  '&:hover, &:focus-visible': {opacity: 1, textDecoration: 'none'},
};

// The line at the bottom of the chat: `Branding` in the UI's library.
const InhotelBranding = ({
  text,
  name,
  linkUrl,
  color,
}: BrandingAppearance & {color?: string}) => (
  <Box
    sx={{textAlign: 'center', color: color || 'gray', fontSize: '0.75rem'}}
    data-component="Branding"
  >
    {text}{' '}
    {linkUrl ? (
      <Link
        href={linkUrl}
        target="_blank"
        rel="noopener noreferrer"
        sx={footerLinkStyle}
      >
        {name}
      </Link>
    ) : (
      name
    )}
  </Box>
);

export default InhotelBranding;
