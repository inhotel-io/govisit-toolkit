import React, {useEffect, useState} from 'react';
import {Box, Flex, Image} from 'theme-ui';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import BotIcon from './BotIcon';
import ChatMessageBody from './ChatMessageBody';
import {Message, User} from '../helpers/types';
import styles from './ChatMessage.module.css';
import {AVATAR_LOAD_TIMEOUT_MS} from '../helpers/agent-card';
import {guestBubbleColors, isLightColor} from '../helpers/theme';
import {UISettings, uiText, uiStyle} from '../helpers/shared-ui';

dayjs.extend(utc);

const formatRelativeTime = (date: dayjs.Dayjs, locale?: string) => {
  const localDate = date.local();
  const now = dayjs();
  const diff = now.diff(localDate, 'hour');
  const isSameDay = now.isSame(localDate, 'day');

  if (locale) {
    try {
      return new Intl.DateTimeFormat(
        locale,
        diff < 24 && isSameDay
          ? {hour: 'numeric', minute: '2-digit'}
          : {weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'}
      ).format(localDate.toDate());
    } catch (_) {}
  }
  if (diff < 24 && isSameDay) {
    return localDate.format('hh:mm A');
  } else {
    return localDate.format('ddd MM/DD/YY');
  }
};

const getAgentIdentifier = (user?: User) => {
  if (!user) {
    return 'Agent';
  }

  const {display_name, full_name, email} = user;
  const [username] = email.split('@');

  return display_name || full_name || username || 'Agent';
};

const SenderAvatar = ({
  name,
  user,
  isBot,
  avatarURL,
  isAvatarLoading,
}: {
  name: string;
  user?: User;
  isBot?: boolean;
  avatarURL?: string | null;
  isAvatarLoading?: boolean;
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

  const size = {
    height: 32,
    width: 32,
    flexShrink: 0,
    alignSelf: 'flex-end',
    borderRadius: '50%',
  };
  if (isAvatarLoading) {
    return (
      <Box mr={2} sx={size} data-avatar-state="loading" aria-hidden="true" />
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
          ...size,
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
        ...size,
        bg: isBot ? 'lighter' : 'primary',
        justifyContent: 'center',
        alignItems: 'center',
        color: '#fff',
      }}
    >
      <BotIcon fill="background" height={16} width={16} />
    </Flex>
  );
};

type Props = {
  message: Message;
  ui?: UISettings;
  isMe?: boolean;
  isLastInGroup?: boolean;
  companyName?: string;
  shouldDisplayTimestamp?: boolean;
  shouldShowLoader?: boolean;
  loader?: React.ReactNode;
  avatarURL?: string | null;
  isAvatarLoading?: boolean;
  // What the look gives the message list. Left out, the chat's own values.
  assistantBubbleColor?: string;
  guestBubbleColor?: string | null;
  hasAvatar?: boolean;
  onRetryMessage?: (id: string) => void;
  canRetry?: boolean;
};

const ChatMessage = ({
  message,
  ui,
  isMe,
  companyName,
  isLastInGroup,
  shouldDisplayTimestamp,
  shouldShowLoader,
  loader,
  avatarURL,
  isAvatarLoading,
  assistantBubbleColor = 'rgb(245, 245, 245)',
  guestBubbleColor,
  hasAvatar = true,
  onRetryMessage,
  canRetry = false,
}: Props) => {
  const {
    body,
    created_at,
    user,
    type,
    attachments = [],
    deliveryStatus,
  } = message;
  const created = created_at ? dayjs.utc(created_at) : null;
  const timestamp = created ? formatRelativeTime(created, ui?.locale) : null;
  const values = ui?.values;
  const generalStyle = uiStyle(values, {
    message_font_size: 'fontSize',
    message_border_radius: 'borderRadius',
    message_padding: 'padding',
  });
  const assistantStyle = uiStyle(values, {
    assistant_message_text_color: 'color',
    assistant_message_background_gradient: 'backgroundImage',
  });
  const guestStyle = uiStyle(values, {
    user_message_text_color: 'color',
    user_message_background_gradient: 'backgroundImage',
  });
  // White on the accent colour and dark on the grey, as ever. On a colour the
  // look sets, the text and the time are whichever of the two reads.
  const guestBubble = guestBubbleColors(guestBubbleColor);
  const isGuestBubbleDark = guestBubble.isDark;
  const isAssistantBubbleDark = !isLightColor(assistantBubbleColor);
  // The styles know the time's colour on the chat's own two bubbles. `data-on`
  // names the bubble only where the look makes it the other kind.
  const timeOn = isMe
    ? isGuestBubbleDark
      ? undefined
      : 'light'
    : isAssistantBubbleDark
    ? 'dark'
    : undefined;
  const timestampNode = shouldDisplayTimestamp ? (
    <time
      className={styles.timestamp}
      data-mine={isMe || undefined}
      data-on={timeOn}
      dateTime={created ? created.toISOString() : undefined}
    >
      {isMe
        ? timestamp
          ? uiText(ui, 'message_sent_text', `Sent ${timestamp}`, {timestamp})
          : uiText(ui, 'message_sending_text', 'Sending...')
        : timestamp}
    </time>
  ) : null;
  const isBot = type === 'bot';
  const defaultBotName = companyName || 'Bot';
  const identifer = isBot ? defaultBotName : getAgentIdentifier(user);
  const deliveryNode =
    isMe && deliveryStatus ? (
      <Flex data-message-delivery={deliveryStatus} className={styles.delivery}>
        <span role="status">
          {deliveryStatus === 'sending'
            ? uiText(ui, 'message_sending_text', 'Sending…')
            : uiText(ui, 'message_failed_text', 'Not delivered')}
        </span>
        {deliveryStatus === 'failed' && onRetryMessage && (
          <button
            type="button"
            className={styles.retry}
            disabled={!canRetry}
            onClick={() => onRetryMessage(message.id)}
          >
            {uiText(ui, 'message_retry_text', 'Retry')}
          </button>
        )}
      </Flex>
    ) : null;

  if (isMe) {
    return (
      <Box pr={0} pl={4} pb={isLastInGroup ? 3 : 2}>
        <Flex sx={{justifyContent: 'flex-end'}}>
          <ChatMessageBody
            className={
              !values?.user_message_text_color && isGuestBubbleDark
                ? 'Text--white'
                : undefined
            }
            sx={{
              ...guestBubble.sx,
              ...(ui?.mode === 'dark'
                ? {color: isGuestBubbleDark ? '#fff' : '#141414'}
                : {}),
              ...generalStyle,
              ...guestStyle,
              whiteSpace: 'pre-wrap',
            }}
            content={body}
            attachments={attachments}
            timestamp={deliveryNode || timestampNode}
          />
        </Flex>
      </Box>
    );
  }

  const isDarkBubble = isAssistantBubbleDark;

  return (
    <Box pr={4} pl={0} pb={isLastInGroup ? 3 : 2}>
      <Flex sx={{justifyContent: 'flex-start', alignItems: 'flex-end'}}>
        {hasAvatar && (
          <SenderAvatar
            name={identifer}
            user={user}
            isBot={isBot}
            avatarURL={avatarURL}
            isAvatarLoading={isAvatarLoading}
          />
        )}
        {!shouldShowLoader && (
          <ChatMessageBody
            className={
              !values?.assistant_message_text_color && isDarkBubble
                ? 'Text--white'
                : undefined
            }
            sx={{
              color: isDarkBubble ? 'background' : 'text',
              bg: assistantBubbleColor,
              ...(ui?.mode === 'dark'
                ? {color: isDarkBubble ? '#fff' : '#141414'}
                : {}),
              ...generalStyle,
              ...assistantStyle,
              whiteSpace: 'pre-wrap',
            }}
            content={body}
            attachments={attachments}
            timestamp={timestampNode}
            tail
          />
        )}

        {loader}
      </Flex>
    </Box>
  );
};

export const PopupChatMessage = ({
  message,
  avatarURL,
  isAvatarLoading,
}: Props) => {
  const {body, user, type} = message;
  const isBot = type === 'bot';
  const identifer = isBot ? 'Bot' : getAgentIdentifier(user);

  return (
    <Box pr={0} pl={0} pb={2}>
      <Flex
        sx={{
          justifyContent: 'flex-start',
          alignItems: 'flex-end',
          width: '100%',
        }}
      >
        <SenderAvatar
          name={identifer}
          user={user}
          isBot={isBot}
          avatarURL={avatarURL}
          isAvatarLoading={isAvatarLoading}
        />

        <ChatMessageBody
          sx={{
            px: 3,
            py: 3,
            color: 'text',
            bg: 'background',
            whiteSpace: 'pre-wrap',
            flex: 1,
            border: '1px solid rgb(245, 245, 245)',
            boxShadow: 'rgba(35, 47, 53, 0.09) 0px 2px 8px 0px',
            maxWidth: '84%',
          }}
          content={body}
        />
      </Flex>
    </Box>
  );
};

export default ChatMessage;
