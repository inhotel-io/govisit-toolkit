import React from 'react';
import {Button} from 'theme-ui';
import SendIcon from './SendIcon';

type IconProps = {iconWidth?: number; iconHeight?: number; iconFill?: string};
type NativeProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {native: true};
type ThemedProps = Omit<React.ComponentProps<typeof Button>, 'children'> & {native?: false};

// The shared chat send control. A product may supply its existing CSS classes
// to a native button or its Theme UI variant; the icon always comes from the
// same canonical implementation.
export default function SendButton(props: IconProps & (NativeProps | ThemedProps)) {
  const {native, iconWidth, iconHeight, iconFill, ...buttonProps} = props;
  const icon = <SendIcon width={iconWidth} height={iconHeight} fill={iconFill} />;
  return native
    ? <button {...(buttonProps as NativeProps)}>{icon}</button>
    : <Button {...(buttonProps as ThemedProps)}>{icon}</Button>;
}
