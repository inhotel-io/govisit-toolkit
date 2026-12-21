import React from 'react';
import {Button, Flex, Text} from 'theme-ui';
import {FeedbackRating, Message} from '../helpers/types';
import {UISettings, uiText} from '../helpers/shared-ui';

const Thumb = ({down, selected}: {down: boolean; selected: boolean}) => (
  <svg
    width="17"
    height="17"
    viewBox="0 0 24 24"
    aria-hidden="true"
    style={{transform: down ? 'rotate(180deg)' : undefined}}
  >
    <path
      d="M7 9.5L13.5 3c1.4.3 2 1.1 2 2.3L14 9h6a2 2 0 0 1 1.9 2.5l-2.6 7.2A2 2 0 0 1 17.4 20H7V9.5zm-5 0h3V20H2z"
      fill={selected ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const MessageFeedback = ({
  message,
  onFeedback,
  ui,
}: {
  message: Message;
  onFeedback: (id: string, rating: FeedbackRating) => void;
  ui?: UISettings;
}) => (
  <Flex
    sx={{alignItems: 'center', flexWrap: 'wrap', gap: 1}}
    data-message-feedback="true"
    aria-busy={!!message.feedbackPending}
  >
    {(['THUMBS_UP', 'THUMBS_DOWN'] as FeedbackRating[]).map((rating) => {
      const down = rating === 'THUMBS_DOWN';
      const selected = message.feedbackRating === rating;
      return (
        <Button
          key={rating}
          variant="unstyled"
          type="button"
          aria-label={uiText(
            ui,
            down
              ? 'message_feedback_negative_text'
              : 'message_feedback_positive_text',
            down ? 'Thumbs down' : 'Thumbs up'
          )}
          aria-pressed={selected}
          disabled={!!message.feedbackRating || !!message.feedbackPending}
          onClick={() => onFeedback(message.id, rating)}
          sx={{
            color: 'inherit',
            bg: 'transparent',
            border: 0,
            p: 0,
            width: '24px',
            height: '24px',
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            opacity: selected ? 1 : 0.6,
            cursor:
              message.feedbackRating || message.feedbackPending
                ? 'default'
                : 'pointer',
            '&:hover:not(:disabled)': {opacity: 1, bg: 'transparent'},
            '&:focus-visible': {outline: '2px solid currentColor'},
          }}
        >
          <Thumb down={down} selected={selected} />
        </Button>
      );
    })}
    {message.feedbackError && (
      <Text role="status" sx={{fontSize: '11px'}}>
        {uiText(
          ui,
          'message_feedback_failed_text',
          'Feedback could not be sent. Try again.'
        )}
      </Text>
    )}
  </Flex>
);

export default MessageFeedback;
