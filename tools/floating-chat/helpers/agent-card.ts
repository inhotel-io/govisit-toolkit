// The agent the chat talks to, as its A2A agent card describes it.
//
// The card is the one input the chat needs: it says where messages go, what
// the agent is called, its picture, whether it streams its replies, and the
// questions it gives as examples. It can also carry the look of the chat, in
// an extension of its own.
//
// Everything in a card comes from whoever publishes it, so every value is
// checked before the chat uses it.
import {isRecord, isValidAssistantProfileId} from './embed-security';
import {uiConfig} from '../shared-ui/configuration';

export const AVATAR_LOAD_TIMEOUT_MS = 3000;
export const CARD_LOAD_TIMEOUT_MS = 5000;

// The A2A extension an agent publishes the look of its chat with. Its
// `params` is a profile: `{elements: [...]}`, as a page gives one.
export const APPEARANCE_EXTENSION =
  'https://floating-chat.govisit.ai/extensions/appearance/v1';

const TEXT_MAX = 255;
const DESCRIPTION_MAX = 1000;
const EXAMPLE_MAX = 200;
const EXAMPLES_MAX = 6;

export type AgentContactDetail = {
  phoneNumber?: string;
  emailAddress?: string;
  ownerType?: 'assistant' | 'organizational_unit';
  placeGersId?: string;
  labels?: string | Record<string, string>;
  displayRank?: number;
};

export type AgentCard = {
  // The card's own address: the agent the chat is talking to.
  url: string;
  // Where messages are sent: the card's JSON-RPC address, or null when it has
  // none the chat may call.
  endpoint: string | null;
  name: string | null;
  personName?: string;
  role?: string;
  roleText?: string | Record<string, string>;
  greetingText?: string | Record<string, string>;
  organization?: string;
  bio?: string;
  backgroundImageUrl?: string;
  location?: {countryCode?: string; gersId?: string};
  description: string | null;
  iconUrl: string | null;
  // Whether the agent streams its replies.
  streaming: boolean;
  // The questions the card gives as examples of what to ask, six at most.
  examples: string[];
  // An authoritative empty array means the card has no published contacts.
  contactDetails?: AgentContactDetail[];
  // The look the card publishes, as it gives it: checked when it is read.
  appearance: unknown;
};

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;

// A web address the chat may call: https, or http on this computer. A
// relative address is read against `base`.
export function webAddress(value: unknown, base?: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = base ? new URL(value, base) : new URL(value);
    const isWeb =
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && LOOPBACK.test(url.hostname));
    return isWeb && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export const isAgentCardUrl = (value: unknown): boolean =>
  webAddress(value) !== null;

// Same public-card network boundary as the host launcher and appearance data.
export const isLocalHost = uiConfig.isLocalHost;

// An address a card names. One on the guest's own computer or network is
// taken only from a card that is there itself: a card on the web cannot send
// the chat there.
const addressInCard = (value: unknown, cardUrl: string): string | null => {
  const address = webAddress(value, cardUrl);
  if (!address) return null;
  return isLocalHost(new URL(address).hostname) &&
    !isLocalHost(new URL(cardUrl).hostname)
    ? null
    : address;
};

// The inHotel profile ID an inHotel agent card's address names. Only the
// exact address is one: the inHotel backend is used for nothing else.
const INHOTEL_CARD = /^https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.agents\.inhotel\.io\/\.well-known\/agent-card\.json$/i;

// The address of an inHotel agent's card.
export const inhotelCardUrl = (profileId: string): string =>
  `https://${profileId}.agents.inhotel.io/.well-known/agent-card.json`;

export function inhotelProfileOf(cardUrl: unknown): string | null {
  const match = typeof cardUrl === 'string' ? INHOTEL_CARD.exec(cardUrl) : null;
  return match && isValidAssistantProfileId(match[1]) ? match[1] : null;
}

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

// The card's JSON-RPC address: its own `url` when that is JSON-RPC, which it
// is when no other transport is named, else the JSON-RPC interface it lists.
const jsonRpcEndpoint = (
  card: Record<string, any>,
  cardUrl: string
): string | null => {
  const transport = card.preferredTransport;
  if (transport === undefined || transport === 'JSONRPC') {
    const own = addressInCard(card.url, cardUrl);
    if (own) return own;
  }
  const others = Array.isArray(card.additionalInterfaces)
    ? card.additionalInterfaces
    : [];
  const other = others.find(
    (item: unknown) => isRecord(item) && item.transport === 'JSONRPC'
  );
  return other ? addressInCard(other.url, cardUrl) : null;
};

const examplesOf = (skills: unknown): string[] => {
  const found: string[] = [];
  (Array.isArray(skills) ? skills : []).forEach((skill) => {
    const examples =
      isRecord(skill) && Array.isArray(skill.examples) ? skill.examples : [];
    examples.forEach((example: unknown) => {
      const question = text(example, EXAMPLE_MAX);
      if (question && found.indexOf(question) < 0) found.push(question);
    });
  });
  return found.slice(0, EXAMPLES_MAX);
};

const contactPhone = (value: unknown): string | undefined =>
  typeof value === 'string' && /^\+[1-9][0-9]{1,14}$/.test(value.trim())
    ? value.trim()
    : undefined;

const contactEmail = (value: unknown): string | undefined =>
  typeof value === 'string' &&
  value.trim().length <= 320 &&
  !/^mailto:/i.test(value.trim()) &&
  /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(value.trim())
    ? value.trim()
    : undefined;

function contactDetailsOf(params: unknown): AgentContactDetail[] | undefined {
  if (
    !isRecord(params) ||
    !Object.prototype.hasOwnProperty.call(params, 'contactDetails')
  )
    return undefined;
  if (!Array.isArray(params.contactDetails)) return [];
  const contacts: AgentContactDetail[] = [];
  for (const item of params.contactDetails.slice(0, 50)) {
    if (!isRecord(item)) continue;
    const phoneNumber = contactPhone(item.phone_number);
    const emailAddress = contactEmail(item.email_address);
    if (!!phoneNumber === !!emailAddress) continue;
    const labels = uiConfig.sanitize({about_place_label: item.labels}, false)
      .about_place_label;
    const ownerType =
      item.owner_type === 'assistant' ||
      item.owner_type === 'organizational_unit'
        ? item.owner_type
        : undefined;
    const placeGersId =
      typeof item.place_gers_id === 'string' &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item.place_gers_id)
        ? item.place_gers_id.toLowerCase()
        : undefined;
    const displayRank =
      typeof item.display_rank === 'number' &&
      Number.isInteger(item.display_rank) &&
      item.display_rank >= 1 &&
      item.display_rank <= 65535
        ? item.display_rank
        : undefined;
    contacts.push({
      ...(phoneNumber ? {phoneNumber} : {}),
      ...(emailAddress ? {emailAddress} : {}),
      ...(labels ? {labels} : {}),
      ...(ownerType ? {ownerType} : {}),
      ...(placeGersId ? {placeGersId} : {}),
      ...(displayRank ? {displayRank} : {}),
    });
  }
  return contacts;
}

// The server orders each inherited channel by display rank. A deployment may
// supply a fallback for a missing channel without overriding the card.
export function primaryAgentContacts(
  details: AgentContactDetail[] | undefined,
  fallback: {phone?: unknown; email?: unknown} = {}
) {
  return {
    phone:
      details?.find((item) => item.phoneNumber)?.phoneNumber ||
      contactPhone(fallback.phone) ||
      '',
    email:
      details?.find((item) => item.emailAddress)?.emailAddress ||
      contactEmail(fallback.email) ||
      '',
  };
}

const appearanceOf = (capabilities: unknown, cardUrl: string): unknown => {
  const extensions =
    isRecord(capabilities) && Array.isArray(capabilities.extensions)
      ? capabilities.extensions
      : [];
  const extension = extensions.find(
    (item: unknown) => isRecord(item) && item.uri === APPEARANCE_EXTENSION
  );
  const appearance =
    extension && extension.params !== undefined ? extension.params : null;
  if (isRecord(appearance) && appearance.configuration) {
    return {
      ...appearance,
      configuration: uiConfig.cardConfiguration(
        appearance.configuration,
        cardUrl
      ),
    };
  }
  return appearance;
};

// What the chat takes of a card, or null when it is not one.
export function parseAgentCard(
  card: unknown,
  cardUrl: string
): AgentCard | null {
  if (!isRecord(card)) return null;
  const capabilities = isRecord(card.capabilities) ? card.capabilities : {};
  const extensions = Array.isArray(capabilities.extensions)
    ? capabilities.extensions
    : [];
  const metadata = extensions.find(
    (extension) =>
      isRecord(extension) &&
      extension.uri ===
        'https://www.inhotel.io/agents/extensions/inhotel-metadata' &&
      isRecord(extension.params)
  );
  const contactDetails = contactDetailsOf(metadata?.params);
  const metadataIdentity = metadata?.params;
  const hasMetadataIdentity =
    isRecord(metadataIdentity) &&
    Object.keys(metadataIdentity).some(
      (key) => key !== 'contactDetails' && key !== 'contactDetailsUrl'
    );
  const identity =
    (hasMetadataIdentity && metadataIdentity) ||
    extensions
      .map((extension) =>
        isRecord(extension) && isRecord(extension.params)
          ? extension.params
          : {}
      )
      .find(
        (params) =>
          params.displayName ||
          params.fullName ||
          params.role ||
          params.position ||
          params.jobTitle ||
          params.organization
      ) ||
    {};
  const personName = text(identity.displayName || identity.fullName, TEXT_MAX);
  const bio = text(identity.bio, DESCRIPTION_MAX);
  const backgroundImageUrl = addressInCard(
    identity.background_image_url || identity.backgroundImageUrl,
    cardUrl
  );
  const role = text(
    identity.role || identity.position || identity.jobTitle,
    TEXT_MAX
  );
  const roleText = uiConfig.sanitize(
    {chat_header_subtitle_text: identity.role_text},
    false
  ).chat_header_subtitle_text;
  const greetingText = uiConfig.sanitize(
    {greeting_text: identity.greeting_text},
    false
  ).greeting_text;
  const organization =
    text(
      isRecord(identity.organization)
        ? identity.organization.name
        : identity.organization,
      TEXT_MAX
    ) ||
    (isRecord(card.provider)
      ? text(card.provider.organization, TEXT_MAX)
      : null);

  // Only the inHotel card's location metadata may trigger discovery against
  // the public inHotel place and country APIs.
  const location =
    inhotelProfileOf(cardUrl) && isRecord(metadata?.params.location)
      ? metadata.params.location
      : {};
  const countryCode =
    typeof location.country_code === 'string' &&
    /^[a-z]{2}$/i.test(location.country_code)
      ? location.country_code.toUpperCase()
      : undefined;
  const gersId =
    typeof location.gers_id === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(location.gers_id)
      ? location.gers_id.toLowerCase()
      : undefined;

  return {
    url: cardUrl,
    endpoint: jsonRpcEndpoint(card, cardUrl),
    ...(countryCode || gersId ? {location: {countryCode, gersId}} : {}),
    name: text(card.name, TEXT_MAX),
    ...(personName ? {personName} : {}),
    ...(role ? {role} : {}),
    ...(roleText ? {roleText} : {}),
    ...(greetingText ? {greetingText} : {}),
    ...(organization ? {organization} : {}),
    ...(bio ? {bio} : {}),
    ...(backgroundImageUrl ? {backgroundImageUrl} : {}),
    description: text(card.description, DESCRIPTION_MAX),
    iconUrl: addressInCard(card.iconUrl, cardUrl),
    streaming: capabilities.streaming === true,
    examples: examplesOf(card.skills),
    ...(contactDetails !== undefined ? {contactDetails} : {}),
    appearance: appearanceOf(card.capabilities, cardUrl),
  };
}

// Read a card from its address, without credentials. Null when the address
// is not one, or the card does not answer, or is not a card.
export async function readAgentCard(
  cardUrl: unknown,
  signal?: AbortSignal
): Promise<AgentCard | null> {
  const address = webAddress(cardUrl);
  if (!address) return null;
  try {
    const response = await fetch(address, {credentials: 'omit', signal});
    if (!response.ok) return null;
    return parseAgentCard(await response.json(), address);
  } catch {
    return null;
  }
}

// The picture of an inHotel agent, from the card at its fixed address.
export async function fetchAgentAvatar(
  profileId: string,
  signal?: AbortSignal
): Promise<string | null> {
  if (!isValidAssistantProfileId(profileId)) return null;
  const cardUrl = inhotelCardUrl(profileId);
  try {
    const response = await fetch(cardUrl, {credentials: 'omit', signal});
    if (!response.ok) return null;
    const card = await response.json();
    if (!card || typeof card.iconUrl !== 'string' || !card.iconUrl.trim())
      return null;
    const url = new URL(card.iconUrl, response.url || cardUrl);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
