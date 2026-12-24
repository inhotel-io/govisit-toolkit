import React from 'react';
import {Box, Input, Textarea, Flex, Heading} from 'theme-ui';
import {ContactFormAppearance} from '../helpers/appearance';
import {UISettings, uiStyle} from '../helpers/shared-ui';

type Props = {
  handleChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  handleSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  firstName: string;
  lastName: string;
  email: string;
  message: string;
  clickedSubmit: boolean;
  readOnly: boolean;
  // What the look gives the form: its heading and the fields it has.
  form: ContactFormAppearance;
  ui?: UISettings;
};

const ContactForm = ({
  handleChange,
  firstName,
  lastName,
  email,
  message,
  clickedSubmit,
  readOnly,
  form,
  ui,
}: Props) => {
  // A field is marked once the guest tries to send the form without what it
  // requires.
  const isMissing = (
    field: ContactFormAppearance['email'],
    value: string
  ): boolean => !!field && field.isRequired && !value?.trim() && clickedSubmit;

  const values = ui?.values;
  const fieldStyle = {
    borderStyle: 'solid',
    borderRadius: '16px',
    bg: 'white',
    borderWidth: '2px',
    ...uiStyle(values, {
      chat_input_border_radius: 'borderRadius',
      chat_input_border_width: 'borderWidth',
      chat_input_font_size: 'fontSize',
    }),
    ...(values?.chat_input_border_color && !values.chat_input_border_width
      ? {borderWidth: '1px'}
      : {}),
    ...(values?.chat_input_message_placeholder_color
      ? {'&::placeholder': {color: values.chat_input_message_placeholder_color}}
      : {}),
  };
  const fieldColors = {
    ...uiStyle(values, {
      chat_input_background_color: 'backgroundColor',
      chat_input_text_color: 'color',
    }),
    ...(values?.chat_contact_form_input_background_color
      ? {backgroundColor: values.chat_contact_form_input_background_color}
      : {}),
  };
  const borderColor = (missing: boolean) =>
    missing ? 'red' : values?.chat_input_border_color || 'transparent';

  return (
    <Box
      as="form"
      data-component="ContactForm"
      style={{'--floating-chat-contact-focus-color': values?.chat_accent_color} as React.CSSProperties}
      // The form is sent by the button under it, never by the browser: a form
      // with one single-line field would be submitted on Enter, to the chat's
      // own address with what the guest wrote in it.
      onSubmit={(event: React.FormEvent) => event.preventDefault()}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100%',
        width: '100%',
      }}
    >
      <Heading
        mt={3}
        mb={3}
        sx={{
          fontFamily: 'body',
          color: values?.chat_body_text_color || 'rgba(148, 148, 156, 1.0)',
          fontWeight: values?.chat_body_text_color ? 500 : 400,
          fontSize: '18px',
        }}
      >
        {form.title}
      </Heading>
      {/* Each field below is a `FormField` of the form: one the look leaves
          out is not drawn. */}
      {(form.firstName || form.lastName) && (
        <Flex
          sx={{
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {form.firstName && (
            <Input
              className="on-focus"
          style={fieldColors}
              name="firstName"
              id="firstName"
              mb={3}
              mr={form.lastName ? 3 : 0}
              px="12px"
              py="4px"
              sx={{
                ...fieldStyle,
                borderColor: borderColor(isMissing(form.firstName, firstName)),
              }}
              value={firstName}
              placeholder={form.firstName.label}
              aria-label={form.firstName.label}
              readOnly={readOnly}
              onChange={handleChange}
            />
          )}

          {form.lastName && (
            <Input
              className="on-focus"
          style={fieldColors}
              sx={{
                ...fieldStyle,
                borderColor: borderColor(isMissing(form.lastName, lastName)),
              }}
              px="12px"
              py="4px"
              name="lastName"
              id="lastName"
              mb={3}
              value={lastName}
              placeholder={form.lastName.label}
              aria-label={form.lastName.label}
              readOnly={readOnly}
              onChange={handleChange}
            />
          )}
        </Flex>
      )}

      {form.email && (
        <Input
          className="on-focus"
          style={fieldColors}
          sx={{
            ...fieldStyle,
            borderColor: borderColor(isMissing(form.email, email)),
          }}
          px="12px"
          py="4px"
          name="email"
          id="email"
          mb={3}
          type="email"
          value={email}
          placeholder={form.email.label}
          aria-label={form.email.label}
          readOnly={readOnly}
          onChange={handleChange}
        />
      )}

      {form.message && (
        <Box
          mb={3}
          sx={{position: 'relative', display: 'flex', flex: '1 0 40px'}}
        >
          <Textarea
            className="on-focus"
          style={fieldColors}
            sx={{
              ...fieldStyle,
              borderColor: borderColor(isMissing(form.message, message)),
              resize: 'none',
            }}
            px="12px"
            py="4px"
            name="message"
            id="message"
            rows={1}
            mb={0}
            value={message}
            placeholder={form.message.label}
            aria-label={form.message.label}
            readOnly={readOnly}
            onChange={handleChange}
          />
        </Box>
      )}
    </Box>
  );
};

export default ContactForm;
