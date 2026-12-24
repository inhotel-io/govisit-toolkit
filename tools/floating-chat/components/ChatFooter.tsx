import React from 'react';
import {Box, Button, Flex, Input} from 'theme-ui';
import ResizableTextArea from './ResizableTextArea';
import SendIcon from './SendIcon';
import {Message} from '../helpers/types';
import {UISettings, uiStyle, uiText} from '../helpers/shared-ui';

const ChatFooter = ({
  placeholder,
  ui,
  emailInputPlaceholder,
  isSending,
  shouldRequireEmail,
  message,
  email,
  onMessageChange,
  onEmailChange,
  onSendMessage,
}: {
  placeholder?: string;
  ui?: UISettings;
  emailInputPlaceholder?: string;
  isSending: boolean;
  shouldRequireEmail?: boolean;
  message: string;
  email: string;
  onMessageChange: (message: string) => void;
  onEmailChange: (email: string) => void;
  onSendMessage: (message: Partial<Message>, email?: string) => Promise<void>;
}) => {
  const messageInput = React.useRef(null);
  const values = ui?.values;
  const hasInputBorder = !!(
    values?.chat_input_border_width || values?.chat_input_border_color
  );
  const inputBorderWidth = values?.chat_input_border_width || '1px';

  const hasValidEmail = email && email.length > 5 && email.indexOf('@') !== -1;
  const isComposerDisabled =
    isSending || (shouldRequireEmail && !hasValidEmail);
  const canSend = !isComposerDisabled && message.trim().length > 0;

  const handleMessageChange = (e: React.ChangeEvent<HTMLTextAreaElement>) =>
    onMessageChange(e.target.value);

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    onEmailChange(e.target.value);

  const handleSetEmail = (e?: React.FormEvent<HTMLFormElement>) => {
    e && e.preventDefault();

    if (messageInput.current) {
      messageInput.current.focus();
    }
  };

  const handleSendMessage = (e?: React.FormEvent<HTMLFormElement>) => {
    e && e.preventDefault();
    if (!canSend) return;
    onSendMessage({body: message}, email);
  };

  const handleKeyDown = (e: any) => {
    const {key, shiftKey} = e;

    if (!shiftKey && key === 'Enter') {
      handleSendMessage(e);
    }
  };

  return (
    <Box>
      <form onSubmit={handleSetEmail}>
        {shouldRequireEmail && (
          <Box py={1}>
            <Input
              sx={{variant: 'styles.input.transparent'}}
              placeholder={emailInputPlaceholder}
              value={email}
              onChange={handleEmailChange}
            />
          </Box>
        )}
      </form>

      <form onSubmit={handleSendMessage}>
        <Flex
          data-component="ComposerInputRow"
          sx={{alignItems: 'center'}}
          py="10px"
        >
          <Box mr={2} sx={{flex: 1}}>
            <ResizableTextArea
              sx={{
                variant: 'styles.input.transparent',
                fontFamily: 'body',
                color: ui?.mode === 'dark' ? 'text' : 'black',
                ...uiStyle(values, {
                  chat_input_text_color: 'color',
                  chat_input_background_color: 'backgroundColor',
                  chat_input_font_size: 'fontSize',
                  chat_input_message_padding: 'padding',
                  chat_input_border_color: 'borderColor',
                  chat_input_border_width: 'borderWidth',
                  chat_input_border_radius: 'borderRadius',
                }),
                ...(hasInputBorder
                  ? {
                      borderStyle: 'solid',
                      borderWidth: inputBorderWidth,
                      borderColor:
                        values.chat_input_border_color || 'currentColor',
                      '&:hover, &:focus, &:active': {
                        borderStyle: 'solid',
                        borderWidth: inputBorderWidth,
                        borderColor:
                          values.chat_input_border_color || 'currentColor',
                      },
                    }
                  : {}),
                ...(values?.chat_input_message_placeholder_color
                  ? {
                      '&::placeholder': {
                        color: values.chat_input_message_placeholder_color,
                      },
                    }
                  : {}),
              }}
              ref={messageInput}
              className={hasInputBorder ? undefined : 'TextArea--transparent'}
              placeholder={placeholder}
              minRows={1}
              maxRows={4}
              autoFocus
              value={message}
              disabled={isComposerDisabled}
              onKeyDown={handleKeyDown}
              onChange={handleMessageChange}
            />
          </Box>

          <Flex>
            <Button
              variant="primary"
              type="submit"
              aria-label={uiText(
                ui,
                'send_message_button_text',
                'Send message'
              )}
              disabled={!canSend}
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: '50%',
                height: '36px',
                width: '36px',
                padding: 0,
                ...uiStyle(values, {
                  chat_send_button_background_color: 'backgroundColor',
                  chat_send_button_background_gradient: 'backgroundImage',
                }),
                ...(values?.chat_send_button_hover_background_color
                  ? {
                      '&:hover': {
                        backgroundColor:
                          values.chat_send_button_hover_background_color,
                        backgroundImage: 'none',
                      },
                    }
                  : {}),
                '&:disabled, &:disabled:hover, &:disabled:active': {
                  bg:
                    values?.chat_send_button_disabled_background_color ||
                    'mutedButton',
                  backgroundImage: 'none',
                  cursor: 'default',
                },
              }}
            >
              <SendIcon
                width={16}
                height={16}
                fill={values?.chat_send_button_icon_color || '#fff'}
              />
            </Button>
          </Flex>
        </Flex>
      </form>
    </Box>
  );
};

export default ChatFooter;
