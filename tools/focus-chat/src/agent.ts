import {
  parseAgentCard,
  webAddress,
  type AgentCard,
} from "../vendor/shared-chat/helpers/agent-card";
import { canonicalize, resolveCss, type Settings } from "./config";

export type FocusAgent = {
  id: string;
  inboxId: string;
  endpoint: string | null;
  parsed: AgentCard | null;
  settings: Settings;
  streaming?: boolean;
  provider?: { organization: string; url: string };
  error?: string;
};

const DEFAULT_AGENT_ID = "38573332-48c8-4fbc-b3ff-0c23ce0e84e3";
const validId = /^[0-9a-f-]{8,}$/i;

export function inboxId(cardUrl: string): string | null {
  try {
    const url = new URL(cardUrl);
    const label = url.hostname.split(".")[0];
    const last = url.pathname.split("/").filter(Boolean).pop() || "";
    return validId.test(label) ? label : validId.test(last) ? last : null;
  } catch {
    return null;
  }
}

function identityOf(url: string) {
  // Public non-inHotel cards without a profile ID still need independent
  // history, even if their chat endpoints happen to share a hostname.
  let hash = 2166136261;
  for (const letter of url)
    hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return "card-" + (hash >>> 0).toString(16);
}

export function resolveCardUrl(input: unknown) {
  return webAddress(input, document.baseURI);
}

export async function loadAgent(
  cardUrl: string | null,
  signal: AbortSignal,
  host: Element,
): Promise<FocusAgent> {
  const initialId = cardUrl
    ? inboxId(cardUrl) || identityOf(cardUrl)
    : DEFAULT_AGENT_ID;
  const fallback: FocusAgent = {
    id: initialId,
    inboxId: initialId,
    endpoint: null,
    parsed: null,
    settings: {},
    error: "Unable to load the agent card.",
  };
  if (!cardUrl)
    return { ...fallback, error: "Provide a valid agent card URL." };
  try {
    const response = await fetch(cardUrl, {
      mode: "cors",
      credentials: "omit",
      signal,
    });
    if (!response.ok) throw new Error("Agent card request failed.");
    const raw = resolveCss(await response.json(), host) as any;
    const parsed = parseAgentCard(raw, cardUrl);
    if (!parsed) return fallback;
    const metadata = Array.isArray(raw.capabilities?.extensions)
      ? raw.capabilities.extensions.find(
          (entry: any) =>
            typeof entry?.uri === "string" &&
            /inhotel-metadata|agent/.test(entry.uri),
        )?.params || {}
      : {};
    const documentId =
      String(raw.documentationUrl || "")
        .split("/")
        .pop() || "";
    const id =
      typeof metadata.assistant_interaction_profile_id === "string" &&
      metadata.assistant_interaction_profile_id
        ? metadata.assistant_interaction_profile_id
        : validId.test(documentId)
          ? documentId
          : initialId;
    const cardSettings = canonicalize({
      ...(metadata.color ? { color: metadata.color } : {}),
      ...(metadata.greeting ? { greeting: metadata.greeting } : {}),
      ...(metadata.new_message_placeholder
        ? { new_message_placeholder: metadata.new_message_placeholder }
        : {}),
      ...(metadata.displayName || metadata.fullName || parsed.name
        ? {
            title:
              "Ask " +
              (metadata.displayName || metadata.fullName || parsed.name),
          }
        : {}),
      ...((parsed.appearance as any)?.configuration || {}),
    });
    const provider = raw.provider;
    const providerUrl = webAddress(provider?.url, cardUrl);
    const endpoint =
      parsed.endpoint || (!raw.url ? new URL("/", cardUrl).href : null);
    return {
      id,
      inboxId: inboxId(cardUrl) || id,
      endpoint,
      parsed,
      settings: cardSettings,
      streaming:
        typeof raw.capabilities?.streaming === "boolean"
          ? raw.capabilities.streaming
          : undefined,
      ...(providerUrl && typeof provider?.organization === "string"
        ? {
            provider: { organization: provider.organization, url: providerUrl },
          }
        : {}),
      ...(endpoint
        ? {}
        : { error: "The agent card does not provide a usable chat endpoint." }),
    };
  } catch {
    if (signal.aborted) return fallback;
    // Historical embeds can reach an inHotel endpoint by card host when the
    // card fetch fails. For an unrelated card we keep the error visible.
    const legacyId = inboxId(cardUrl);
    return legacyId
      ? { ...fallback, endpoint: new URL("/", cardUrl).href, error: undefined }
      : fallback;
  }
}
