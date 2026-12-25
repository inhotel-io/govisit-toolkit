import React from 'react';
import ChatMarkdown from './ChatMarkdown';
import {Prism as SyntaxHighlighter} from 'react-syntax-highlighter';
import {oneLight} from 'react-syntax-highlighter/dist/cjs/styles/prism';
import {Box, Flex, Image, ThemeUIStyleObject} from 'theme-ui';
import {Attachment} from '../helpers/types';
import CustomEmoji from './CustomEmoji';

// The richer Floating Chat bubble adds the existing emoji and syntax
// highlighting behavior to the shared lightweight Markdown renderer.
function renderMarkdownText(text: string) {
  return <CustomEmoji text={text} className="message-text" />;
}

function renderMarkdownCode(text: string, language: string) {
  return (
    <SyntaxHighlighter language={language} style={oneLight} PreTag="div"
      customStyle={{margin: '8px 0', padding: '12px', borderRadius: 6, fontSize: 13, lineHeight: 1.45}}
      codeTagProps={{style: {fontFamily: 'inherit'}}}>
      {text}
    </SyntaxHighlighter>
  );
}

const ChatMessageAttachment = ({
  attachment,
  interactive,
}: {
  attachment: Attachment;
  interactive: boolean;
}) => {
  const {
    id,
    filename,
    file_url: fileUrl,
    content_type: contentType,
  } = attachment;
  const isImageFile = contentType.indexOf('image') !== -1;
  if (!interactive) return <Box mb={1}>{filename}</Box>;

  return (
    <Box key={id} mb={1}>
      <a
        href={fileUrl}
        style={{
          textDecoration: 'underline',
        }}
        target="_blank"
        rel="noopener noreferrer"
      >
        {isImageFile && false ? (
          <Box>
            <Image alt={filename} src={fileUrl} />
          </Box>
        ) : (
          filename
        )}
      </a>
    </Box>
  );
};

// The shape of a bubble: what a message is drawn in and, in `QuickReplies`,
// what the guest can send with one click.
export const bubbleShape = {
  px: '14px',
  py: 2,
  borderRadius: '16px',
  fontSize: '16px',
  maxWidth: '80%',
};

type ChatMessageBodyProps = {
  className?: string;
  content: string;
  sx?: object;
  attachments?: Array<Attachment>;
  timestamp?: React.ReactNode;
  feedback?: React.ReactNode;
  interactiveLinks?: boolean;
  tail?: boolean;
};

const ChatMessageBody = ({
  className,
  content,
  sx,
  attachments = [],
  timestamp,
  feedback,
  interactiveLinks = true,
  tail,
}: ChatMessageBodyProps) => {
  const parsedSx: ThemeUIStyleObject = {
    ...bubbleShape,
    position: 'relative',
    ...(tail
      ? {
          borderBottomLeftRadius: 0,
          '::before': {
            content: '""',
            position: 'absolute',
            left: '-8px',
            bottom: 0,
            width: 24,
            height: 14,
            backgroundColor: 'inherit',
            clipPath: 'polygon(100% 0, 100% 100%, 0 100%)',
          },
        }
      : {}),
    p: {mb: 0},
    ul: {my: 2},
    ol: {my: 2},
    blockquote: {
      px: 2,
      borderLeft: '3px solid',
      mb: 0,
    },
    ...sx,
  };

  return (
    <Box sx={parsedSx} data-chat-bubble="true">
      <ChatMarkdown content={content} className={className} interactiveLinks={interactiveLinks}
        renderText={renderMarkdownText} renderCode={renderMarkdownCode} />
      {attachments && attachments.length > 0 && (
        <Box mt={2} className={`Text--markdown ${className || ''}`}>
          {attachments.map((attachment) => {
            return (
              <ChatMessageAttachment
                key={attachment.id}
                attachment={attachment}
                interactive={interactiveLinks}
              />
            );
          })}
        </Box>
      )}
      {(timestamp || feedback) && (
        <Flex
          data-chat-meta="true"
          sx={{
            alignItems: 'center',
            justifyContent: feedback
              ? timestamp
                ? 'space-between'
                : 'flex-start'
              : 'flex-end',
            mt: 1,
          }}
        >
          {feedback}
          {timestamp}
        </Flex>
      )}
    </Box>
  );
};

export default ChatMessageBody;
