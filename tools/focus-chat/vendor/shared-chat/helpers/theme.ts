import tinycolor from 'tinycolor2';
import type {Theme} from 'theme-ui';
import type {UISettings} from './shared-ui';

// GoVisit brand token: blue-600.
export const GOVISIT_BLUE_600 = '#465ea4';
// GoVisit blue-700/800/900, neutral-040, blue-200 and green-300.
export const GOVISIT_DARK_PALETTE = {
  primary: '#34457a',
  surface: '#232f52',
  background: '#111627',
  text: '#f0f0f0',
  mutedText: '#bfc8e4',
  success: '#a1d3ba',
};

type ThemeSettings = {primary?: string; ui?: UISettings};

// Whether dark text reads on this colour. A bubble of a colour the look sets is
// written on in whichever of the two reads.
export const isLightColor = (color: string): boolean =>
  tinycolor(color).isLight();

// The guest's bubble: the colour the look sets, else the accent colour, written
// on in whichever of white and dark reads. White on the accent colour, as ever.
export const guestBubbleColors = (bubbleColor?: string | null) => {
  const isDark = !bubbleColor || !isLightColor(bubbleColor);
  return {
    isDark,
    sx: {color: isDark ? 'background' : 'text', bg: bubbleColor || 'primary'},
  };
};

export const getThemeConfig = (settings: ThemeSettings) => {
  const dark = settings.ui?.mode === 'dark';
  const baseColor = tinycolor(settings.primary);
  const base = baseColor.isValid()
    ? baseColor
    : tinycolor(dark ? GOVISIT_DARK_PALETTE.primary : GOVISIT_BLUE_600);
  const overrides = {
    primary: settings.ui?.values.chat_accent_color || base.toString(),
    light: base.lighten().toString(),
    dark: base.darken().toString(),
  };

  const values = settings.ui?.values || {};

  return {
    config: {useRootStyles: false, useCustomProperties: false},
    space: [0, 4, 8, 16, 32, 64, 128, 256, 512],
    fonts: {
      body:
        values.chat_font_family ||
        '-apple-system,BlinkMacSystemFont,"Segoe UI","Roboto","Oxygen","Ubuntu","Cantarell","Fira Sans","Droid Sans","Helvetica Neue",sans-serif;',
      heading:
        values.chat_font_family ||
        '-apple-system,BlinkMacSystemFont,"Segoe UI","Roboto","Oxygen","Ubuntu","Cantarell","Fira Sans","Droid Sans","Helvetica Neue",sans-serif;',
      monospace: '"Roboto Mono", monospace',
    },
    fontSizes: [12, 14, 16, 20, 24, 32, 48, 64, 96],
    fontWeights: {
      body: 400,
      heading: 600,
      bold: 600,
    },
    lineHeights: {
      body: 1.5,
      heading: 1.125,
    },
    colors: {
      text:
        values.chat_body_text_color ||
        (dark ? GOVISIT_DARK_PALETTE.text : '#141414'),
      background:
        values.chat_body_background_color ||
        (dark ? GOVISIT_DARK_PALETTE.background : '#fff'),
      primary: overrides.primary,
      darker: overrides.dark,
      lighter: overrides.light,
      secondary: '#722ed1',
      green: '#52c41a',
      successText: dark ? GOVISIT_DARK_PALETTE.success : '#397959',
      red: '#ff4d4f',
      muted: dark ? GOVISIT_DARK_PALETTE.surface : '#f0f0f0',
      mutedButton: dark ? GOVISIT_DARK_PALETTE.primary : '#ebebeb',
      gray: dark ? GOVISIT_DARK_PALETTE.mutedText : 'rgba(0, 0, 0, 0.45)',
      // TODO: come up with better names!
      input: dark ? GOVISIT_DARK_PALETTE.text : 'rgba(0, 0, 0, 0.65)',
      offset: 'rgba(255, 255, 255, 0.8)',
    },
    text: {
      default: {
        color: 'text',
        fontSize: 2,
      },
      caps: {
        textTransform: 'uppercase',
        letterSpacing: '0.2em',
      },
      heading: {
        fontFamily: 'heading',
        fontWeight: 'heading',
        lineHeight: 'heading',
      },
    },
    buttons: {
      primary: {
        cursor: 'pointer',
        outline: 0,
        transition: '0.2s',
        '&:hover': {
          background: overrides.light,
          borderColor: overrides.light,
        },
        '&:active': {
          background: overrides.dark,
          borderColor: overrides.dark,
        },
      },
      // What the guest can send with one click. `QuickReplies` gives it the
      // shape and colours of the guest's bubble; this is the rest of it.
      bubble: {
        fontFamily: 'inherit',
        textAlign: 'left',
        whiteSpace: 'pre-wrap',
        cursor: 'pointer',
        transition: 'filter 0.2s',
        '&:hover': {filter: 'brightness(0.92)'},
        '&:active': {filter: 'brightness(0.85)'},
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'text',
          outlineOffset: '2px',
        },
      },
      link: {
        cursor: 'pointer',
        outline: 0,
        transition: '0.2s',
        backgroundColor: 'background',
        '&:hover': {
          backgroundColor: 'offset',
          borderColor: 'offset',
        },
        '&:active': {
          backgroundColor: 'offset',
          borderColor: 'offset',
        },
      },
    },
    styles: {
      root: {
        fontFamily: 'body',
        lineHeight: 'body',
        fontWeight: 'body',
        fontSize: 2,
      },
      h1: {
        color: 'text',
        fontFamily: 'heading',
        lineHeight: 'heading',
        fontWeight: 'heading',
        fontSize: 5,
      },
      h2: {
        color: 'text',
        fontFamily: 'heading',
        lineHeight: 'heading',
        fontWeight: 'heading',
        fontSize: 4,
      },
      h3: {
        color: 'text',
        fontFamily: 'heading',
        lineHeight: 'heading',
        fontWeight: 'heading',
        fontSize: 3,
      },
      h4: {
        color: 'text',
        fontFamily: 'heading',
        lineHeight: 'heading',
        fontWeight: 'heading',
        fontSize: 2,
      },
      h5: {
        color: 'text',
        fontFamily: 'heading',
        lineHeight: 'heading',
        fontWeight: 'heading',
        fontSize: 1,
      },
      h6: {
        color: 'text',
        fontFamily: 'heading',
        lineHeight: 'heading',
        fontWeight: 'heading',
        fontSize: 0,
      },
      p: {
        color: 'text',
        fontFamily: 'body',
        fontWeight: 'body',
        lineHeight: 'body',
      },
      a: {
        color: 'primary',
        userSelect: 'none',
        '&:hover': {
          color: overrides.light,
        },
        '&:active': {
          color: overrides.dark,
        },
      },
      pre: {
        fontFamily: 'monospace',
        overflowX: 'auto',
        code: {
          color: 'inherit',
        },
      },
      code: {
        fontFamily: 'monospace',
        fontSize: 'inherit',
      },
      table: {
        width: '100%',
        borderCollapse: 'separate',
        borderSpacing: 0,
      },
      th: {
        textAlign: 'left',
        borderBottomStyle: 'solid',
      },
      td: {
        textAlign: 'left',
        borderBottomStyle: 'solid',
      },
      img: {
        maxWidth: '100%',
      },
      input: {
        transparent: {
          border: 'none',
          boxShadow: 'none',
          resize: 'none',
          outline: 0,
          '&:hover': {
            border: 'none',
            boxShadow: 'none',
            resize: 'none',
            outline: 0,
          },
          '&:active': {
            border: 'none',
            boxShadow: 'none',
            resize: 'none',
            outline: 0,
          },
          '&:focus': {
            border: 'none',
            boxShadow: 'none',
            resize: 'none',
            outline: 0,
          },
          '&:disabled': {
            opacity: 0.8,
            cursor: 'not-allowed',
          },
        },
      },
      WidgetContainer: {
        margin: 0,
        zIndex: 2147483000,
        position: 'fixed',
        bottom: 100,
        right: 20,
        width: 450,
        maxWidth: ['90%', '450px'],
        minHeight: 250,
        maxHeight: ['60%', '704px'],
        boxShadow: 'rgba(0, 0, 0, 0.16) 0px 5px 40px',
        height: 'calc(100% - 120px)',
        borderRadius: 16,
        overflow: 'hidden',
      },
      WidgetToggleContainer: {
        position: 'fixed',
        zIndex: 2147483003,
        bottom: '20px',
        right: '20px',
      },
      WidgetToggle: {
        outline: 'none',
        border: 'none',
        userSelect: 'none',
        cursor: 'pointer',
        width: '60px',
        height: '60px',
        borderRadius: '50%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
      },
    },
  } satisfies Theme;
};

export default getThemeConfig;
