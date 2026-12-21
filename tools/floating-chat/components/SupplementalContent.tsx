import React from 'react';
import {Box, Button, Flex, Link, Text} from 'theme-ui';
import {UISettings, uiText} from '../helpers/shared-ui';

const rotationInterval = 8000;

// Offers are native links. The carousel never opens a destination itself.
const SupplementalContent = ({ui}: {ui?: UISettings}) => {
  const offers = ui?.offers || [];
  const values = ui?.values;
  const dark = ui?.mode === 'dark';
  const [index, setIndex] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);
  const multiple = offers.length > 1;
  const active = index % (offers.length || 1);

  React.useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  React.useEffect(() => {
    if (!multiple || paused || hovered || focused || reducedMotion) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % offers.length),
      rotationInterval
    );
    return () => window.clearInterval(timer);
  }, [multiple, offers.length, paused, hovered, focused, reducedMotion]);

  if (!offers.length) return null;

  const controlColor =
    values?.offer_label_color || (dark ? '#b3bfd0' : '#596576');
  return (
    <Box
      data-component="Offers"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setFocused(false);
      }}
      sx={{
        flexShrink: 0,
        bg: values?.offers_background_color || (dark ? '#202a38' : '#f1f4f5'),
        px: 3,
        py: 2,
        fontSize: 1,
      }}
    >
      <Box sx={{display: 'grid'}}>
        {offers.map((offer, i) => {
          const visible = active === i;
          return (
            <Link
              key={offer.code}
              href={offer.target_url}
              title={offer.tooltip_text || offer.text}
              target="_blank"
              rel="sponsored noopener noreferrer"
              aria-hidden={!visible}
              tabIndex={visible ? 0 : -1}
              sx={{
                gridArea: '1 / 1',
                opacity: visible ? 1 : 0,
                pointerEvents: visible ? 'auto' : 'none',
                transition: reducedMotion ? 'none' : 'opacity 0.35s ease',
                color: values?.offer_text_color || 'text',
                bg:
                  values?.offer_background_color || (dark ? '#2b3749' : '#fff'),
                backgroundImage: values?.offer_background_gradient,
                textDecoration: 'none',
                p: 2,
                border: '1px solid',
                borderColor:
                  values?.offer_border_color || (dark ? '#42516a' : '#dbe3e9'),
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                minWidth: 0,
                '&:hover, &:focus-visible': {borderColor: controlColor},
              }}
            >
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
                  sx={{fontSize: '11px', color: controlColor, display: 'block'}}
                >
                  {offer.disclosure_text ||
                    uiText(ui, 'offer_label_text', 'Offer')}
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
                  {offer.text}
                </Text>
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
            </Link>
          );
        })}
      </Box>
      {multiple && (
        <Flex sx={{justifyContent: 'center', alignItems: 'center', mt: 1}}>
          {offers.map((offer, i) => (
            <Button
              key={offer.code}
              type="button"
              aria-label={uiText(
                ui,
                'offer_position_text',
                'Offer {current} of {total}',
                {
                  current: String(i + 1),
                  total: String(offers.length),
                }
              )}
              aria-pressed={active === i}
              onClick={() => setIndex(i)}
              sx={{
                bg: 'transparent',
                color: controlColor,
                p: 1,
                width: 24,
                height: 20,
                display: 'grid',
                placeItems: 'center',
                '&:hover, &:focus': {bg: 'transparent'},
                '&:focus-visible': {outline: '2px solid currentColor'},
              }}
            >
              <Box
                as="span"
                sx={{
                  width: active === i ? 12 : 6,
                  height: 6,
                  borderRadius: 4,
                  bg: 'currentColor',
                  opacity: active === i ? 1 : 0.45,
                  transition: reducedMotion ? 'none' : 'width 0.25s',
                }}
              />
            </Button>
          ))}
          {!reducedMotion && (
            <Button
              type="button"
              aria-label={
                paused
                  ? uiText(ui, 'offers_resume_text', 'Resume offers')
                  : uiText(ui, 'offers_pause_text', 'Pause offers')
              }
              onClick={() => setPaused((current) => !current)}
              sx={{
                bg: 'transparent',
                color: controlColor,
                p: 1,
                width: 24,
                height: 20,
                lineHeight: 1,
                fontSize: '12px',
                '&:hover, &:focus': {bg: 'transparent'},
                '&:focus-visible': {outline: '2px solid currentColor'},
              }}
            >
              <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
            </Button>
          )}
        </Flex>
      )}
    </Box>
  );
};

export default SupplementalContent;
