import React, {useEffect, useRef, useState} from 'react';
import {Box, Button, Flex} from 'theme-ui';
import SendIcon from './SendIcon';
import MailIcon from './MailIcon';
import PhoneIcon from './PhoneIcon';
import DiscardIcon from './DiscardIcon';
import Tippy from '@tippyjs/react';
import {Instance} from 'tippy.js';
import {FadeLoader} from 'react-spinners';
import {ContactAppearance} from '../helpers/appearance';
import {copyContactText} from '../helpers/clipboard';
import {UISettings, uiStyle} from '../helpers/shared-ui';

// Where the hint of the phone, or of the e-mail, stands: before the first
// copy, after one, or just after a copy that worked or failed.
type CopyHint = 'first' | 'again' | 'copied' | 'failed';

const CopyableContact = ({
  value,
  look,
  truncate = false,
}: {
  value: string;
  look: ContactAppearance;
  truncate?: boolean;
}) => {
  const [hint, setHint] = useState<CopyHint>('first');
  const tooltip = useRef<Instance>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const attempt = useRef(0);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      attempt.current++;
    },
    []
  );

  const handleCopy = async () => {
    const currentAttempt = ++attempt.current;
    clearTimeout(timer.current);
    const copied = await copyContactText(value);
    if (currentAttempt !== attempt.current || !tooltip.current) return;

    setHint(copied ? 'copied' : 'failed');
    tooltip.current.show();
    timer.current = setTimeout(() => {
      if (tooltip.current) tooltip.current.hide();
      setHint('again');
    }, 1000);
  };

  return (
    <Tippy
      content={
        {
          first: look.firstCopyHint,
          again: look.copyHint,
          copied: look.copiedNote,
          failed: look.copyFailedNote,
        }[hint]
      }
      onCreate={(instance) => {
        tooltip.current = instance;
      }}
      onDestroy={() => {
        tooltip.current = null;
      }}
      hideOnClick={false}
      duration={[300, 0]}
    >
      <Button
        variant="unstyled"
        type="button"
        sx={{
          display: 'block',
          maxWidth: '100%',
          padding: 0,
          border: 0,
          borderRadius: 0,
          background: 'transparent',
          color: 'inherit',
          font: 'inherit',
          textAlign: 'left',
          cursor: 'pointer',
          ...(truncate && {
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }),
        }}
        onClick={handleCopy}
      >
        {value}
      </Button>
    </Tippy>
  );
};

const ChatFooterEmail = ({
  onClickMailIcon,
  isMailIconClicked,
  handleSubmitCF,
  isSubmittedCF,
  hotelEmail,
  hotelPhone,
  shouldShowContactForm,
  isLoading,
  statusMessageCF,
  dividerColor,
  look,
  ui,
}: {
  onClickMailIcon: () => void;
  isMailIconClicked: boolean;
  handleSubmitCF: () => void;
  isSubmittedCF: boolean;
  hotelEmail: string;
  hotelPhone: string;
  shouldShowContactForm: boolean;
  isLoading: boolean;
  statusMessageCF: string;
  dividerColor: string;
  // What the look gives the contact line: its hints, and the words of its
  // form when it has one.
  look: ContactAppearance;
  ui?: UISettings;
}) => {
  const {form} = look;
  const isPhoneShown = !!hotelPhone?.trim();
  const values = ui?.values;

  return (
    <Box sx={{}}>
      {isMailIconClicked && (
        <Box>
          <Flex
            data-component="ContactFormActions"
            sx={{
              alignItems: 'center',
              justifyContent: 'space-between',
              flexDirection: 'row',
              minHeight: '54px',
            }}
            py={2}
            mt={'2px'}
          >
            <Box
              mr={2}
              sx={{flex: '0 0 auto', display: 'flex', alignItems: 'center'}}
            >
              <Tippy
                content={form ? form.discardHint : ''}
                interactive={true}
                interactiveBorder={20}
                delay={100}
              >
                <Button
                  variant="unstyled"
                  type="button"
                  aria-label={form?.discardLabel}
                  disabled={isLoading}
                  onClick={onClickMailIcon}
                  sx={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    borderRadius: '50%',
                    height: '36px',
                    width: '36px',
                    padding: 0,
                    border: 0,
                    bg:
                      values?.chat_contact_form_discard_button_background_color ||
                      'mutedButton',
                    color: 'text',
                    cursor: 'pointer',
                    transition: 'filter 0.2s',
                    '&:hover:not(:disabled)': {filter: 'brightness(0.92)'},
                    '&:focus-visible': {outline: '2px solid currentColor'},
                    '&:disabled': {opacity: 0.6, cursor: 'default'},
                  }}
                >
                  <DiscardIcon fill="currentColor" />
                </Button>
              </Tippy>
              {!isSubmittedCF && (
                <Box
                  sx={{
                    display: 'flex',
                    color:
                      values?.chat_body_text_color ||
                      'rgba(148, 148, 156, 1.0)',
                    marginLeft: '8px',
                  }}
                >
                  {form && form.discardLabel}
                </Box>
              )}
            </Box>

            {isSubmittedCF ? (
              <Box
                role="status"
                sx={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: '14px',
                  color: 'successText',
                  textAlign: 'center',
                  overflowWrap: 'anywhere',
                }}
              >
                {statusMessageCF || (form && form.confirmation)}
              </Box>
            ) : (
              <Box sx={{display: 'flex', alignItems: 'center', mb: '2px'}}>
                {!isLoading && (
                  <Box
                    sx={{
                      display: 'flex',
                      color:
                        values?.chat_body_text_color ||
                        'rgba(148, 148, 156, 1.0)',
                      marginRight: '8px',
                    }}
                  >
                    {form && form.sendLabel}
                  </Box>
                )}
                {isLoading && (
                  <Box
                    sx={{
                      display: 'flex',
                      color:
                        values?.chat_body_text_color ||
                        'rgba(148, 148, 156, 1.0)',
                      marginRight: '8px',
                    }}
                  >
                    {form && form.sendingLabel}
                  </Box>
                )}
                <Tippy
                  content={form ? form.sendHint : ''}
                  interactive={true}
                  interactiveBorder={20}
                  delay={100}
                >
                  <Button
                    type="button"
                    aria-label={
                      isLoading ? form?.sendingLabel : form?.sendLabel
                    }
                    disabled={isLoading}
                    onClick={handleSubmitCF}
                    sx={{
                      display: 'flex',
                      position: 'relative',
                      justifyContent: 'center',
                      alignItems: 'center',
                      borderRadius: '50%',
                      height: '36px',
                      width: '36px',
                      padding: '2px',
                      borderWidth: '2px',
                      ml: 'auto',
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
                    }}
                  >
                    {!isLoading && (
                      <SendIcon
                        fill={
                          values?.chat_send_button_icon_color || 'background'
                        }
                      />
                    )}
                    {isLoading && (
                      <div
                        style={{
                          position: 'absolute', // Use absolute positioning within the button
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          display: 'flex',
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        <FadeLoader
                          color="background"
                          height="6px"
                          width="4px"
                          margin={-5}
                          cssOverride={{
                            marginTop: '16px',
                            marginLeft: '8px',
                          }}
                        />
                      </div>
                    )}
                  </Button>
                </Tippy>
              </Box>
            )}
          </Flex>
          {!isSubmittedCF && statusMessageCF && (
            <Box
              role="alert"
              sx={{
                fontSize: '14px',
                color: '#a52222',
                textAlign: 'center',
                pb: 2,
                overflowWrap: 'anywhere',
              }}
            >
              {statusMessageCF}
            </Box>
          )}
        </Box>
      )}

      <Flex
        p={0}
        sx={{
          color: 'tertiary',
          flex: 1,
          fontSize: '14px',
          alignItems: 'center',
        }}
      >
        <Flex
          sx={{
            flex: 1,
            alignItems: 'stretch',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            columnGap: isPhoneShown ? '12px' : 0,
            borderTop: isMailIconClicked ? `1px solid ${dividerColor}` : '',
            minHeight: '40px',
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexShrink: 0,
              maxWidth: '100%',
              minHeight: isPhoneShown ? '40px' : 0,
              '& > svg': {flexShrink: 0},
            }}
          >
            {isPhoneShown && <PhoneIcon />}
            {isPhoneShown && (
              <Box
                p={1}
                pr={0}
                sx={{
                  mr: 0,
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                  fontSize: '14px',
                }}
              >
                <CopyableContact value={hotelPhone} look={look} />
              </Box>
            )}
          </Box>
          {(hotelEmail || shouldShowContactForm) && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                minWidth: 0,
                minHeight: '40px',
                flex: hotelEmail
                  ? shouldShowContactForm
                    ? '1 1 72px'
                    : '1 1 36px'
                  : '1 1 28px',
              }}
            >
              <Box
                sx={{
                  minWidth: 0,
                  mr: 2,
                  fontSize: '14px',
                }}
              >
                {hotelEmail && (
                  <CopyableContact value={hotelEmail} look={look} truncate />
                )}
              </Box>
              {shouldShowContactForm && (
                <Tippy
                  content={form ? form.openHint : ''}
                  disabled={!form}
                  delay={300}
                >
                  <Button
                    variant="unstyled"
                    type="button"
                    aria-label={form?.openHint}
                    data-contact-form-control="true"
                    onClick={onClickMailIcon}
                    sx={{
                      cursor: 'pointer',
                      flexShrink: 0,
                      visibility: isMailIconClicked ? 'hidden' : 'visible',
                      bg: 'transparent',
                      color: 'gray',
                      width: '32px',
                      height: '32px',
                      border: 0,
                      borderRadius: '50%',
                      display: 'grid',
                      placeItems: 'center',
                      p: 0,
                      lineHeight: 0,
                      '& > svg': {transition: 'transform 0.2s'},
                      '&:hover > svg': {transform: 'scale(1.1)'},
                      '&:focus-visible': {outline: '2px solid currentColor'},
                      '@media (prefers-reduced-motion: reduce)': {
                        '& > svg': {transition: 'none'},
                      },
                    }}
                  >
                    <MailIcon />
                  </Button>
                </Tippy>
              )}
            </Box>
          )}
        </Flex>
      </Flex>
    </Box>
  );
};

export default ChatFooterEmail;
