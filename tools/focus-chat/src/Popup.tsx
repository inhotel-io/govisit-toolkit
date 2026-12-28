import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import SendButton from "../vendor/shared-chat/components/SendButton";
import ChatMarkdown from "../vendor/shared-chat/components/ChatMarkdown";
import CloseIcon from "../vendor/shared-chat/components/CloseIcon";
import InhotelBranding from "../vendor/shared-chat/components/InhotelBranding";
import { primaryAgentContacts } from "../vendor/shared-chat/helpers/agent-card";
import { streamMessage } from "../vendor/shared-chat/helpers/a2a-client";
import { stringSetting, streamSetting, type Settings } from "./config";
import { sourceContextPart, sourceTrigger, sourceChannel } from "./context";
import type { FocusAgent } from "./agent";
import type { FocusSession } from "./session";

export type PopupProps = {
  agent: FocusAgent;
  settings: Settings;
  session: FocusSession;
  anchor: Element;
  signal: AbortSignal;
  close: () => void;
  ready: (
    popup: HTMLDivElement,
    send: (text: string) => Promise<void>,
    clear: () => void,
  ) => void;
  layout: () => void;
};

function styles(settings: Settings): CSSProperties {
  const variables: Record<string, string> = {
    "--ih-font-family": "font_family",
    "--header-bg": "header_background_color",
    "--header-color": "header_color",
    "--header-icon-hover-bg": "header_icon_hover_background_color",
    "--title-font-size": "title_font_size",
    "--title-font-weight": "title_font_weight",
    "--body-bg": "body_background_color",
    "--message-font-size": "message_font_size",
    "--assistant-msg-color": "assistant_message_background_color",
    "--assistant-text-color": "assistant_message_color",
    "--user-msg-color": "user_message_background_color",
    "--user-text-color": "user_message_color",
    "--input-bg": "input_background_color",
    "--input-text": "input_color",
    "--input-font-size": "input_font_size",
    "--placeholder-color": "input_message_placeholder_color",
    "--send-bg": "send_button_background_color",
    "--send-hover-color": "send_button_hover_background_color",
    "--send-icon": "send_button_icon_color",
    "--branding-color": "branding_color",
  };
  return Object.fromEntries(
    Object.entries(variables)
      .map(([cssName, configKey]) => [
        cssName,
        stringSetting(settings, configKey),
      ])
      .filter(([, value]) => value),
  ) as CSSProperties;
}

function AvatarIcon() {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      <g transform="translate(6,4)">
        <ellipse cx="26" cy="40" rx="22" ry="9" />
        <circle cx="26" cy="18" r="11" />
      </g>
    </svg>
  );
}
function ClearIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18m-2 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 5v6m4-6v6M9 6V4h6v2" />
    </svg>
  );
}

function AgentPanel({ agent, settings }: { agent: FocusAgent; settings: Settings }) {
  const card = agent.parsed;
  const contacts = primaryAgentContacts(card?.contactDetails, {
    phone: settings.contact_phone,
    email: settings.contact_email,
  });
  const name = card?.personName || card?.name || "Agent";
  const organization = card?.organization || agent.provider?.organization;
  const description = card?.bio || card?.description || "";
  const href = /^[0-9a-f-]{8,}$/i.test(agent.id)
    ? "https://www.inhotel.io/agents/" +
      encodeURIComponent(agent.id) +
      "/agent-card.html"
    : card?.url;
  const header = (
    <>
      {card?.iconUrl ? (
        <img className="compact-img" src={card.iconUrl} alt="" />
      ) : (
        <div className="compact-avatar">
          <AvatarIcon />
        </div>
      )}
      <div className="display-overlay">{name}</div>
      <div
        className="org-overlay"
        aria-hidden={organization ? undefined : true}
      >
        {organization}
      </div>
    </>
  );
  return (
    <aside className="agent-panel visible" aria-label="Agent information">
      <div className="compact-card-root">
        <div
          className="compact-card"
          role="group"
          aria-label={"Agent card for " + name}
        >
          <div
            className="compact-header"
            style={
              card?.backgroundImageUrl
                ? {
                    backgroundImage:
                      "url(" + JSON.stringify(card.backgroundImageUrl) + ")",
                  }
                : undefined
            }
          >
            {href ? (
              <a
                className="image-link"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={"Open full agent card for " + name}
              >
                {header}
              </a>
            ) : (
              <div className="image-link">{header}</div>
            )}
          </div>
          <div className="compact-body">
            {card?.role && <div className="role-only">{card.role}</div>}
            <div className="desc">
              <ChatMarkdown content={description} wrap={false} />
            </div>
            {(contacts.phone || contacts.email) && (
              <div className="agent-contact-links">
                {contacts.phone && <a href={`tel:${contacts.phone}`}>{contacts.phone}</a>}
                {contacts.email && (
                  <a href={`mailto:${contacts.email.split("@").map(encodeURIComponent).join("@")}`}>
                    {contacts.email}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

export function Popup({
  agent,
  settings,
  session,
  anchor,
  signal,
  close,
  ready,
  layout,
}: PopupProps) {
  const popup = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const sending = useRef<AbortController | null>(null);
  const [messages, setMessages] = useState(session.history);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [live, setLive] = useState("");
  const [error, setError] = useState(agent.error || "");
  const [greeting, setGreeting] = useState(
    session.history.length === 0 ? stringSetting(settings, "greeting") : "",
  );
  const [panel, setPanel] = useState(false);

  function clear() {
    sending.current?.abort();
    sending.current = null;
    session.clear();
    setMessages([]);
    setLive("");
    setLoading(false);
    setGreeting("");
    setError(agent.error || "");
  }

  async function send(text: string) {
    text = text.trim();
    if (!text || sending.current || !agent.endpoint || signal.aborted) return;
    const request = new AbortController();
    sending.current = request;
    setError("");
    setDraft("");
    setLoading(true);
    setLive("");
    session.append("user", text);
    setMessages(session.history);
    const abort = () => request.abort();
    signal.addEventListener("abort", abort, { once: true });
    const stillActive = () =>
      !request.signal.aborted && sending.current === request;
    await streamMessage(
      agent.endpoint,
      {
        message: text,
        assistant_id: agent.id,
        context_id: session.contextId,
        history: session.history,
        sourceContext: sourceContextPart(anchor, settings.source_context),
        metadata: {
          sourceChannel:
            stringSetting(settings, "source_channel") || sourceChannel(),
          sourceTrigger: sourceTrigger(
            anchor,
            settings.source_trigger,
            settings.source_trigger_selector,
          ),
          flowProfile: "focus-chat",
        },
      },
      (value) => {
        if (stillActive()) setLive(value);
      },
      (answer, contextId) => {
        if (!stillActive()) return;
        session.remember(contextId);
        session.append("assistant", answer);
        setMessages(session.history);
        setLive("");
      },
      (error) => {
        if (stillActive())
          setError("Unable to get a response. Please try again.");
      },
      request.signal,
      {
        dialect: "inhotel",
        streaming: agent.streaming ?? streamSetting(settings.stream),
        responseMode: "final",
        silenceMs: 120000,
      },
    );
    signal.removeEventListener("abort", abort);
    if (stillActive()) {
      sending.current = null;
      setLoading(false);
    }
  }

  useLayoutEffect(() => {
    if (popup.current) ready(popup.current, send, clear);
    input.current?.focus({ preventScroll: true });
    return () => {
      sending.current?.abort();
    };
  }, []);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
    layout();
  }, [messages, loading, live, panel, error]);
  useEffect(() => {
    const event = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", event);
    return () => document.removeEventListener("keydown", event);
  }, [close]);

  return (
    <>
      <div
        ref={popup}
        className="ih-popup"
        role="dialog"
        aria-modal="false"
        aria-label={stringSetting(settings, "title")}
        style={styles(settings)}
        data-brand-color={stringSetting(settings, "header_background_color")}
        data-agent-panel={panel ? "open" : undefined}
      >
        <header className="ih-header">
          <button
            type="button"
            className={"ih-avatar-btn header-icon" + (panel ? " active" : "")}
            title="Toggle agent panel"
            aria-label="Toggle agent panel"
            aria-expanded={panel}
            onClick={() => setPanel((value) => !value)}
          >
            <AvatarIcon />
          </button>
          <div className="ih-title">{stringSetting(settings, "title")}</div>
          <div className="ih-header-spacer" />
          <button
            type="button"
            className="ih-clear-history header-icon"
            title="Clear history"
            aria-label="Clear history"
            style={{
              display: messages.some((message) => message.role === "user")
                ? undefined
                : "none",
            }}
            onClick={clear}
          >
            <ClearIcon />
          </button>
          <button
            type="button"
            className="ih-close header-icon"
            title="Close"
            aria-label="Close"
            onClick={close}
          >
            <CloseIcon width={24} height={24} />
          </button>
        </header>
        <div
          className="ih-body"
          ref={body}
          role="log"
          aria-live="polite"
          onClick={() => {
            if (
              panel &&
              popup.current?.parentElement?.querySelector(
                '.agent-panel[data-placement="overlay"]',
              )
            ) {
              setPanel(false);
            }
          }}
        >
          {greeting && (
            <div className="ih-msg assistant greeting">{greeting}</div>
          )}
          {messages.map((message, index) => (
            <div className={"ih-msg " + message.role} key={index}>
              {message.role === "user" ? (
                message.content
              ) : (
                <ChatMarkdown content={message.content} wrap={false} />
              )}
            </div>
          ))}
          {loading && !live && (
            <div
              className="ih-msg assistant typing"
              aria-label="Waiting for the assistant"
            >
              <span className="typing-dots">
                <span />
                <span />
                <span />
              </span>
            </div>
          )}
          {loading && live && (
            <div className="ih-msg assistant streaming">{live}</div>
          )}
          {error && (
            <div className="ih-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <div className="ih-input-area">
          <div className="ih-input">
            <textarea
              ref={input}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={stringSetting(settings, "input_message_placeholder")}
              aria-label="Ask a question"
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
            />
            <SendButton
              native
              type="button"
              className="ih-send"
              disabled={loading || !agent.endpoint}
              aria-label="Send"
              title="Send"
              onClick={() => void send(draft)}
              iconWidth={20}
              iconHeight={20}
              iconFill="currentColor"
            />
          </div>
          <div className="ih-branding">
            {agent.provider && (
              <InhotelBranding
                text="Powered by"
                name={agent.provider.organization}
                linkUrl={agent.provider.url}
                color="inherit"
              />
            )}
          </div>
        </div>
      </div>
      {panel && <AgentPanel agent={agent} settings={settings} />}
    </>
  );
}
