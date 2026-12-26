import React from 'react';
import {Button, Flex} from 'theme-ui';
import {motion} from 'framer-motion';
import {bubbleShape} from './ChatMessageBody';
import {QuickReply} from '../helpers/types';
import {UISettings, uiStyle} from '../helpers/shared-ui';

type Props = {
  replies: Array<QuickReply>;
  onSelect: (reply: QuickReply) => void;
  // The component of the UI's library the replies are, when they are one.
  component?: string;
  // The colour the look gives the guest's messages, when it gives one.
  guestBubbleColor?: string | null;
  ui?: UISettings;
  animateReplies?: boolean;
};

// Suggested actions use an outline so they are distinct from sent messages.
const QuickReplies = ({
  replies,
  onSelect,
  component,
  guestBubbleColor,
  ui,
  animateReplies = true,
}: Props) => {
  if (!replies || !replies.length) {
    return null;
  }
  const colors = {
    ...uiStyle(ui?.values, {
      chat_message_border_radius: 'borderRadius',
      chat_message_font_size: 'fontSize',
      chat_message_padding: 'padding',
    }),
    backgroundColor: 'transparent',
    color: ui?.values.chat_body_text_color || 'text',
    border: '1px solid',
    borderColor: guestBubbleColor || 'primary',
  };

  return (
    <Flex pb={5} data-component={component} sx={{flexDirection: 'column'}}>
      {replies.map((reply) => {
        const {text, action} = reply;

        return (
          <motion.div
            key={action}
            initial={animateReplies ? {opacity: 0, x: -2} : false}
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
