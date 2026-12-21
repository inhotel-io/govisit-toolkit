import React from 'react';
import {Button, Flex} from 'theme-ui';
import {motion} from 'framer-motion';
import {bubbleShape} from './ChatMessageBody';
import {QuickReply} from '../helpers/types';
import {guestBubbleColors} from '../helpers/theme';
import {UISettings, uiStyle} from '../helpers/shared-ui';

type Props = {
  replies: Array<QuickReply>;
  onSelect: (reply: QuickReply) => void;
  // The component of the UI's library the replies are, when they are one.
  component?: string;
  // The colour the look gives the guest's messages, when it gives one.
  guestBubbleColor?: string | null;
  ui?: UISettings;
};

// What the guest can send with one click. A click makes each the guest's own
// message, so each is drawn as that message is.
const QuickReplies = ({
  replies,
  onSelect,
  component,
  guestBubbleColor,
  ui,
}: Props) => {
  if (!replies || !replies.length) {
    return null;
  }
  const bubble = guestBubbleColors(guestBubbleColor);
  const colors = {
    ...bubble.sx,
    ...(ui?.mode === 'dark' ? {color: bubble.isDark ? '#fff' : '#141414'} : {}),
    ...uiStyle(ui?.values, {
      user_message_text_color: 'color',
      user_message_background_gradient: 'backgroundImage',
      message_border_radius: 'borderRadius',
      message_font_size: 'fontSize',
      message_padding: 'padding',
    }),
  };

  return (
    <Flex pb={5} data-component={component} sx={{flexDirection: 'column'}}>
      {replies.map((reply) => {
        const {text, action} = reply;

        return (
          <motion.div
            key={action}
            initial={{opacity: 0, x: -2}}
            animate={{opacity: 1, x: 0}}
            transition={{duration: 0.2, ease: 'easeIn'}}
          >
            <Flex pl={4} mb={2} sx={{justifyContent: 'flex-end'}}>
              {/* The theme's `bubble` button: the chat's type, a pointer, a
                  darker hover and press, and a ring for the keyboard. */}
              <Button
                type="button"
                variant="bubble"
                onClick={() => onSelect(reply)}
                sx={{...bubbleShape, ...colors}}
              >
                {text}
              </Button>
            </Flex>
          </motion.div>
        );
      })}
    </Flex>
  );
};

export default QuickReplies;
