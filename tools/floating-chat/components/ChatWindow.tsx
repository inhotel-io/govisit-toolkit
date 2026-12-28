import React from 'react';
import tinycolor from 'tinycolor2';
import {Box, Button, Flex, Image, Link, Text} from 'theme-ui';
import CloseIcon from './CloseIcon';

import {streamMessage} from '../helpers/a2a-client';
import {
  getChatHistory,
  saveChatHistory,
  getSessionId,
  getContextId,
  setContextId,
  StoredMessage,
} from '../helpers/storage';

// Local helper functions (A2A mode)
const isCustomerMessage = (msg: any): boolean => {
  return !!(msg?.customer_id || msg?.type === 'customer');
};

const isAgentMessage = (msg: any): boolean => {
  return !!(msg?.user_id || msg?.type === 'agent' || msg?.type === 'bot');
};
import ChatHeader, {HeaderPanel} from './ChatHeader';
import ChatMessages from './ChatMessages';
import ChatFooter from './ChatFooter';
import {shorten, setupPostMessageHandlers, newId} from '../helpers/utils';
import {
  Message,
  FeedbackRating,
  CustomerMetadata,
  WidgetSettings,
  QuickReply,
} from '../helpers/types';
import Logger from '../helpers/logger';
import {
  fetchAgentAvatar,
  AVATAR_LOAD_TIMEOUT_MS,
  webAddress,
  primaryAgentContacts,
  AgentContactDetail,
} from '../helpers/agent-card';
import {
  Appearance,
  FormFieldAppearance,
  settingsAppearance,
} from '../helpers/appearance';
import {
  agentEndpoint,
  isTrustedParentMessage,
  isValidAssistantProfileId,
} from '../helpers/embed-security';
import {
  isWindowHidden,
  addVisibilityEventListener,
} from '../helpers/visibility';
import analytics from '../helpers/analytics';
import UnreadMessages from './UnreadMessages';
import ContactForm from './ContactForm';
import ChatFooterEmail from './ChatFooterEmail';
import SupplementalContent from './SupplementalContent';
import ChatInformation, {AssistantDetails} from './ChatInformation';
import {UISettings, uiText, uiStyle} from '../helpers/shared-ui';
import {uiConfig} from '../shared-ui/configuration';

// How long the chat waits for the page to say it took the contact form.
const CONTACT_TIMEOUT_MS = 60000;
const CONTACT_SEND_ERROR = 'Your message could not be sent. Please try again.';

function agentCardDiscovery(ui: UISettings | undefined) {
  const marker = '[[govisit_place_link]]';
  const message = uiText(
    ui,
    'agent_card_discovery_text',
    'You can find it in your {govisit_place_link} AI Business Profile > Overview > AI agents.',
    {govisit_place_link: marker}
  );
  const sections = message
    .split(marker)
    .flatMap((part) => part.split('{govisit_place_link}'));
  const label = uiText(ui, 'agent_card_place_link_text', 'GoVisit Place’s');
  const link = (
    <Link
      href="https://govisit.ai/en/places"
      target="_blank"
      rel="noopener noreferrer"
      sx={{
        color: 'text',
        textDecoration: 'underline',
        '&:hover': {color: 'text', textDecoration: 'underline'},
      }}
    >
      {label}
    </Link>
  );
  return (
    <>
      {sections[0]}
      {sections.length === 1 ? (
        <> {link}</>
      ) : (
        sections.slice(1).map((section, index) => (
          <React.Fragment key={index}>
            {link}
            {section}
          </React.Fragment>
        ))
      )}
    </>
  );
}

// Any agent that is not inHotel's, as its card describes it.
export type CardAgent = {
  cardUrl: string;
  // Where messages go: null when the card did not answer, or named no
  // address the chat may call.
  endpoint: string | null;
  streaming: boolean;
  iconUrl: string | null;
  // Whether the card is still being read.
  isReading: boolean;
};

type Props = {
  // An inHotel assistant's ID. It stands in front of `agent`.
  inboxId?: string;
  locale?: string;
  configuredAvatar?: string;
  assistantDetails?: AssistantDetails;
  onReadAssistantDetails?: () => void;
  browserStorageMode?: string;
  supportedLocales?: string[];
  onSelectLocale?: (locale: string) => void;
  // Any other agent, by its card.
  agent?: CardAgent | null;
  requiresAgentCard?: boolean;
  previewContact?: boolean;
  // Whether the page takes the contact form itself, for a card's chat.
  hasContactHandler?: boolean;
  // The questions the chat offers before the guest writes.
  suggestions?: string[];
  title?: string;
  subtitle?: string;
  greeting?: string;
  newMessagePlaceholder?: string;
  emailInputPlaceholder?: string;
  newMessagesNotificationText?: string;
  shouldRequireEmail?: boolean;
  isMobile?: boolean;
  customer?: CustomerMetadata;
  companyName?: string;
  agentAvailableText?: string;
  agentUnavailableText?: string;
  showAgentAvailability?: boolean;
  disableAnalyticsTracking?: boolean;
  isCloseable?: boolean;
  debug?: boolean;
  version?: string;
  ts?: string;
  primaryColor?: string;
  position?: string;
  shouldShowContactForm?: boolean;
  hotelPhone?: string;
  hotelEmail?: string;
  cardContactDetails?: AgentContactDetail[];
  avatarURL?: string;
  parentOrigin?: string | null;
  assistantRemount?: boolean;
  // What the chat looks like: its blocks and their values. Left out, it is
  // the look the flat settings above describe.
  appearance?: Appearance;
  // Whether the assistant's appearance profile is still being read. Until
  // that is over, the greeting the launcher may show above its button is not
  // known.
  isAppearancePending?: boolean;
  isInitialPresentationPending?: boolean;
};

type State = {
  messages: Array<Message>;
  conversationId: string | null;
  availableAgents: Array<any>;
  settings: WidgetSettings;
  isSending: boolean;
  draftMessage: string;
  draftEmail: string;
  isOpen: boolean;
  isTransitioning: boolean;
  shouldDisplayNotifications: boolean;
  popUpInitialMessage?: boolean;
  shouldDisplayBranding: boolean;
  isMailIconClicked: boolean;
  headerPanel: HeaderPanel;
  isContactFormSubmitted: boolean;
  firstName: string;
  lastName: string;
  email: string;
  message: string;
  clickedSubmit: boolean;
  isLoading: boolean;
  statusMessageCF: string | {key: string; fallback: string};
  shouldShowMessageLoading: boolean;
  avatarURL: string;
  agentCardAvatarURL: string | null | undefined;
  isAvatarLoading: boolean;
  initialPresentationReady: boolean;
};

class ChatWindow extends React.Component<Props, State> {
  scrollToEl: any = null;
  avatarRequest: AbortController | null = null;
  messageRequest: AbortController | null = null;
  avatarTimeout: ReturnType<typeof setTimeout> | null = null;
  pane: HTMLElement | null = null;
  private surfaceColor: string | null = null;
  cancelPresentationWait: (() => void) | null = null;
  subscriptions: Array<() => void> = [];
  logger: Logger;
  // The greeting the conversation was last opened with, and whether it was
  // an appearance profile's.
  shownGreeting: string | undefined = undefined;
  shownFromConfiguration = false;
  // A2A mode - no legacy SDK instance
  contactTimeout: ReturnType<typeof setTimeout> | null = null;
  contactRequest: AbortController | null = null;
  // Whether the page has the contact form and has not yet said what came of
  // it.
  contactRequestId: string | null = null;
  private memoryContextId: string | null = null;
  private usesBrowserStorage = () => this.props.browserStorageMode !== 'memory';

  constructor(props: Props) {
    super(props);

    const {debug: debugModeEnabled, disableAnalyticsTracking = false} = props;

    this.logger = new Logger(debugModeEnabled);

    if (!disableAnalyticsTracking) {
      this.logger.debug('Initializing analytics...');
      // Just initializes Sentry for error monitoring if available
      analytics.init();
    } else {
      this.logger.debug('Analytics disabled.');
    }
    console.log('Here is the position from Frontend: ' + this.props.position);
    const win = window as any;
    const doc = (document || win.document) as any;

    // A2A mode - no legacy initialization needed
    // Messages and session will be loaded from localStorage in componentDidMount

    this.subscriptions = [
      setupPostMessageHandlers(win, this.postMessageHandlers),
      addVisibilityEventListener(doc, this.handleVisibilityChange),
    ];

    this.state = {
      messages: [],
      availableAgents: [],
      settings: {} as WidgetSettings,
      conversationId: null,
      isSending: false,
      draftMessage: '',
      draftEmail: '',
      isOpen: false,
      isTransitioning: false,
      shouldDisplayNotifications: false,
      popUpInitialMessage: false,
      shouldDisplayBranding: false,
      isMailIconClicked: false,
      headerPanel: null,
      isContactFormSubmitted: false,
      firstName: null,
      lastName: null,
      email: null,
      message: null,
      clickedSubmit: false,
      isLoading: false,
      statusMessageCF: '',
      shouldShowMessageLoading: false,
      avatarURL: props.avatarURL,
      agentCardAvatarURL: undefined,
      isAvatarLoading: true,
      initialPresentationReady: false,
    };
  }

  async componentDidMount() {
    // A2A mode - restore history from localStorage
    // A chat with no agent it may talk to still opens with its greeting; it
    // has no history.
    const key = this.conversationKey();
    const greeting = this.greetingText();
    this.shownGreeting = greeting;
    this.shownFromConfiguration = this.hasConfiguredGreeting();
    if (key || this.props.inboxId) {
      const savedHistory =
        key && this.usesBrowserStorage() ? getChatHistory(key) : [];
      const savedSessionId = !this.usesBrowserStorage()
        ? newId('session')
        : key
        ? getSessionId(key)
        : null;

      // Convert StoredMessage to Message format
      const restoredMessages: Message[] = savedHistory.map((m, idx) => ({
        id: `restored-${idx}`,
        body: m.content,
        customer_id: m.role === 'user' ? 'customer' : undefined,
        user_id: m.role === 'assistant' ? 1 : undefined, // Use number for user_id
        created_at: m.timestamp,
        ...(typeof m.feedbackMessageId === 'string' &&
        m.feedbackMessageId.length <= 255
          ? {feedbackMessageId: m.feedbackMessageId}
          : {}),
        ...(m.feedbackRating === 'THUMBS_UP' ||
        m.feedbackRating === 'THUMBS_DOWN'
          ? {feedbackRating: m.feedbackRating}
          : {}),
        deliveryStatus:
          m.role === 'user' && m.deliveryStatus === 'failed'
            ? 'failed'
            : undefined,
        type: (m.role === 'user'
          ? 'customer'
          : m.type === 'bot' || (!m.type && idx === 0 && m.content === greeting)
          ? 'bot'
          : 'agent') as 'customer' | 'agent' | 'bot',
        // Add user object for assistant messages to preserve avatar
        user:
          m.role === 'assistant'
            ? {
                id: 1,
                email: 'assistant@inhotel.io',
                display_name: null,
                full_name: null,
                profile_photo_url: this.state.avatarURL,
              }
            : undefined,
      }));

      // Add greeting if no messages and greeting exists
      if (restoredMessages.length === 0 && greeting) {
        restoredMessages.push(this.greetingMessage(greeting));
      }

      this.setState({
        messages: restoredMessages,
        conversationId: savedSessionId,
      });
    }

    this.loadAgentAvatar();
    this.prepareInitialPresentation();
    this.emit('chat:loaded', {assistantRemount: this.props.assistantRemount});
    this.publishSurface();
    this.publishLanguage();

    if (this.isOnDeprecatedVersion()) {
      console.warn(
        'You are currently on a deprecated version of InHotel Chat.'
      );
      console.warn('Please upgrade to the latest version.');
    }
  }

  componentDidUpdate(previous: Props, previousState: State) {
    this.publishLanguage(previous);
    if (
      previous.appearance !== this.props.appearance ||
      previousState?.isMailIconClicked !== this.state.isMailIconClicked
    )
      this.publishSurface();
    if (previous.inboxId !== this.props.inboxId) {
      this.setState({
        agentCardAvatarURL: undefined,
        isAvatarLoading: true,
      });
      this.setState({headerPanel: null});
      this.loadAgentAvatar();
    }
    const followed = this.followGreeting();
    // The read of the profile is over and changed no greeting. If the
    // launcher is waiting to show one above its button and there is none, it
    // is told so now.
    if (
      previous.isAppearancePending &&
      !this.props.isAppearancePending &&
      !followed
    ) {
      this.setState(null, this.settlePreview);
    }
    this.prepareInitialPresentation();
  }

  // Give the embedding page the actual surface color for the area behind
  // translucent mobile browser controls.
  publishSurface = () => {
    if (!this.pane || typeof window.getComputedStyle !== 'function') return;
    const color = window.getComputedStyle(this.pane).backgroundColor;
    if (color && color !== this.surfaceColor) {
      this.surfaceColor = color;
      this.emit('chat:surface', {color});
    }
  };

  // Keep the first complete pane hidden while its data and visible images
  // settle. The existing request timeouts (and the image deadline here) keep
  // an unavailable resource from trapping the guest on the loading screen.
  prepareInitialPresentation = () => {
    const {
      isInitialPresentationPending,
      inboxId,
      configuredAvatar,
    } = this.props;
    if (
      isInitialPresentationPending === undefined ||
      isInitialPresentationPending ||
      (inboxId && !configuredAvatar && this.state.isAvatarLoading) ||
      this.state.initialPresentationReady ||
      !this.pane
    ) {
      this.cancelPresentationWait?.();
      return;
    }
    if (this.cancelPresentationWait) return;
    let cancelled = false;
    let frame = 0;
    let timeout: ReturnType<typeof setTimeout>;
    const finish = () => {
      if (cancelled) return;
      this.cancelPresentationWait?.();
      this.setState({initialPresentationReady: true}, () => {
        this.scrollIntoView();
        // The inert pane could not honor the composer’s autofocus while it
        // was hidden. Restore desktop focus without summoning a mobile keyboard.
        if (
          document.activeElement === document.body &&
          !window.matchMedia('(pointer: coarse), (max-width: 480px)').matches
        ) {
          this.pane
            ?.querySelector<HTMLElement>('[data-component="Composer"] textarea')
            ?.focus({preventScroll: true});
        }
      });
    };
    this.cancelPresentationWait = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      this.cancelPresentationWait = null;
    };
    timeout = setTimeout(finish, AVATAR_LOAD_TIMEOUT_MS);
    // Wait until React has committed the final greeting and look before
    // collecting the images, including the avatar and body watermark.
    frame = requestAnimationFrame(() => {
      const images = Array.from(
        this.pane?.querySelectorAll('img') || []
      ).filter(
        (image) =>
          image.getAttribute('width') !== '0' ||
          image.getAttribute('height') !== '0'
      );
      const resources = images.map((image) => image.decode());
      if (document.fonts) resources.push(document.fonts.ready.then(() => {}));
      Promise.allSettled(resources).then(() => {
        if (!cancelled) frame = requestAnimationFrame(finish);
      });
    });
  };

  // What the chat looks like. `Widget` passes the model it resolved from the
  // assistant's appearance profile; without one it is what the flat settings
  // describe.
  look = (): Appearance => {
    const {
      appearance,
      title,
      subtitle,
      greeting,
      newMessagePlaceholder,
      primaryColor,
      shouldShowContactForm,
    } = this.props;

    return (
      appearance ||
      settingsAppearance({
        title,
        subtitle,
        greeting,
        newMessagePlaceholder,
        primaryColor,
        shouldShowContactForm,
      })
    );
  };

  greetingText = (): string | undefined => {
    const {greeting} = this.look();

    return greeting ? greeting.text : undefined;
  };

  greetingMessage = (body: string): Message => ({
    id: 'greeting',
    body,
    customer_id: undefined,
    user_id: 0, // Bot user
    created_at: new Date().toISOString(),
    type: 'bot',
  });

  // The greeting is the look's. When an appearance profile arrives after the
  // chat has loaded, or changes, the greeting follows it while the guest has
  // not written. A conversation under way is left as it is, and so is a
  // greeting that changes in the settings alone, as it always was.
  // Whether the conversation was asked to follow a greeting that changed.
  hasConfiguredGreeting = (): boolean => {
    const look = this.look();
    return (
      look.source === 'profile' || look.ui?.values.greeting_text !== undefined
    );
  };

  followGreeting = (): boolean => {
    const greeting = this.greetingText();
    const fromConfiguration = this.hasConfiguredGreeting();
    const follows =
      greeting !== this.shownGreeting &&
      (fromConfiguration || this.shownFromConfiguration);
    this.shownGreeting = greeting;
    this.shownFromConfiguration = fromConfiguration;
    if (!follows) return false;

    this.setState(({messages}) => {
      const isUntouched =
        messages.length === 0 ||
        (messages.length === 1 && messages[0].id === 'greeting');

      return isUntouched
        ? {messages: greeting ? [this.greetingMessage(greeting)] : []}
        : null;
    }, this.settlePreview);
    return true;
  };

  // The key of this conversation in the browser: the inHotel ID, or the
  // agent's card. Null when the chat has no agent it may talk to.
  conversationKey = (): string | null => {
    const {inboxId, agent} = this.props;
    if (inboxId) return isValidAssistantProfileId(inboxId) ? inboxId : null;
    return agent && webAddress(agent.cardUrl) ? `card:${agent.cardUrl}` : null;
  };

  // Where messages go: an inHotel agent at its fixed address, any other at
  // the address its card names. Null when there is none: then nothing is
  // sent, and no history leaves the browser.
  agentAddress = (): string | null => {
    const {inboxId, agent} = this.props;
    if (inboxId)
      return isValidAssistantProfileId(inboxId) ? agentEndpoint(inboxId) : null;
    return agent ? webAddress(agent.endpoint) : null;
  };

  loadAgentAvatar = () => {
    // A card's chat has its picture from the card it was given.
    if (!this.props.inboxId) return;
    if (this.avatarRequest) this.avatarRequest.abort();
    if (this.avatarTimeout) clearTimeout(this.avatarTimeout);
    const controller = new AbortController();
    const profileId = this.props.inboxId || '';
    this.avatarRequest = controller;
    this.avatarTimeout = setTimeout(() => {
      if (this.avatarRequest !== controller) return;
      controller.abort();
      this.avatarTimeout = null;
      this.setState({agentCardAvatarURL: null, isAvatarLoading: false});
    }, AVATAR_LOAD_TIMEOUT_MS);
    fetchAgentAvatar(profileId, controller.signal).then((url) => {
      if (
        controller.signal.aborted ||
        this.avatarRequest !== controller ||
        this.props.inboxId !== profileId
      )
        return;
      if (this.avatarTimeout) clearTimeout(this.avatarTimeout);
      this.avatarTimeout = null;
      this.setState({agentCardAvatarURL: url, isAvatarLoading: false});
    });
  };

  componentWillUnmount() {
    this.cancelPresentationWait?.();
    if (this.messageRequest) this.messageRequest.abort();
    if (this.avatarRequest) this.avatarRequest.abort();
    if (this.avatarTimeout) clearTimeout(this.avatarTimeout);
    if (this.contactTimeout) clearTimeout(this.contactTimeout);
    if (this.contactRequest) {
      this.contactRequest.abort();
      this.contactRequest = null;
    }
    // A2A mode - no legacy SDK to disconnect
    this.subscriptions.forEach((unsubscribe) => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    });
  }

  emit = (event: string, data = {}) => {
    const payload = {...data, ts: this.props.ts};
    this.logger.debug('Sending event from iframe:', {event, payload});

    const {parentOrigin} = this.props;
    if (!parentOrigin || window.parent === window) return;
    window.parent.postMessage({event, payload}, parentOrigin);
  };

  postMessageHandlers = (msg: any) => {
    if (!isTrustedParentMessage(msg, this.props.parentOrigin, window)) return;
    const {event, payload = {}} = msg.data;
    this.logger.debug('Handling in iframe:', msg.data);

    switch (event) {
      case 'notifications:display':
        return this.handleDisplayNotifications(payload);
      case 'inhotel:toggle':
        return this.handleToggleDisplay(payload);
      case 'inhotel:plan':
        return this.handleInhotelPlan(payload);
      case 'inhotel:ping':
        return this.logger.debug('Pong!');
      case 'contact:result':
        return this.handleContactResult(payload);
      case 'chat:dismiss-header-panel':
        return this.dismissHeaderPanel();
      default:
        return null;
    }
  };

  handleDisplayNotifications = (payload: any) => {
    const {
      shouldDisplayNotifications = false,
      popUpInitialMessage = false,
    } = payload;

    return this.setState(
      {
        shouldDisplayNotifications,
        popUpInitialMessage,
      },
      this.settlePreview
    );
  };

  // The launcher may be showing the greeting above its button. When there is
  // none to show it is told so, as it is when the chat loads with nothing
  // unread; it would otherwise hold an empty frame open. While the profile is
  // still being read the greeting is not known yet, so the launcher waits.
  settlePreview = () => {
    const {shouldDisplayNotifications, popUpInitialMessage} = this.state;
    if (
      shouldDisplayNotifications &&
      popUpInitialMessage &&
      !this.props.isAppearancePending &&
      this.getUnreadMessages().length === 0
    ) {
      this.markMessagesAsSeen();
    }
  };

  scrollIntoView = () => {
    if (this.scrollToEl && this.scrollToEl.parentElement) {
      const parent = this.scrollToEl.parentElement;
      parent.scrollTop = this.scrollToEl.offsetTop - parent.offsetTop;
    }
  };

  handleVisibilityChange = (e?: any) => {
    const doc = document || (e && e.target);

    if (isWindowHidden(doc)) {
      return;
    }

    const {messages = []} = this.state;
    const shouldMarkSeen = messages.some((msg) => this.shouldMarkAsSeen(msg));

    if (shouldMarkSeen) {
      this.markMessagesAsSeen();
    }
  };

  handleInhotelPlan = (payload: any = {}) => {
    this.logger.debug('Handling subscription plan:', payload);

    const {settings = {} as WidgetSettings} = this.state;
    const plan = payload && payload.plan;
    const shouldHideBranding = settings && settings.is_branding_hidden;
    const isTeamPlan = plan && String(plan).toLowerCase() === 'team';
    const shouldDisplayBranding = !(isTeamPlan && shouldHideBranding);

    this.setState({shouldDisplayBranding});
  };

  handleToggleDisplay = (payload: any = {}) => {
    const isOpen = !!payload.isOpen;
    this.setState(
      {
        isOpen,
        isTransitioning: false,
        headerPanel: isOpen ? this.state.headerPanel : null,
      },
      () => {
        this.handleVisibilityChange();

        if (isOpen) {
          this.scrollIntoView();
        }
      }
    );
  };

  emitOpenWindow = () => {
    this.emit('inhotel:open', {});
    // This is the state where we are waiting for parent window to reply,
    // letting us know when the transition from closed to open is over
    this.setState({isTransitioning: true});
  };

  emitCloseWindow = () => {
    this.emit('inhotel:close', {});
  };

  shouldMarkAsSeen = (message: Message) => {
    const {isOpen} = this.state;
    const {seen_at: seenAt} = message;

    // If already seen or the page is not visible, don't mark as seen
    if (seenAt || isWindowHidden(document)) {
      return false;
    }

    return isAgentMessage(message) && isOpen;
  };

  markMessagesAsSeen = () => {
    this.logger.debug('Marking messages as seen!');
    this.emit('messages:seen', {});
  };

  saveMessages = (key: string, messages: Message[]) => {
    const stored: StoredMessage[] = messages.map((m) => ({
      role: isCustomerMessage(m) ? 'user' : 'assistant',
      type: m.type,
      content: m.body || '',
      timestamp: m.created_at || new Date().toISOString(),
      deliveryStatus: m.deliveryStatus === 'failed' ? 'failed' : undefined,
      ...(m.feedbackMessageId ? {feedbackMessageId: m.feedbackMessageId} : {}),
      ...(m.feedbackRating ? {feedbackRating: m.feedbackRating} : {}),
    }));
    if (this.usesBrowserStorage()) saveChatHistory(key, stored);
  };

  handleMessageFeedback = (id: string, rating: FeedbackRating) => {
    const message = this.state.messages.find((entry) => entry.id === id);
    if (
      !message ||
      isCustomerMessage(message) ||
      message.type === 'bot' ||
      !this.look().messages.hasFeedback ||
      (rating !== 'THUMBS_UP' && rating !== 'THUMBS_DOWN')
    )
      return;

    const key = this.conversationKey();
    const selection = message.feedbackRating === rating ? null : rating;
    this.setState(
      (state) => ({
        messages: state.messages.map((entry) =>
          entry.id === id
            ? {...entry, feedbackRating: selection || undefined}
            : entry
        ),
      }),
      () => {
        if (key && !this.state.isSending)
          this.saveMessages(key, this.state.messages);
        this.emit('message:feedback', {
          messageId: message.feedbackMessageId || id,
          rating: selection,
        });
      }
    );
  };

  handleRetryMessage = (id: string) => {
    const message = this.state.messages.find(
      (m) => m.id === id && m.deliveryStatus === 'failed'
    );
    if (message) return this.handleSendMessage(message, {retryId: id});
  };

  handleSendMessage = async (
    message: Partial<Message>,
    {retryId, clearDraft = false}: {retryId?: string; clearDraft?: boolean} = {}
  ) => {
    if (this.state.isSending || this.messageRequest) {
      return;
    }

    const {body = ''} = message;
    const {inboxId, agent} = this.props;
    const endpoint = this.agentAddress();
    const key = this.conversationKey();
    if (!endpoint || !key) {
      this.logger.error('Refusing to send: this chat has no agent to send to');
      return;
    }
    const {messages, conversationId} = this.state;
    const remainingMessages = retryId
      ? messages.filter((m) => m.id !== retryId)
      : messages;

    // A2A mode - send via streaming API
    const userMessage: Message = {
      id: retryId || newId('user'),
      body: body,
      customer_id: 'customer',
      user_id: null,
      created_at: new Date().toISOString(),
      type: 'customer',
      deliveryStatus: 'sending',
    };

    const updatedMessages = [...remainingMessages, userMessage];
    this.setState(
      (state) => ({
        messages: updatedMessages,
        isSending: true,
        shouldShowMessageLoading: true,
        draftMessage: clearDraft ? '' : state.draftMessage,
        draftEmail: clearDraft ? '' : state.draftEmail,
      }),
      () => this.scrollIntoView()
    );

    // Convert to A2A history format
    const a2aHistory = remainingMessages
      .filter((m) => !m.deliveryStatus)
      .map((m) => ({
        role: (isCustomerMessage(m) ? 'user' : 'assistant') as
          | 'user'
          | 'assistant',
        content: m.body || '',
        timestamp: m.created_at || new Date().toISOString(),
      }));

    // Get existing contextId for session continuity
    const existingContextId = this.usesBrowserStorage()
      ? getContextId(key)
      : this.memoryContextId;

    const controller = new AbortController();
    this.messageRequest = controller;
    const markFailed = (error: unknown) => {
      if (controller.signal.aborted) return;
      console.error('Failed to send message:', error);
      const failedMessages = this.state.messages.map((m) =>
        m.id === userMessage.id ? {...m, deliveryStatus: 'failed' as const} : m
      );
      this.setState({
        messages: failedMessages,
        isSending: false,
        shouldShowMessageLoading: false,
      });
      this.saveMessages(key, failedMessages);
    };
    try {
      await streamMessage(
        endpoint,
        {
          message: body,
          assistant_id: inboxId || '',
          session_id: conversationId || undefined,
          context_id: existingContextId || undefined, // Include contextId for session continuity
          history: a2aHistory,
          ...(uiConfig.locale(this.props.locale)
            ? {locale: uiConfig.locale(this.props.locale)}
            : {}),
        },
        // The message bubble renders the completed response.
        () => {},
        // onComplete
        (finalText, contextId, feedbackMessageId) => {
          if (controller.signal.aborted) return;
          // Store contextId for future messages
          if (contextId) {
            if (this.usesBrowserStorage()) setContextId(key, contextId);
            else this.memoryContextId = contextId;
          }

          const assistantMessage: Message = {
            id: newId('assistant'),
            ...(feedbackMessageId ? {feedbackMessageId} : {}),
            body: finalText,
            customer_id: undefined,
            user_id: 1, // Agent user (number type)
            created_at: new Date().toISOString(),
            type: 'agent',
            user: {
              id: 1,
              email: 'assistant@inhotel.io',
              display_name: null,
              full_name: null,
              profile_photo_url: this.state.avatarURL,
            },
          };

          const newMessages = [
            ...this.state.messages.map((message) =>
              message.id === userMessage.id
                ? {...message, deliveryStatus: undefined}
                : message
            ),
            assistantMessage,
          ];
          this.setState({
            messages: newMessages,
            isSending: false,
            shouldShowMessageLoading: false,
          });

          this.saveMessages(key, newMessages);

          this.emit('message:received', assistantMessage);
          this.scrollIntoView();
        },
        markFailed,
        controller.signal,
        // An inHotel agent takes the conversation so far and inHotel's own
        // metadata; any other, a plain A2A message.
        inboxId
          ? {dialect: 'inhotel'}
          : {dialect: 'a2a', streaming: !!(agent && agent.streaming)}
      );
    } catch (error) {
      markFailed(error);
    } finally {
      this.messageRequest = null;
    }
  };

  // If this is true, we don't allow the customer to send any messages
  // until they enter an email address in the chat widget.
  askForEmailUpfront = () => {
    const {customer, shouldRequireEmail} = this.props;
    const {messages = []} = this.state;

    if (!shouldRequireEmail) {
      return false;
    }

    if (customer && customer.email) {
      return false;
    }

    // TODO: figure out what this actual logic should be...
    const previouslySentMessages = messages.find((msg) =>
      isCustomerMessage(msg)
    );

    return !previouslySentMessages;
  };

  isOnDeprecatedVersion = (): boolean => {
    const {version = '1.0.0'} = this.props;
    const [major, minor, patch] = version.split('.').map((n) => Number(n) || 0);

    return major <= 1 && minor <= 1 && patch <= 2;
  };

  handleSelectQuickReply = ({text, action}: QuickReply) => {
    const replies = this.getQuickReplies(this.state.messages);
    const available = replies.length ? replies : this.suggestionReplies();
    if (
      !available.some((reply) => reply.action === action && reply.text === text)
    )
      return;
    this.handleSendMessage({
      body: text,
      metadata: {
        // TODO: what should this be called?
        reply_action: action,
      },
    });
  };

  getQuickReplies = (messages: Array<Message>): Array<QuickReply> => {
    if (!messages || messages.length === 0) {
      return [];
    }

    const message = messages[messages.length - 1];

    if (!isAgentMessage(message)) {
      return [];
    }

    const replies =
      message.quick_replies || message.metadata?.quick_replies || [];

    return replies.filter(
      (reply: any): reply is QuickReply => !!reply?.text && !!reply?.action
    );
  };

  getUnreadMessages = () => {
    const MAX_CHARS = 140;
    const {popUpInitialMessage, messages = []} = this.state;
    const [initialMessage] = messages;
    const hasOnlyBotMessage =
      messages.length === 1 &&
      initialMessage.type === 'bot' &&
      !initialMessage.seen_at;

    if (popUpInitialMessage && hasOnlyBotMessage) {
      return messages;
    }

    return messages
      .filter((msg) => {
        const {seen_at: seen, type: messageType} = msg;

        if (seen || messageType === 'bot') {
          return false;
        }

        // NB: `msg.type` doesn't come from the server, it's just a way to
        // help identify unsent messages in the frontend for now
        const isMe = isCustomerMessage(msg);

        return !isMe;
      })
      .slice(0, 2) // Only show the first 2 unread messages
      .map((msg) => {
        const {body} = msg;

        return {...msg, body: shorten(body, MAX_CHARS)};
      });
  };

  // Let the host's launcher follow the guest's choice without reloading the
  // iframe or changing the language of the surrounding website.
  publishLanguage = (previous?: Props) => {
    const ui = this.props.appearance?.ui;
    if (!ui?.languageSelected) return;
    const previousUI = previous?.appearance?.ui;
    const openLabel = uiText(ui, 'open_chat_text', 'Open chat widget');
    const closeLabel = uiText(ui, 'close_chat_text', 'Close chat widget');
    if (
      previousUI?.languageSelected &&
      previous.locale === this.props.locale &&
      uiText(previousUI, 'open_chat_text', 'Open chat widget') === openLabel &&
      uiText(previousUI, 'close_chat_text', 'Close chat widget') === closeLabel
    )
      return;
    this.emit('chat:locale', {
      locale: this.props.locale,
      openLabel,
      closeLabel,
    });
  };

  toggleHeaderPanel = (panel: HeaderPanel) => {
    const next = this.state.headerPanel === panel ? null : panel;
    this.setState({headerPanel: next});
    if (next === 'information') this.props.onReadAssistantDetails?.();
  };

  dismissHeaderPanel = () => {
    if (this.state.headerPanel) this.setState({headerPanel: null});
  };

  handleHeaderPanelOutsideClick = (event: React.MouseEvent<HTMLElement>) => {
    if (!this.state.headerPanel) return;
    const target = event.target as Element;
    // The header controls handle their own toggles, and panel contents remain interactive.
    if (
      target.closest?.(
        '#chatInformationPanel, #chatLanguagePanel, [aria-controls="chatInformationPanel"], [aria-controls="chatLanguagePanel"]'
      )
    )
      return;
    this.dismissHeaderPanel();
  };

  selectLocale = (locale: string) => {
    this.props.onSelectLocale?.(locale);
    this.setState({headerPanel: null});
  };

  handleClickMailIcon = () => {
    if (this.state.isLoading) return;
    this.setState({headerPanel: null});
    if (this.state.isMailIconClicked) {
      this.contactRequestId = null;
    }
    this.setState((state) => ({
      isMailIconClicked: !state.isMailIconClicked,
      isContactFormSubmitted: false,
      statusMessageCF: null,
      clickedSubmit: false,
      firstName: null,
      lastName: null,
      email: null,
      message: null,
    }));
  };
  // What the page said of the contact form it was given: taken, or not, in
  // its own words. An answer after the chat stopped waiting still counts.
  handleContactResult = (payload: any = {}) => {
    if (
      !this.contactRequestId ||
      (payload?.requestId && payload.requestId !== this.contactRequestId)
    )
      return;
    if (this.contactTimeout) clearTimeout(this.contactTimeout);
    this.contactTimeout = null;
    this.contactRequestId = null;
    if (payload && payload.ok === true) {
      this.setState({
        isContactFormSubmitted: true,
        isLoading: false,
        clickedSubmit: false,
        statusMessageCF: null,
      });
      return;
    }
    const said =
      payload && typeof payload.message === 'string' && payload.message.trim()
        ? payload.message.trim().slice(0, 255)
        : {key: 'contact_form_error_text', fallback: CONTACT_SEND_ERROR};
    this.setState({
      isContactFormSubmitted: false,
      isLoading: false,
      statusMessageCF: said,
    });
  };

  // The page has not answered in time: the form can be sent again.
  handleContactTimeout = () => {
    if (this.contactTimeout) clearTimeout(this.contactTimeout);
    this.contactTimeout = null;
    this.setState({
      isLoading: false,
      statusMessageCF: {
        key: 'contact_form_timeout_text',
        fallback: 'No confirmation was received. Please try again.',
      },
    });
  };

  // The card's questions, offered while the guest has not written.
  suggestionReplies = (): Array<QuickReply> => {
    const {suggestions = []} = this.props;
    const hasWritten = this.state.messages.some(
      (m) => m.type === 'customer' || !!m.customer_id
    );
    return hasWritten
      ? []
      : suggestions.map((text, index) => ({
          text,
          action: `suggestion:${index}`,
        }));
  };

  handleChangeCF = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    if (this.state.isLoading || this.state.isContactFormSubmitted) return;
    const {name, value} = e.target;
    // A timed-out request can still succeed, but only for the values it sent.
    if (this.contactRequestId && this.state[name] !== value) {
      this.contactRequestId = null;
    }
    const updatedValue: unknown = {[name]: value};
    this.setState(updatedValue as Pick<State, keyof State>);
  };

  handleSubmitCF = () => {
    // A form on its way is not sent again.
    if (this.state.isLoading || this.state.isContactFormSubmitted) return;
    this.setState({clickedSubmit: true, statusMessageCF: null});
    const contact = this.look().contact;
    const form = contact && contact.form;
    if (!form) return;
    // What the guest wrote in each field the form has. A field it does not
    // have is sent empty, and one it requires must be filled.
    const fields: Array<[FormFieldAppearance | null, string | null]> = [
      [form.firstName, this.state.firstName],
      [form.lastName, this.state.lastName],
      [form.email, this.state.email],
      [form.message, this.state.message],
    ];
    const [firstName, lastName, email, message] = fields.map(
      ([field, written]) => (field && written) || ''
    );
    if (
      fields.some(
        ([field, written]) => field && field.isRequired && !written?.trim()
      )
    ) {
      this.setState({
        statusMessageCF: {
          key: 'contact_form_required_fields_text',
          fallback: 'Please complete the required fields.',
        },
      });
      return;
    }

    if (this.props.previewContact) {
      this.setState({
        isContactFormSubmitted: true,
        isLoading: false,
        clickedSubmit: false,
        statusMessageCF: null,
      });
      return;
    }

    if (!this.props.inboxId) {
      // A card's chat: the page takes the form, when it said it would.
      if (!this.props.hasContactHandler) return;
      this.setState({
        isContactFormSubmitted: false,
        isLoading: true,
        statusMessageCF: null,
      });
      this.contactRequestId = newId('contact');
      this.emit('contact:submit', {
        firstName,
        lastName,
        email,
        message,
        requestId: this.contactRequestId,
      });
      if (this.contactTimeout) clearTimeout(this.contactTimeout);
      this.contactTimeout = setTimeout(
        this.handleContactTimeout,
        CONTACT_TIMEOUT_MS
      );
      return;
    }

    this.setState({
      isContactFormSubmitted: false,
      isLoading: true,
    });
    const controller = new AbortController();
    this.contactRequest = controller;
    this.contactTimeout = setTimeout(
      () => controller.abort(),
      CONTACT_TIMEOUT_MS
    );

    fetch('https://backend.inhotel.io/contact_form/send_email', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        firstname: firstName,
        lastname: lastName,
        email: email,
        message: message,
        inbox_id: this.props.inboxId,
      }),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error('Network response was not ok');
        }
        return response.json();
      })
      .then((data) => {
        if (this.contactRequest !== controller) return;
        // The backend uses 0 for success. Older integrations used 1.
        if (!data || ![0, '0', 1, '1'].includes(data.status)) {
          this.setState({
            isContactFormSubmitted: false,
            isLoading: false,
            statusMessageCF:
              data && typeof data.message === 'string' && data.message.trim()
                ? data.message
                : {
                    key: 'contact_form_error_text',
                    fallback: CONTACT_SEND_ERROR,
                  },
          });
          return;
        }
        this.setState({
          isContactFormSubmitted: true,
          isLoading: false,
          clickedSubmit: false,
          statusMessageCF:
            data.confirmation_sent === false
              ? {
                  key: 'contact_form_confirmation_email_failed_text',
                  fallback:
                    'Your message was sent, but we could not email you a confirmation.',
                }
              : null,
        });
      })
      .catch((error) => {
        if (this.contactRequest !== controller) return;
        console.error('Error:', error);
        this.setState({
          isContactFormSubmitted: false,
          isLoading: false,
          statusMessageCF: {
            key: 'contact_form_error_text',
            fallback: CONTACT_SEND_ERROR,
          },
        });
      })
      .finally(() => {
        if (this.contactRequest !== controller) return;
        this.contactRequest = null;
        if (this.contactTimeout) clearTimeout(this.contactTimeout);
        this.contactTimeout = null;
      });
  };

  render() {
    const {
      emailInputPlaceholder = 'Enter your email',
      agentAvailableText = "We're online right now!",
      agentUnavailableText = "We're away at the moment.",
      newMessagesNotificationText = 'View new messages',
      companyName,
      isMobile = false,
      isCloseable = true,
      showAgentAvailability = false,
      requiresAgentCard = false,
      previewContact = false,
    } = this.props;
    const {
      messages = [],
      availableAgents = [],
      isSending,
      isOpen,
      isTransitioning,
      shouldDisplayNotifications,
      shouldDisplayBranding,
    } = this.state;

    if (isTransitioning) {
      return null; // TODO: need to figure out the best way to handle this
    }

    if (!isOpen && shouldDisplayNotifications) {
      return (
        <UnreadMessages
          messages={this.getUnreadMessages()}
          newMessagesNotificationText={newMessagesNotificationText}
          isMobile={isMobile}
          onOpen={this.emitOpenWindow}
        />
      );
    }

    // FIXME: only return null for versions of the chat-widget after v1.1.0
    if (!isOpen && !this.isOnDeprecatedVersion()) {
      return null;
    }

    // Each block below is one component of the UI's library. The look lists
    // the blocks the chat has; one it leaves out is not drawn.
    const look = this.look();
    const initializing =
      this.props.isInitialPresentationPending !== undefined &&
      !this.state.initialPresentationReady;
    const ui = look.ui;
    const values = ui?.values;
    const locale = uiConfig.locale(this.props.locale) || 'en';
    const watermarkPosition = values?.chat_body_watermark_position || 'center';
    const watermarkVertical = watermarkPosition.startsWith('top')
      ? 'top'
      : watermarkPosition.startsWith('bottom')
      ? 'bottom'
      : 'center';
    const watermarkHorizontal = watermarkPosition.endsWith('left')
      ? 'left'
      : watermarkPosition.endsWith('right')
      ? 'right'
      : 'center';
    const direction = /^(ar|fa|he|ur|ps|sd|ug|yi|dv|ku-Arab)(-|$)/i.test(locale)
      ? 'rtl'
      : 'ltr';
    const shouldAskForEmail = this.askForEmailUpfront();
    const hasAvailableAgents = availableAgents.length > 0;
    const replies = this.getQuickReplies(messages);
    // An inHotel chat's form is sent to the assistant's e-mail: a profile's
    // is offered only when there is one, and from the settings the flag says
    // so already. A card's chat's form is offered only when the page takes it.
    const form = look.contact ? look.contact.form : null;
    const {inboxId, agent} = this.props;
    const contactText = (value: unknown): string =>
      typeof value === 'string' ? value.trim() : '';
    const legacyEmail = contactText(this.props.hotelEmail);
    const canSendForm =
      previewContact ||
      (inboxId
        ? look.source !== 'profile' || !!legacyEmail
        : !!this.props.hasContactHandler);
    const hasContactForm =
      (!requiresAgentCard || previewContact) &&
      !!form &&
      form.isOffered &&
      canSendForm;
    const nativeContacts = this.props.cardContactDetails;
    const inherited = primaryAgentContacts(nativeContacts, {
      phone: values?.contact_phone,
      email: values?.contact_email,
    });
    const contactPhone =
      nativeContacts !== undefined
        ? inherited.phone
        : contactText(look.contact?.phone) ||
          contactText(this.props.hotelPhone) ||
          inherited.phone;
    const contactEmail =
      nativeContacts !== undefined
        ? inherited.email
        : contactText(look.contact?.email) || legacyEmail || inherited.email;
    const hasContactLine =
      (!requiresAgentCard || previewContact) &&
      !!look.contact &&
      !!(contactPhone || contactEmail || hasContactForm);
    const status = this.state.statusMessageCF;
    const contactStatus =
      typeof status === 'string' || !status
        ? (status as string | null)
        : uiText(ui, status.key, status.fallback);
    const contactBackground =
      values?.chat_contact_background_color ||
      (ui?.mode === 'dark' ? 'muted' : 'rgb(239, 239, 239)');
    const contactTint = tinycolor(contactBackground);
    const darkContactBackground = contactTint.isValid()
      ? contactTint.isDark()
      : ui?.mode === 'dark';
    // The translucent divider blends with the actual contact background.
    const contactDividerColor = darkContactBackground
      ? 'rgba(255, 255, 255, 0.1)'
      : 'rgba(0, 0, 0, 0.1)';
    const isFormOpen = this.state.isMailIconClicked && hasContactForm;
    const hasComposer = !isFormOpen && !requiresAgentCard && !!look.composer;
    const offered = replies.length ? [] : this.suggestionReplies();
    // A profile lists the branding or leaves it out, whether it is the
    // assistant's own or one the page gives itself. For a chat drawn from its
    // settings the subscription plan decides, as it always has.
    const hasBranding =
      !!look.branding && (look.source === 'profile' || shouldDisplayBranding);

    const assistantDetails = this.props.assistantDetails;
    const assistantAvatarURL =
      this.props.configuredAvatar ||
      (inboxId || !agent ? this.state.agentCardAvatarURL : agent.iconUrl);
    const assistantAvatarLoading =
      !this.props.configuredAvatar &&
      (inboxId || !agent ? this.state.isAvatarLoading : agent.isReading);
    const information =
      assistantDetails ||
      hasBranding ||
      values?.about_place_url ||
      values?.privacy_policy_url ? (
        <ChatInformation
          details={assistantDetails}
          avatarURL={assistantAvatarURL}
          branding={hasBranding ? look.branding : undefined}
          ui={ui}
        />
      ) : null;

    return (
      <Box
        id="widgetContainer"
        onClickCapture={this.handleHeaderPanelOutsideClick}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          if (this.state.headerPanel) {
            this.dismissHeaderPanel();
          } else if (isCloseable) {
            event.preventDefault();
            this.emitCloseWindow();
          }
        }}
        lang={locale}
        dir={direction}
        data-color-scheme={ui?.mode || 'light'}
        sx={{
          height: '100%',
          width: '100%',
          overflow: 'hidden',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          position: 'fixed',
          inset: 0,
          bg: 'background',
          '@media (pointer: coarse)': {
            '& input, & textarea': {
              fontSize: `max(16px, ${
                values?.chat_input_font_size || '16px'
              }) !important`,
            },
          },
        }}
        style={
          {
            ...uiStyle(values, {
              chat_font_family: 'fontFamily',
            }),
            colorScheme: ui?.mode || 'light',
            '--floating-chat-selection-background':
              values?.chat_selection_background_color,
            '--floating-chat-selection-text': values?.chat_selection_text_color,
          } as React.CSSProperties
        }
      >
        {initializing && (
          <Box
            data-component="InitialLoading"
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              color: 'gray',
            }}
          >
            <Box
              role="status"
              aria-label="Loading chat"
              className="InitialChatSpinner"
            />
            {isCloseable && !this.isOnDeprecatedVersion() && (
              <Button
                aria-label={uiText(ui, 'close_chat_text', 'Close chat')}
                onClick={this.emitCloseWindow}
                sx={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  bg: 'transparent',
                  color: 'gray',
                  p: 1,
                  lineHeight: 0,
                }}
              >
                <CloseIcon />
              </Button>
            )}
          </Box>
        )}
        <Flex
          ref={(pane) => {
            this.pane = pane;
          }}
          inert={initializing || undefined}
          aria-hidden={initializing || undefined}
          data-component="ChatPane"
          className={isMobile ? 'Mobile' : ''}
          sx={{
            bg:
              isFormOpen &&
              ui?.mode !== 'dark' &&
              !values?.chat_body_background_color
                ? 'rgb(239, 239, 239)'
                : 'background',
            color: 'text',
            flexDirection: 'column',
            visibility: initializing ? 'hidden' : 'visible',
            height: '100%',
            width: '100%',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          <Box sx={{flexShrink: 0, position: 'relative', zIndex: 2}}>
            <ChatHeader
              header={look.header}
              panel={this.state.headerPanel}
              information={information}
              locales={this.props.supportedLocales}
              locale={locale}
              onTogglePanel={this.toggleHeaderPanel}
              onSelectLocale={
                this.props.onSelectLocale ? this.selectLocale : undefined
              }
              ui={ui}
              canClose={isCloseable && !this.isOnDeprecatedVersion()}
              onClose={this.emitCloseWindow}
              showAgentAvailability={showAgentAvailability}
              hasAvailableAgents={hasAvailableAgents}
              agentAvailableText={agentAvailableText}
              agentUnavailableText={agentUnavailableText}
            />
          </Box>

          <Box
            sx={{
              display: 'flex',
              flex: 1,
              minHeight: 0,
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <Box
              data-component="ChatBody"
              sx={{
                display: 'flex',
                flex: 1,
                minHeight: 0,
                flexDirection: 'column',
                position: 'relative',
                isolation: 'isolate',
                overflow: 'hidden',
                ...uiStyle(values, {
                  chat_body_background_gradient: 'backgroundImage',
                }),
              }}
            >
              {values?.chat_body_watermark_image_url && (
                <Box
                  aria-hidden="true"
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: -1,
                    pointerEvents: 'none',
                    userSelect: 'none',
                    display: 'grid',
                    gridTemplateRows: 'minmax(0, 1fr)',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    direction: 'ltr',
                    alignItems:
                      watermarkVertical === 'top'
                        ? 'start'
                        : watermarkVertical === 'bottom'
                        ? 'end'
                        : 'center',
                    justifyItems:
                      watermarkHorizontal === 'left'
                        ? 'start'
                        : watermarkHorizontal === 'right'
                        ? 'end'
                        : 'center',
                    p: '16px',
                  }}
                >
                  <Image
                    data-component="BodyWatermark"
                    src={values.chat_body_watermark_image_url}
                    alt=""
                    sx={{
                      objectFit: 'contain',
                      objectPosition: `${watermarkHorizontal} ${watermarkVertical}`,
                      width: values.chat_body_watermark_width || '52%',
                      height: values.chat_body_watermark_height || '72%',
                      maxWidth: '100%',
                      maxHeight: '100%',
                      minWidth: 0,
                      minHeight: 0,
                      opacity: values.chat_body_watermark_opacity ?? '0.08',
                    }}
                  />
                </Box>
              )}
              {requiresAgentCard && !isFormOpen && (
                <Box
                  sx={{
                    flex: 1,
                    minHeight: 0,
                    overflowY: 'auto',
                    p: 3,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Box
                    role="status"
                    data-component="AgentCardSetup"
                    sx={{
                      width: '100%',
                      maxWidth: 320,
                      boxSizing: 'border-box',
                      textAlign: 'center',
                      borderRadius: 12,
                      p: 3,
                      bg:
                        values?.chat_agent_card_required_background_color ||
                        values?.chat_body_background_color ||
                        'muted',
                      border: '1px solid',
                      borderColor:
                        'color-mix(in srgb, currentColor 10%, transparent)',
                    }}
                  >
                    <Text as="p" sx={{fontWeight: 'bold', mt: 0, mb: 2}}>
                      {uiText(
                        ui,
                        'agent_card_required_text',
                        'Provide a valid agent card URL.'
                      )}
                    </Text>
                    <Text as="p" sx={{m: 0}}>
                      {agentCardDiscovery(ui)}
                    </Text>
                  </Box>
                </Box>
              )}
              {!isFormOpen && !requiresAgentCard && (
                <ChatMessages
                  messages={messages}
                  isMine={(msg) => isCustomerMessage(msg)}
                  companyName={companyName}
                  isReplying={this.state.shouldShowMessageLoading}
                  avatarURL={assistantAvatarURL}
                  isAvatarLoading={assistantAvatarLoading}
                  animateMessages={!initializing}
                  replyingAvatarURL={this.state.avatarURL}
                  replies={replies.length ? replies : offered}
                  isSuggestions={!replies.length && offered.length > 0}
                  onSelectReply={this.handleSelectQuickReply}
                  onRetryMessage={this.handleRetryMessage}
                  onFeedback={this.handleMessageFeedback}
                  canRetry={!isSending && !!this.agentAddress()}
                  scrollRef={(el) => (this.scrollToEl = el)}
                  look={look.messages}
                  ui={ui}
                />
              )}

              {isFormOpen && (
                <Box
                  sx={{flex: 1, minHeight: 0, overflowY: 'auto'}}
                  px={'20px'}
                >
                  <ContactForm
                    handleChange={this.handleChangeCF}
                    handleSubmit={this.handleSubmitCF}
                    firstName={this.state.firstName}
                    lastName={this.state.lastName}
                    email={this.state.email}
                    message={this.state.message}
                    clickedSubmit={this.state.clickedSubmit}
                    readOnly={
                      this.state.isLoading || this.state.isContactFormSubmitted
                    }
                    form={form}
                    ui={ui}
                  />
                </Box>
              )}
            </Box>

            {!requiresAgentCard && values?.privacy_notice_text && (
              <Box
                data-component="PrivacyNotice"
                sx={{px: 3, py: 1, fontSize: '12px', flexShrink: 0}}
              >
                <Text>
                  {uiText(
                    ui,
                    'privacy_notice_text',
                    values.privacy_notice_text
                  )}
                </Text>
              </Box>
            )}

            {hasComposer && look.composer && (
              <Box
                px={'20px'}
                sx={{
                  bg: values?.chat_composer_background_color || 'background',
                  flexShrink: 0,
                  borderTop:
                    ui?.mode === 'dark'
                      ? '1px solid #334155'
                      : '1px solid rgb(230, 230, 230)',
                }}
                data-component="Composer"
              >
                {/*
              NB: we use a `key` prop here to force re-render on open so
              that the input will auto-focus appropriately
            */}
                <ChatFooter
                  key={isOpen ? 1 : 0}
                  placeholder={look.composer.placeholder}
                  ui={ui}
                  emailInputPlaceholder={emailInputPlaceholder}
                  // With nowhere to send, the guest cannot write: nothing
                  // written is lost.
                  isSending={isSending || !this.agentAddress()}
                  shouldRequireEmail={shouldAskForEmail}
                  message={this.state.draftMessage}
                  email={this.state.draftEmail}
                  onMessageChange={(draftMessage) =>
                    this.setState({draftMessage})
                  }
                  onEmailChange={(draftEmail) => this.setState({draftEmail})}
                  onSendMessage={(message) =>
                    this.handleSendMessage(message, {clearDraft: true})
                  }
                />
              </Box>
            )}

            {!isFormOpen && (
              <SupplementalContent
                ui={ui}
                direction={direction}
                hasComposer={hasComposer}
                contactBackground={
                  hasContactLine ? contactBackground : undefined
                }
              />
            )}

            {look.contact && hasContactLine && (
              <Box
                px={'20px'}
                sx={{
                  bg: contactBackground,
                  flexShrink: 0,
                }}
                data-component="Contact"
              >
                <ChatFooterEmail
                  onClickMailIcon={this.handleClickMailIcon}
                  isMailIconClicked={isFormOpen}
                  handleSubmitCF={this.handleSubmitCF}
                  isSubmittedCF={this.state.isContactFormSubmitted}
                  hotelEmail={contactEmail}
                  hotelPhone={contactPhone}
                  shouldShowContactForm={hasContactForm}
                  isLoading={this.state.isLoading}
                  statusMessageCF={contactStatus}
                  dividerColor={contactDividerColor}
                  look={look.contact}
                  ui={ui}
                />
              </Box>
            )}
          </Box>

          <img
            alt="InHotel"
            src="https://cdn.prod.website-files.com/657ae60d92ed823479730a3f/67fb02a683fe906731362325_inhotel-logo-green-400.svg"
            width="0"
            height="0"
          />
        </Flex>
      </Box>
    );
  }
}

export default ChatWindow;
