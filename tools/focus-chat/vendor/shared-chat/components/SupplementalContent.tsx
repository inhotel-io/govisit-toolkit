import React from 'react';
import tinycolor from 'tinycolor2';
import {Box, Button, Flex, Link, Text} from 'theme-ui';
import {UISettings, uiText} from '../helpers/shared-ui';
import {GOVISIT_DARK_PALETTE} from '../helpers/theme';
import {uiConfig} from '../shared-ui/configuration';

const rotationInterval = 8000;
const adArtworkWidth = 320;
const artworkEdgeFade =
  'linear-gradient(to right, transparent, black 12px, black calc(100% - 12px), transparent)';
const adHeight = 100;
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
  hasComposer = false,
  direction = 'ltr',
}: {
  ui?: UISettings;
  contactBackground?: string;
  hasComposer?: boolean;
  direction?: 'ltr' | 'rtl';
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

  const controlColor =
    values?.chat_ad_label_color ||
    (dark ? GOVISIT_DARK_PALETTE.mutedText : '#596576');
  const background =
    values?.chat_ad_background_color ||
    (dark ? GOVISIT_DARK_PALETTE.surface : '#fff');
  const tint = tinycolor(background);
  const tintColor = tint.isValid()
    ? tint.toRgbString()
    : dark
    ? GOVISIT_DARK_PALETTE.surface
    : '#fff';
  const shade = (alpha: number) =>
    tinycolor(tintColor).setAlpha(alpha).toRgbString();
  const overlay =
    values?.chat_ad_background_image_overlay_gradient ||
    `linear-gradient(${direction === 'rtl' ? '270deg' : '90deg'}, ${shade(
      0.94
    )} 0%, ${shade(0.84)} 65%, ${shade(0.45)} 100%)`;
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
          values?.chat_ads_background_color ||
          contactBackground ||
          (dark ? GOVISIT_DARK_PALETTE.background : '#f1f4f5'),
        px: 3,
        // Each neighboring row already supplies about 10px around its controls.
        // Supply that inset here when the corresponding row is absent.
        pt: hasComposer || !contactBackground ? '8px' : '18px',
        pb: contactBackground || !hasComposer ? '8px' : '18px',
        fontSize: 1,
      }}
    >
      <Flex sx={{alignItems: 'center', justifyContent: 'center', gap: 2}}>
        <Box
          data-component="AdSlot"
          sx={{
            display: 'grid',
            flex: '1 1 0%',
            width: '100%',
            height: `${adHeight}px`,
            maxWidth: '100%',
            minWidth: 0,
          }}
        >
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
                  color: values?.chat_ad_text_color || 'text',
                  bg: background,
                  backgroundImage: values?.chat_ad_background_gradient,
                  textDecoration: 'none',
                  p: 2,
                  border: '1px solid',
                  borderColor:
                    values?.chat_ad_border_color ||
                    (dark ? GOVISIT_DARK_PALETTE.primary : '#dbe3e9'),
                  borderRadius: 8,
                  display: 'flex',
                  position: 'relative',
                  overflow: 'hidden',
                  width: '100%',
                  height: '100%',
                  alignItems: 'center',
                  gap: 2,
                  minWidth: 0,
                  '&:hover': {
                    color: values?.chat_ad_text_color || 'text',
                    filter: dark ? 'brightness(1.035)' : 'brightness(0.985)',
                  },
                  '&:focus-visible': {
                    outline: '2px solid currentColor',
                    outlineOffset: '-2px',
                  },
                }}
              >
                {ad.background_image_url && (
                  <>
                    <img
                      data-component="AdBackgroundBleed"
                      src={ad.background_image_url}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        objectPosition: 'center',
                        filter: 'blur(10px)',
                        transform: 'scale(1.12)',
                      }}
                    />
                    <img
                      data-component="AdBackgroundImage"
                      src={ad.background_image_url}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        width: adArtworkWidth,
                        maxWidth: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        objectPosition: 'center',
                        maskImage: artworkEdgeFade,
                        WebkitMaskImage: artworkEdgeFade,
                      }}
                    />
                    <Box
                      aria-hidden="true"
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        pointerEvents: 'none',
                        backgroundImage: overlay,
                      }}
                    />
                  </>
                )}
                {ad.icon_image_url && (
                  <img
                    src={ad.icon_image_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      width: 28,
                      height: 28,
                      objectFit: 'contain',
                      flexShrink: 0,
                    }}
                  />
                )}
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    position: 'relative',
                    zIndex: 1,
                    overflowWrap: 'anywhere',
                  }}
                >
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
                      position: 'relative',
                      zIndex: 1,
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
