import React from 'react';
import {Box, Button, Flex, Link, Text} from 'theme-ui';
import {UISettings, uiText} from '../helpers/shared-ui';
import {uiConfig} from '../shared-ui/configuration';

const rotationInterval = 8000;
const controlStyle = {
  bg: 'transparent',
  color: 'inherit',
  p: 0,
  border: 0,
  width: 24,
  height: 14,
  display: 'grid',
  placeItems: 'center',
  cursor: 'pointer',
  '&:hover, &:focus': {bg: 'transparent'},
  '&:focus-visible': {outline: '2px solid currentColor'},
};

// Ads are native links. The carousel never opens a destination itself.
const SupplementalContent = ({
  ui,
  contactBackground,
}: {
  ui?: UISettings;
  contactBackground?: string;
}) => {
  const ads = (ui?.ads || []).slice(0, uiConfig.maxAds);
  const values = ui?.values;
  const dark = ui?.mode === 'dark';
  const [index, setIndex] = React.useState(0);
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);
  const multiple = ads.length > 1;
  const active = index % (ads.length || 1);

  React.useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  React.useEffect(() => {
    if (!multiple || hovered || focused || reducedMotion) return;
    const timer = window.setTimeout(
      () => setIndex((current) => (current + 1) % ads.length),
      rotationInterval
    );
    return () => window.clearTimeout(timer);
  }, [multiple, ads.length, active, hovered, focused, reducedMotion]);

  if (!ads.length) return null;

  const controlColor = values?.ad_label_color || (dark ? '#b3bfd0' : '#596576');
  return (
    <Box
      data-component="Ads"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setFocused(false);
      }}
      sx={{
        flexShrink: 0,
        bg:
          contactBackground ||
          values?.ads_background_color ||
          (dark ? '#202a38' : '#f1f4f5'),
        px: 3,
        pt: contactBackground ? '20px' : 2,
        pb: 2,
        fontSize: 1,
      }}
    >
      <Flex sx={{alignItems: 'center', gap: 2}}>
        <Box sx={{display: 'grid', flex: 1, minWidth: 0}}>
          {ads.map((ad, i) => {
            const visible = active === i;
            return (
              <Link
                key={ad.code}
                href={ad.target_url}
                title={ad.tooltip_text || ad.text}
                target="_blank"
                rel="sponsored noopener noreferrer"
                aria-hidden={!visible}
                tabIndex={visible ? 0 : -1}
                sx={{
                  gridArea: '1 / 1',
                  opacity: visible ? 1 : 0,
                  pointerEvents: visible ? 'auto' : 'none',
                  transition: reducedMotion
                    ? 'none'
                    : 'opacity 0.35s ease, filter 0.15s ease',
                  color: values?.ad_text_color || 'text',
                  bg:
                    values?.ad_background_color || (dark ? '#2b3749' : '#fff'),
                  backgroundImage: values?.ad_background_gradient,
                  textDecoration: 'none',
                  p: 2,
                  border: '1px solid',
                  borderColor:
                    values?.ad_border_color || (dark ? '#42516a' : '#dbe3e9'),
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                  minWidth: 0,
                  '&:hover': {
                    filter: dark ? 'brightness(1.035)' : 'brightness(0.985)',
                  },
                  '&:focus-visible': {
                    outline: '2px solid currentColor',
                    outlineOffset: '-2px',
                  },
                }}
              >
                {ad.icon_image_url && (
                  <img
                    src={ad.icon_image_url}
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
                    sx={{
                      fontSize: '11px',
                      color: controlColor,
                      display: 'block',
                    }}
                  >
                    {ad.disclosure_text || uiText(ui, 'ad_label_text', 'Ad')}
                  </Text>
                  <Text
                    sx={{fontWeight: 'bold'}}
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {ad.text}
                  </Text>
                </Box>
                {ad.badge_image_url && (
                  <img
                    src={ad.badge_image_url}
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
              </Link>
            );
          })}
        </Box>
        {multiple && (
          <Flex
            sx={{
              flexShrink: 0,
              flexDirection: 'column',
              alignItems: 'center',
              color: controlColor,
            }}
          >
            {ads.map((ad, i) => (
              <Button
                key={ad.code}
                variant="unstyled"
                type="button"
                aria-label={uiText(
                  ui,
                  'ad_position_text',
                  'Ad {current} of {total}',
                  {
                    current: String(i + 1),
                    total: String(ads.length),
                  }
                )}
                aria-pressed={active === i}
                title={ad.text}
                onClick={() => setIndex(i)}
                sx={controlStyle}
              >
                <Box
                  as="span"
                  aria-hidden="true"
                  sx={{
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    bg: 'currentColor',
                    opacity: active === i ? 0.4 : 0.16,
                    transition: reducedMotion ? 'none' : 'opacity 0.2s',
                  }}
                />
              </Button>
            ))}
          </Flex>
        )}
      </Flex>
    </Box>
  );
};

export default SupplementalContent;
