import React, {useEffect, useState} from 'react';
import {Box, Flex, Image, Button} from 'theme-ui';
import BotIcon from './BotIcon';
import {User} from '../helpers/types';
import {AVATAR_LOAD_TIMEOUT_MS} from '../helpers/agent-card';

const SenderAvatar = ({
  name,
  user,
  isBot,
  avatarURL,
  isAvatarLoading,
  size = 32,
  rounded = true,
}: {
  name: string;
  user?: User;
  isBot?: boolean;
  avatarURL?: string | null;
  isAvatarLoading?: boolean;
  size?: number;
  rounded?: boolean;
}) => {
  const url =
    avatarURL === null ? null : avatarURL || (user && user.profile_photo_url);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [timedOutUrl, setTimedOutUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!url || isAvatarLoading || loadedUrl === url || timedOutUrl === url)
      return;
    const timer = setTimeout(() => setTimedOutUrl(url), AVATAR_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [url, isAvatarLoading, loadedUrl, timedOutUrl]);

  const shape = {
    height: size + 'px',
    width: size + 'px',
    flexShrink: 0,
    alignSelf: 'flex-end',
    borderRadius: rounded ? '50%' : 0,
  };
  if (isAvatarLoading) {
    return (
      <Box mr={2} sx={shape} data-avatar-state="loading" aria-hidden="true" />
    );
  }
  if (url && timedOutUrl !== url) {
    return (
      <Image
        mr={2}
        src={url}
        alt={name}
        data-avatar-state={loadedUrl === url ? 'ready' : 'loading'}
        onLoad={() => setLoadedUrl(url)}
        sx={{
          ...shape,
          objectFit: 'cover',
          objectPosition: 'top',
          opacity: loadedUrl === url ? 1 : 0,
        }}
      />
    );
  }
  return (
    <Flex
      mr={2}
      role="img"
      aria-label={name}
      data-avatar-state="fallback"
      sx={{
        ...shape,
        bg: isBot ? 'lighter' : 'primary',
        justifyContent: 'center',
        alignItems: 'center',
        color: '#fff',
      }}
    >
      <BotIcon
        fill="background"
        height={Math.min(48, size / 2)}
        width={Math.min(48, size / 2)}
      />
    </Flex>
  );
};

export const AvatarToggle = ({
  children,
  onClick,
  expanded,
  label,
  alignSelf = 'flex-end',
  tabIndex,
}: {
  children: React.ReactNode;
  onClick: () => void;
  expanded: boolean;
  label: string;
  alignSelf?: 'center' | 'flex-end';
  tabIndex?: number;
}) => (
  <Button
    type="button"
    onClick={onClick}
    tabIndex={tabIndex}
    aria-label={label}
    aria-expanded={expanded}
    aria-controls={expanded ? 'assistantSidebar' : undefined}
    sx={{
      background: 'transparent',
      padding: 0,
      border: 0,
      color: 'inherit',
      flexShrink: 0,
      alignSelf,
      marginInlineEnd: '8px',
      borderRadius: '50%',
      cursor: 'pointer',
      display: 'inline-flex',
      transition: 'transform 0.18s ease',
      '& > *': {margin: 0},
      '&:hover': {background: 'transparent', transform: 'scale(1.1)'},
      '&:focus-visible': {
        outline: '2px solid currentColor',
        outlineOffset: '2px',
      },
      '@media (prefers-reduced-motion: reduce)': {transition: 'none'},
    }}
  >
    {children}
  </Button>
);

export default SenderAvatar;
