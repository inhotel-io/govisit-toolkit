import React from 'react';
import {ThemeProvider} from 'theme-ui';
import ChatWindow from './ChatWindow';
import {CustomerMetadata} from '../helpers/types';
import {loadAvatarConfig, setupPostMessageHandlers} from '../helpers/utils';
import getThemeConfig from '../helpers/theme';
import {uiConfig} from '../shared-ui/configuration';
import {
  applySharedAppearance,
  legacyUiText,
  uiText,
} from '../helpers/shared-ui';
import Logger from '../helpers/logger';
import {
  APPEARANCE_LOAD_TIMEOUT_MS,
  Appearance,
  AppearanceProfile,
  embedKeys,
  embedProfile,
  isAssistantId,
  resolveAppearance,
  settingsAppearance,
} from '../helpers/appearance';
import {fetchAppearanceProfile} from '../helpers/appearance-api';
import {
  readCountryLanguages,
  COUNTRY_LANGUAGES_TIMEOUT_MS,
} from '../helpers/country-languages';
import {isDev} from '../helpers/config';
import {
  AgentCard,
  CARD_LOAD_TIMEOUT_MS,
  inhotelCardUrl,
  inhotelProfileOf,
  isAgentCardUrl,
  readAgentCard,
  webAddress,
} from '../helpers/agent-card';
import {
  isRecord,
  isTrustedParentMessage,
  isValidAssistantInteractionProfileId,
  resolveParentOrigin,
} from '../helpers/embed-security';

type Config = {
  token?: string;
  inbox?: string;
  // TODO: deprecate
  accountId?: string;
  title?: string;
  subtitle?: string;
  primaryColor?: string;
  greeting?: string;
  newMessagePlaceholder?: string;
  emailInputPlaceholder?: string;
  newMessagesNotificationText?: string;
  companyName?: string;
  agentAvailableText?: string;
  agentUnavailableText?: string;
  showAgentAvailability?: boolean;
  defaultIsOpen?: boolean;
  requireEmailUpfront?: boolean;
  disableAnalyticsTracking?: boolean;
  closeable?: boolean;
  debug?: boolean;
  mobile?: boolean;
  metadata?: string; // stringified CustomerMetadata JSON
  version?: string;
  ts?: string;
  parentOrigin?: string;
  position?: string;
  shouldShowContactForm?: string;
  hotelPhone?: string;
  hotelEmail?: string;
  assistantProfile?: string;
  // The earlier name of assistantProfile. Pages and launchers that are already
  // out there still send it.
  assistantType?: string;
  // The page's language, for the texts of the appearance profile.
  locale?: string;
  pageLocales?: string;
  browserStorageMode?: string;
  // The code of the appearance profile the embed names, when it names one.
  appearanceProfile?: string;
  // Which of title, subtitle, greeting, newMessagePlaceholder and
  // primaryColor the page set in its own embed, comma-separated. Those stand
  // in front of the profile.
  embedKeys?: string;
  // Set when the page gives a whole profile in its own embed. The launcher
  // sends that profile by message, and the assistant's is not read.
  appearanceInline?: string;
  sharedConfigurationInline?: string;
  // Any agent that is not inHotel's: the address of its agent card. An
  // inHotel `inbox` stands in front of it.
  agentCard?: string;
  launcherMode?: string;
  // Demonstration contact details and local-only submission for the documentation preview.
  previewContact?: string;
  // Set when the page takes the contact form itself, with
  // `onContactFormSubmit`.
  contactHandler?: string;
};

const parseCustomerMetadata = (str: string): CustomerMetadata => {
  try {
    return JSON.parse(str);
  } catch (err) {
    return {} as CustomerMetadata;
  }
};

// The GoVisit destination URL identifies the country even when its agent
// card publishes a destination name instead of a country code or place ID.
const destinationCountry = (metadata: string, parentOrigin: string | null) => {
  const currentUrl = parseCustomerMetadata(metadata)?.current_url;
  if (!parentOrigin || typeof currentUrl !== 'string') return undefined;
  try {
    const page = new URL(currentUrl);
    if (page.origin !== parentOrigin || page.username || page.password)
      return undefined;
    if (page.origin !== 'https://govisit.ai' && !isDev({location: page}))
      return undefined;
    return /^\/[a-z]{2}\/destinations\/([a-z]{2})(?:\/|$)/i
      .exec(page.pathname)?.[1].toUpperCase();
  } catch (_) {
    return undefined;
  }
};

const sanitizeConfigPayload = (payload: any): Config => {
  if (
    !isRecord(payload) ||
    ('inbox' in payload &&
      !isValidAssistantInteractionProfileId(payload.inbox)) ||
    ('agentCard' in payload && !isAgentCardUrl(payload.agentCard))
  ) {
    return {};
  }

  const valid = [
    'token',
    'inbox',
    'accountId',
    'title',
    'subtitle',
    'primaryColor',
    'greeting',
    'companyName',
    'requireEmailUpfront',
    'newMessagePlaceholder',
    'emailInputPlaceholder',
    'newMessagesNotificationText',
    'agentAvailableText',
    'agentUnavailableText',
    'showAgentAvailability',
    'disableAnalyticsTracking',
    'closeable',
    'debug',
    'version',
    'position',
    'shouldShowContactForm',
    'hotelPhone',
    'hotelEmail',
    'assistantProfile',
    'assistantType',
    'locale',
    'pageLocales',
    'browserStorageMode',
    'appearanceProfile',
    'embedKeys',
    'agentCard',
    'contactHandler',
  ];

  return valid.reduce((acc, key) => {
    if (typeof payload[key] !== 'undefined') {
      return {...acc, [key]: payload[key]};
    } else {
      return acc;
    }
  }, {} as Config);
};

type Props = {config: Config};
type State = {
  config: Config;
  languageOverride: string | null;
  assistantRemount: boolean;
  // The appearance profile of the assistant in `config.inbox`, once read.
  profile: AppearanceProfile | null;
  // The profile the page gives in its own embed, as the launcher sent it. It
  // is the page's, so it stands in front of the assistant's, whichever
  // assistant the page shows.
  embed: unknown;
  sharedConfiguration: unknown;
  hostSelection: unknown;
  sharedMode: 'light' | 'dark' | null;
  sharedAgent: any;
  // Whether the assistant's profile is being read right now.
  isReadingProfile: boolean;
  appearanceStarted: boolean;
  // The card of the agent the chat talks to, and the address it was read
  // from: a card that did not answer is null, read all the same.
  card: AgentCard | null;
  cardFor: string | null;
  isReadingCard: boolean;
  countryLocales: string[];
  isReadingCountryLanguages: boolean;
  hostConfigurationTimedOut: boolean;
};

class Wrapper extends React.Component<Props, State> {
  logger: Logger;
  unsubscribe: () => void;
  parentOrigin: string | null;
  appearanceRequest: AbortController | null = null;
  appearanceReadLocale: string | undefined;
  hostConfigurationTimeout: ReturnType<typeof setTimeout> | null = null;
  appearanceTimeout: ReturnType<typeof setTimeout> | null = null;
  cardRequest: AbortController | null = null;
  cardTimeout: ReturnType<typeof setTimeout> | null = null;
  // The address of the card being read.
  readingCard: string | null = null;
  countryRequest: AbortController | null = null;
  countryReadCard: string | null = null;
  countryTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor(props: Props) {
    super(props);

    this.parentOrigin = resolveParentOrigin(
      props.config.parentOrigin,
      typeof document === 'undefined' ? '' : document.referrer
    );
    this.state = {
      config: props.config,
      languageOverride: null,
      assistantRemount: false,
      profile: null,
      embed: null,
      sharedConfiguration: null,
      hostSelection: null,
      sharedMode: null,
      sharedAgent: null,
      isReadingProfile: false,
      appearanceStarted: false,
      card: null,
      cardFor: null,
      isReadingCard: false,
      countryLocales: [],
      isReadingCountryLanguages: false,
      hostConfigurationTimedOut: false,
    };
  }

  componentDidMount() {
    const debugModeEnabled = !!Number(this.props.config.debug);

    this.logger = new Logger(debugModeEnabled);
    this.unsubscribe = setupPostMessageHandlers(
      window,
      this.postMessageHandlers
    );
    this.loadAppearance();
    this.loadCard();
    this.loadCountryLanguages();
    if (this.waitingForHostConfiguration()) {
      this.hostConfigurationTimeout = setTimeout(
        () => this.setState({hostConfigurationTimedOut: true}),
        CARD_LOAD_TIMEOUT_MS
      );
    }
  }

  componentDidUpdate(_: Props, previous: State) {
    const {inbox, appearanceProfile, locale} = this.state.config;
    const before = previous.config;
    const sharedChanged =
      previous.sharedConfiguration !== this.state.sharedConfiguration ||
      previous.profile !== this.state.profile;
    const resolvedUI = sharedChanged
      ? this.resolveLook().appearance.ui
      : undefined;

    if (
      !this.state.appearanceStarted ||
      before.inbox !== inbox ||
      before.appearanceProfile !== appearanceProfile ||
      before.locale !== locale ||
      previous.languageOverride !== this.state.languageOverride ||
      (resolvedUI?.supportedLocales &&
        resolvedUI.locale !== this.appearanceReadLocale)
    ) {
      this.loadAppearance();
    }
    this.loadCard();
    this.loadCountryLanguages();
    if (!this.waitingForHostConfiguration() && this.hostConfigurationTimeout) {
      clearTimeout(this.hostConfigurationTimeout);
      this.hostConfigurationTimeout = null;
    }
  }

  componentWillUnmount() {
    this.unsubscribe && this.unsubscribe();
    this.cancelAppearance();
    this.cancelCard();
    this.cancelCountryLanguages();
    if (this.hostConfigurationTimeout) clearTimeout(this.hostConfigurationTimeout);
  }

  waitingForHostConfiguration = () =>
    !this.state.hostConfigurationTimedOut &&
    ((!!Number(this.state.config.appearanceInline) && this.state.embed === null) ||
      (!!Number(this.state.config.sharedConfigurationInline) &&
        this.state.sharedConfiguration === null));

  // Whether the chat talks to any agent by its card, rather than to an
  // inHotel assistant by its ID. It does so inside a page that frames it, or
  // on this computer: opened by itself on the hosted service, the address in
  // the browser would stand for an agent that is not the service's.
  isCardMode = (): boolean => {
    const {inbox, agentCard} = this.state.config;
    return (
      !isValidAssistantInteractionProfileId(inbox) &&
      isAgentCardUrl(agentCard) &&
      typeof window !== 'undefined' &&
      (window.parent !== window || isDev(window))
    );
  };

  usesNewLauncher = (): boolean => {
    const mode =
      uiConfig.sanitize(this.state.sharedConfiguration, false).launcher_mode ||
      this.state.config.launcherMode;
    return mode === 'basic' || mode === 'flexible';
  };

  // The card the chat needs: a card's chat always needs its own; an inHotel
  // chat needs its card only for the questions its look offers.
  cardAddress = (look: Appearance | null): string | null => {
    const {inbox, agentCard} = this.state.config;
    if (isValidAssistantInteractionProfileId(inbox))
      return look &&
        (this.usesNewLauncher() ||
          look.suggestions ||
          Object.values(look.ui?.values || {}).some((value) =>
            /\{(?:assistant_name|assistant_role|organization_name)\b/.test(
              value
            )
          ))
        ? inhotelCardUrl(inbox)
        : null;
    return this.isCardMode() ? webAddress(agentCard) : null;
  };

  cancelCard = () => {
    if (this.cardRequest) this.cardRequest.abort();
    if (this.cardTimeout) clearTimeout(this.cardTimeout);
    this.cardRequest = null;
    this.cardTimeout = null;
    this.readingCard = null;
  };

  // Read the card the chat needs, once. The chat waits for it a few seconds
  // at most, and takes it whenever it answers.
  loadCard = (forDetails = false) => {
    const address =
      this.cardAddress(this.resolveLook().appearance) ||
      (forDetails &&
        isValidAssistantInteractionProfileId(this.state.config.inbox)
        ? inhotelCardUrl(this.state.config.inbox)
        : null);
    if (
      !address ||
      address === this.state.cardFor ||
      address === this.readingCard
    )
      return;
    this.cancelCard();
    const controller = new AbortController();
    this.cardRequest = controller;
    this.readingCard = address;
    this.cardTimeout = setTimeout(() => {
      if (this.cardRequest !== controller) return;
      // The chat stops waiting and is drawn without the card. The read goes
      // on: a card that answers later is still taken.
      this.cardTimeout = null;
      this.setState({isReadingCard: false});
    }, CARD_LOAD_TIMEOUT_MS);
    this.setState({isReadingCard: true});
    readAgentCard(address, controller.signal).then((card) => {
      if (this.cardRequest !== controller || controller.signal.aborted) return;
      this.cancelCard();
      this.setState({card, cardFor: address, isReadingCard: false});
    });
  };

  cancelCountryLanguages = () => {
    this.countryRequest?.abort();
    if (this.countryTimeout) clearTimeout(this.countryTimeout);
    this.countryRequest = null;
    this.countryTimeout = null;
  };

  countryLocation = (address: string, card?: AgentCard | null) => {
    if (card?.location) return card.location;
    if (!inhotelProfileOf(address)) return undefined;
    const countryCode = destinationCountry(
      this.state.config.metadata,
      this.parentOrigin
    );
    return countryCode ? {countryCode} : undefined;
  };

  loadCountryLanguages = () => {
    const {card, appearance} = this.resolveLook();
    // A legacy assistant without a visible card can still discover its country.
    // This optional read is independent of the card/appearance loading state.
    const address =
      card?.url ||
      (isAssistantId(this.state.config.inbox)
        ? inhotelCardUrl(this.state.config.inbox)
        : null);
    if (
      !address ||
      appearance.ui?.supportedLocales?.length ||
      this.countryReadCard === address ||
      this.readingCard === address ||
      (!card && (this.state.isReadingProfile || this.state.cardFor === address))
    )
      return;
    if (card && !this.countryLocation(address, card)) return;

    this.cancelCountryLanguages();
    this.countryReadCard = address;
    const controller = new AbortController();
    this.countryRequest = controller;
    this.setState({isReadingCountryLanguages: true});
    this.countryTimeout = setTimeout(() => {
      this.cancelCountryLanguages();
      this.setState({isReadingCountryLanguages: false});
    }, COUNTRY_LANGUAGES_TIMEOUT_MS);
    const discover = async () => {
      const source = card || (await readAgentCard(address, controller.signal));
      const location = this.countryLocation(address, source);
      return location ? readCountryLanguages(location, controller.signal) : [];
    };
    discover().then((countryLocales) => {
      if (this.countryRequest !== controller || controller.signal.aborted)
        return;
      this.cancelCountryLanguages();
      this.setState({countryLocales, isReadingCountryLanguages: false});
    });
  };

  cancelAppearance = () => {
    if (this.appearanceRequest) this.appearanceRequest.abort();
    if (this.appearanceTimeout) clearTimeout(this.appearanceTimeout);
    this.appearanceRequest = null;
    this.appearanceTimeout = null;
  };

  // Read the assistant's appearance profile for this UI. Until it answers the
  // chat is drawn from its settings, and it stays so when the assistant has no
  // profile or the read does not answer in time. A page with a profile of its
  // own needs no read.
  loadAppearance = () => {
    this.cancelAppearance();
    const {inbox, appearanceProfile} = this.state.config;
    const resolvedUI = this.resolveLook().appearance.ui;
    const locale = resolvedUI?.supportedLocales
      ? resolvedUI.locale
      : this.state.languageOverride || this.state.config.locale;
    this.appearanceReadLocale = locale;
    const hasOwnProfile =
      !!Number(this.state.config.appearanceInline) ||
      !!embedProfile(this.state.embed, locale);
    if (!isAssistantId(inbox) || hasOwnProfile) {
      if (this.state.isReadingProfile || !this.state.appearanceStarted)
        this.setState({isReadingProfile: false, appearanceStarted: true});
      return;
    }

    const controller = new AbortController();
    this.appearanceRequest = controller;
    this.appearanceTimeout = setTimeout(() => {
      controller.abort();
      // The read ran out of time: the chat keeps the look it has.
      if (this.appearanceRequest === controller)
        this.setState({isReadingProfile: false});
    }, APPEARANCE_LOAD_TIMEOUT_MS);
    this.setState({isReadingProfile: true, appearanceStarted: true});
    fetchAppearanceProfile({
      assistantId: inbox,
      code: appearanceProfile,
      locale,
      signal: controller.signal,
    }).then((profile) => {
      // An answer for an assistant the chat has left is not this one's.
      if (this.appearanceRequest !== controller || controller.signal.aborted)
        return;
      this.cancelAppearance();
      this.setState({profile, isReadingProfile: false});
    });
  };

  postMessageHandlers = (msg: any) => {
    if (!isTrustedParentMessage(msg, this.parentOrigin, window)) return;
    this.logger.debug('Handling in wrapper:', msg.data);
    const {event, payload = {}} = msg.data;

    switch (event) {
      case 'config:update':
        return this.handleConfigUpdate(payload);
      default:
        return null;
    }
  };

  handleConfigUpdate = (payload: any) => {
    const updates = sanitizeConfigPayload(payload);
    // The page's own profile comes as it was given. It is checked when it is
    // read, like one from the network.
    const hasEmbed = isRecord(payload) && 'appearance' in payload;
    // With a profile of the page's own, the assistant's is not waited for any
    // longer. What is no profile leaves that read to go on.
    const isOwnProfile =
      hasEmbed &&
      !!embedProfile(
        payload.appearance,
        this.state.languageOverride || {...this.state.config, ...updates}.locale
      );
    this.logger.debug('Updating widget config:', updates);

    if (isOwnProfile) this.cancelAppearance();
    const config = this.state.config;
    const next = {...config, ...updates};
    const isAnotherAssistant =
      config.inbox !== next.inbox || config.agentCard !== next.agentCard;
    const hasShared = isRecord(payload) && 'sharedConfiguration' in payload;
    const hasHostSelection = isRecord(payload) && 'hostSelection' in payload;
    const hostSelection =
      hasHostSelection && isRecord(payload.hostSelection)
        ? payload.hostSelection
        : {};
    const sharedAgent =
      isRecord(payload) && payload.sharedAgent
        ? uiConfig.sanitize({agents: [payload.sharedAgent]}).agents?.[0]
        : null;
    if (isAnotherAssistant) {
      this.cancelCard();
      this.cancelCountryLanguages();
      this.countryReadCard = null;
    }
    this.setState((state) => ({
      config: {...state.config, ...updates},
      assistantRemount: state.assistantRemount || isAnotherAssistant,
      // One assistant is never drawn in the look of another, nor sent its
      // messages.
      profile: isAnotherAssistant ? null : state.profile,
      card: isAnotherAssistant ? null : state.card,
      cardFor: isAnotherAssistant ? null : state.cardFor,
      isReadingCard: isAnotherAssistant ? false : state.isReadingCard,
      countryLocales: isAnotherAssistant ? [] : state.countryLocales,
      isReadingCountryLanguages: isAnotherAssistant ? false : state.isReadingCountryLanguages,
      embed: hasEmbed ? payload.appearance : state.embed,
      sharedConfiguration: hasShared
        ? uiConfig.sanitize(payload.sharedConfiguration, false)
        : state.sharedConfiguration,
      hostSelection: hasHostSelection
        ? uiConfig.sanitize(
            {
              chat_selection_background_color:
                hostSelection.chat_selection_background_color,
              chat_selection_text_color: hostSelection.chat_selection_text_color,
            },
            false
          )
        : state.hostSelection,
      sharedMode:
        hasShared &&
        (payload.sharedMode === 'light' || payload.sharedMode === 'dark')
          ? payload.sharedMode
          : state.sharedMode,
      sharedAgent:
        hasShared || isAnotherAssistant ? sharedAgent : state.sharedAgent,
      isReadingProfile: isOwnProfile ? false : state.isReadingProfile,
      appearanceStarted: isAnotherAssistant ? false : state.appearanceStarted,
    }));
  };

  // What the chat looks like, and the card it is drawn with: the profile the
  // page gives itself, else the agent's own (an inHotel assistant's profile,
  // or the look a card publishes), and otherwise the settings, as it has
  // always been drawn. A card's chat without a profile takes its name, its
  // description and its questions from the card.
  resolveLook = (): {
    appearance: Appearance;
    card: AgentCard | null;
    supportedLocales: string[];
  } => {
    const {config} = this.state;
    const isCardMode = this.isCardMode();
    const address = isCardMode
      ? webAddress(config.agentCard)
      : isValidAssistantInteractionProfileId(config.inbox)
      ? inhotelCardUrl(config.inbox)
      : null;
    const card =
      this.state.card && this.state.cardFor === address
        ? this.state.card
        : null;
    const profileLocale =
      uiConfig.locale(this.state.languageOverride || config.locale) || 'en';
    const profileFor = (locale: string) =>
      embedProfile(this.state.embed, locale, !!this.state.languageOverride) ||
      (isCardMode
        ? embedProfile(
            card && card.appearance,
            locale,
            !!this.state.languageOverride
          )
        : this.state.profile);
    const initialProfile = profileFor(profileLocale);
    const shared = uiConfig.overlay(
      uiConfig.overlay(
        uiConfig.sanitize(this.state.hostSelection, false),
        uiConfig.sanitize(initialProfile?.configuration, false)
      ),
      uiConfig.sanitize(this.state.sharedConfiguration, false)
    );
    const selected =
      this.state.sharedAgent?.agent_card_url === address
        ? this.state.sharedAgent
        : null;
    const requested =
      uiConfig.locale(
        this.state.languageOverride || shared.locale || config.locale
      ) || 'en';
    const supported = shared.supported_locales as string[] | undefined;
    const supportedLocales = uiConfig.runtimeLocales(
      shared.locale || config.locale,
      supported,
      typeof config.pageLocales === 'string'
        ? config.pageLocales.split(',')
        : [],
      this.state.countryLocales
    );
    const language = uiConfig
      .languageCandidates(requested)
      .some((tag: string) => supportedLocales.includes(tag))
      ? requested
      : supportedLocales[0];
    const profile =
      language === profileLocale ? initialProfile : profileFor(language);
    const explicit = embedKeys(config.embedKeys);
    const baseAppearance = resolveAppearance(
      profile,
      {
        title: isCardMode ? config.title || undefined : config.title,
        subtitle: isCardMode ? config.subtitle || undefined : config.subtitle,
        agentName: (isCardMode && card && card.name) || undefined,
        agentDescription: (isCardMode && card && card.description) || undefined,
        greeting: config.greeting,
        newMessagePlaceholder: config.newMessagePlaceholder,
        primaryColor: config.primaryColor,
        // A card's chat offers its form when the page takes it; an inHotel
        // chat drawn from its settings when they say so.
        shouldShowContactForm: isCardMode
          ? !!Number(config.contactHandler)
          : String(config.shouldShowContactForm) === 'true',
        suggestions: isCardMode,
      },
      explicit
    );
    if (config.previewContact === '1') {
      const sample = settingsAppearance({shouldShowContactForm: true}).contact;
      const contact = baseAppearance.contact;
      baseAppearance.contact = {
        ...sample,
        ...contact,
        phone: '+442079460958',
        email: 'example@govisit.ai',
        form: {...sample.form, ...contact?.form, isOffered: true},
      };
    }
    const mode =
      this.state.sharedMode || uiConfig.mode(shared.color_scheme, false, null);
    const localeUI = {values: {}, locale: language, mode};
    const role = card?.role;
    const roleKey = /^(admin|administrative|administration)( assistant)?$/i.test(
      role || ''
    )
      ? 'default_admin_role_text'
      : /^(reservation|reservations)( assistant)?$/i.test(role || '')
      ? 'default_reservations_role_text'
      : undefined;
    const localizedRole =
      uiConfig.localized(card?.roleText, language, language) ||
      (roleKey ? uiText(localeUI, roleKey, role) : role) ||
      uiConfig.localized(card?.roleText, language);
    if (this.usesNewLauncher()) {
      // New installations show the business and the assistant’s role. The
      // explicit embed and shared configuration still take precedence.
      if (shared.suggestion_texts === undefined) shared.suggestion_texts = [];
      if (card) {
        if (
          baseAppearance.header &&
          !this.state.embed &&
          !config.appearanceProfile
        ) {
          if (!explicit.includes('title') && card.organization)
            baseAppearance.header.title = card.organization;
          if (!explicit.includes('subtitle') && localizedRole)
            baseAppearance.header.subtitle = localizedRole;
        }
        if (!baseAppearance.greeting) {
          const greeting =
            config.greeting ||
            uiConfig.localized(card.greetingText, language) ||
            uiText(
              localeUI,
              'default_agent_greeting_text',
              'Hello! How can I help you?'
            );
          baseAppearance.greeting = {text: greeting};
          if (shared.greeting_text === undefined)
            shared.greeting_text =
              config.greeting || card.greetingText || greeting;
        }
      }
    }
    const legacyTextKeys = [];
    if (baseAppearance.source === 'settings') {
      if (
        config.title !== undefined ||
        (isCardMode && card?.name) ||
        (this.usesNewLauncher() && card?.organization)
      )
        legacyTextKeys.push('chat_header_title_text');
      if (
        config.subtitle !== undefined ||
        (isCardMode && card?.description) ||
        (this.usesNewLauncher() && card?.role)
      )
        legacyTextKeys.push('chat_header_subtitle_text');
      if (config.greeting !== undefined) legacyTextKeys.push('greeting_text');
      if (config.newMessagePlaceholder !== undefined)
        legacyTextKeys.push('chat_input_message_placeholder_text');
    }
    const appearance = applySharedAppearance(
      baseAppearance,
      shared,
      language,
      mode,
      address
        ? {
            name:
              uiConfig.localized(selected?.name_text, language) ||
              card?.name ||
              config.title,
            role:
              uiConfig.localized(selected?.role_text, language) || localizedRole,
            organization:
              uiConfig.localized(selected?.organization_name_text, language) ||
              card?.organization,
            ...(card?.personName && !selected?.name_text
              ? {name: card.personName}
              : {}),
          }
        : {
            name: '{assistant_name}',
            role: '{assistant_role}',
            organization: '{organization_name}',
          },
      legacyTextKeys,
      !!this.state.languageOverride
    );
    return {appearance, card, supportedLocales};
  };

  selectLocale = (language: string) => {
    const locale = uiConfig.locale(language);
    const {supportedLocales} = this.resolveLook();
    if (!locale || !supportedLocales.includes(locale)) return;
    this.setState({languageOverride: locale});
  };

  render() {
    const {config = {}} = this.state;

    const isCardMode = this.isCardMode();
    if (Object.keys(config).length === 0) return null;
    const hasInbox = isValidAssistantInteractionProfileId(config.inbox);
    // A hosted, standalone URL must not present an arbitrary third-party agent.
    if (!hasInbox && !isCardMode && isAgentCardUrl(config.agentCard))
      return null;
    const cardAddress = isCardMode ? webAddress(config.agentCard) : null;
    const requiresAgentCard =
      !hasInbox &&
      (!isCardMode ||
        (!this.state.isReadingCard &&
          (this.state.cardFor === cardAddress ||
            this.readingCard === cardAddress) &&
          !this.state.card?.endpoint));

    const {
      inbox,
      companyName,
      agentAvailableText,
      agentUnavailableText,
      emailInputPlaceholder = 'Enter your email',
      newMessagesNotificationText = 'View new messages',
      requireEmailUpfront = '0',
      showAgentAvailability = '0',
      disableAnalyticsTracking = '0',
      closeable = '1',
      debug = '0',
      mobile = '0',
      metadata = '{}',
      version = '1.0.0',
      ts,
      position = 'left',
      hotelPhone,
      hotelEmail,
      assistantProfile,
      assistantType,
    } = config;

    const {appearance, card, supportedLocales} = this.resolveLook();
    const requiredCardAddress = this.cardAddress(appearance);
    const isInitialPresentationPending =
      this.waitingForHostConfiguration() ||
      (isAssistantId(config.inbox) && !this.state.appearanceStarted &&
        !Number(config.appearanceInline)) ||
      this.state.isReadingProfile ||
      (!!requiredCardAddress &&
        this.state.cardFor !== requiredCardAddress &&
        (this.readingCard !== requiredCardAddress || this.state.isReadingCard)) ||
      (!!card && !!this.countryLocation(card.url, card) &&
        !appearance.ui?.supportedLocales?.length &&
        (this.countryReadCard !== card.url || this.state.isReadingCountryLanguages));
    const theme = getThemeConfig({
      primary: appearance.accentColor,
      ui: appearance.ui,
    });
    const primaryColor = theme.colors.primary;
    const customer = parseCustomerMetadata(metadata);
    document.documentElement.style.setProperty('--primary-color', primaryColor);
    const avatarURL = loadAvatarConfig(
      assistantProfile || assistantType || 'default'
    );
    const selected = this.state.sharedAgent;
    const currentAddress = isCardMode
      ? webAddress(config.agentCard)
      : inhotelCardUrl(inbox);
    const configuredAvatar =
      selected?.agent_card_url === currentAddress
        ? selected.avatar_url
        : undefined;
    const locale =
      appearance.ui?.locale ||
      this.state.languageOverride ||
      uiConfig.locale(config.locale) ||
      'en';
    const identity =
      selected?.agent_card_url === currentAddress ? selected : null;
    const details = {
      name:
        uiConfig.localized(identity?.name_text, locale) ||
        card?.personName ||
        card?.name ||
        appearance.ui?.variables?.assistant_name ||
        appearance.header?.title,
      role: uiConfig.localized(identity?.role_text, locale) || card?.role,
      organization:
        uiConfig.localized(identity?.organization_name_text, locale) ||
        card?.organization,
      description:
        uiConfig.localized(identity?.description_text, locale) ||
        card?.bio ||
        card?.description ||
        appearance.header?.subtitle,
      backgroundImageUrl: card?.backgroundImageUrl,
    };
    // The host resolves privacy settings before the iframe initializes. A
    // slower profile read must not override these initial storage choices.
    const browserStorageMode =
      config.browserStorageMode || appearance.ui?.values.browser_storage_mode;
    if (locale) document.documentElement.lang = locale;
    return (
      <ThemeProvider theme={theme}>
        <ChatWindow
          locale={locale}
          requiresAgentCard={requiresAgentCard}
          previewContact={config.previewContact === '1'}
          browserStorageMode={browserStorageMode}
          supportedLocales={supportedLocales}
          onSelectLocale={this.selectLocale}
          configuredAvatar={configuredAvatar}
          assistantDetails={details.name ? details : undefined}
          onReadAssistantDetails={() => this.loadCard(true)}
          key={isCardMode ? `card:${webAddress(config.agentCard)}` : inbox}
          assistantRemount={this.state.assistantRemount}
          parentOrigin={this.parentOrigin}
          inboxId={hasInbox ? inbox : undefined}
          agent={
            isCardMode
              ? {
                  cardUrl: webAddress(config.agentCard),
                  endpoint: card ? card.endpoint : null,
                  streaming: !!(card && card.streaming),
                  iconUrl: card ? card.iconUrl : null,
                  isReading: this.state.isReadingCard,
                }
              : undefined
          }
          hasContactHandler={isCardMode && !!Number(config.contactHandler)}
          suggestions={
            appearance.suggestions
              ? (appearance.ui?.suggestionTexts || card?.examples || []).slice(
                  0,
                  appearance.suggestions.limit
                )
              : []
          }
          appearance={appearance}
          isInitialPresentationPending={isInitialPresentationPending}
          isAppearancePending={
            isCardMode ? this.state.isReadingCard : this.state.isReadingProfile
          }
          companyName={companyName}
          emailInputPlaceholder={legacyUiText(
            appearance.ui,
            'email_input_placeholder_text',
            config.emailInputPlaceholder,
            emailInputPlaceholder
          )}
          newMessagesNotificationText={legacyUiText(
            appearance.ui,
            'new_messages_notification_text',
            config.newMessagesNotificationText,
            newMessagesNotificationText
          )}
          agentAvailableText={legacyUiText(
            appearance.ui,
            'agent_available_text',
            agentAvailableText
          )}
          agentUnavailableText={legacyUiText(
            appearance.ui,
            'agent_unavailable_text',
            agentUnavailableText
          )}
          showAgentAvailability={!!Number(showAgentAvailability)}
          shouldRequireEmail={!!Number(requireEmailUpfront)}
          isMobile={!!Number(mobile)}
          isCloseable={!!Number(closeable)}
          debug={!!Number(debug)}
          disableAnalyticsTracking={
            requiresAgentCard || !!Number(disableAnalyticsTracking)
          }
          customer={customer}
          version={version}
          ts={ts}
          primaryColor={primaryColor}
          position={position}
          hotelPhone={hotelPhone}
          hotelEmail={hotelEmail}
          avatarURL={avatarURL}
        />
      </ThemeProvider>
    );
  }
}

export default Wrapper;
