export type Settings = Record<string, unknown>;

export const DEFAULTS: Settings = {
  font_family: "",
  header_color: "white",
  header_background_color: "#465EA4",
  header_icon_hover_background_color: "#34457A",
  title: "Ask a question",
  title_font_weight: "500",
  title_font_size: "16px",
  body_background_color: "#F0F0F0",
  message_font_size: "15px",
  assistant_message_color: "#0F0F0F",
  assistant_message_background_color: "#FBFBFB",
  user_message_color: "white",
  user_message_background_color: "#465EA4",
  input_font_size: "15px",
  input_color: "#0F0F0F",
  input_background_color: "white",
  input_message_placeholder: "Ask me anything...",
  input_message_placeholder_color: "#A6A6A6",
  send_button_background_color: "#465EA4",
  send_button_hover_background_color: "#34457A",
  send_button_icon_color: "white",
  branding_color: "#424242",
  greeting: "",
  contact_phone: "",
  contact_email: "",
  stream: true,
  source_channel: "",
  source_context: "",
  source_trigger_selector: "",
};

const aliases: Record<string, string[]> = {
  title: ["chat_header_title_text"],
  greeting: ["greeting_text"],
  font_family: ["chat_font_family"],
  header_color: ["chat_header_text_color", "title_color"],
  header_background_color: [
    "chat_header_background_color",
    "title_background_color",
    "color",
  ],
  header_icon_hover_background_color: [
    "chat_header_icon_hover_background_color",
    "header_icon_hover_color",
  ],
  title_font_weight: ["chat_header_title_font_weight"],
  title_font_size: ["chat_header_title_font_size"],
  body_background_color: ["chat_body_background_color"],
  message_font_size: ["chat_message_font_size"],
  assistant_message_color: [
    "chat_assistant_message_text_color",
    "assistant_message_text_color",
  ],
  assistant_message_background_color: [
    "chat_assistant_message_background_color",
    "assistant_message_bg_color",
  ],
  user_message_color: [
    "chat_user_message_text_color",
    "user_message_text_color",
  ],
  user_message_background_color: [
    "chat_user_message_background_color",
    "user_message_bg_color",
  ],
  input_color: ["chat_input_text_color", "input_text_color"],
  input_background_color: ["chat_input_background_color"],
  input_message_placeholder: [
    "chat_input_message_placeholder_text",
    "new_message_placeholder",
  ],
  input_message_placeholder_color: ["chat_input_message_placeholder_color"],
  input_font_size: ["chat_input_font_size"],
  send_button_background_color: ["chat_send_button_background_color"],
  send_button_hover_background_color: [
    "chat_send_button_hover_background_color",
    "send_hover_background_color",
  ],
  send_button_icon_color: ["chat_send_button_icon_color"],
  branding_color: ["chat_branding_text_color"],
  stream: ["streaming"],
};

function camel(key: string) {
  return key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}
function formats(key: string) {
  return [key, camel(key), key.replace(/_/g, "-")];
}

export function getAttributeValue(
  element: Element | null,
  key: string,
): string | null {
  for (const name of formats(key)) {
    const value = element?.getAttribute?.(name);
    if (value !== null && value !== undefined) return value;
  }
  return null;
}

export function getConfigValue(
  config: unknown,
  key: string,
  defaultValue?: unknown,
): unknown {
  if (config && typeof config === "object") {
    for (const name of formats(key)) {
      if (Object.hasOwn(config, name)) return (config as Settings)[name];
    }
  }
  if (defaultValue !== undefined) return defaultValue;
  if (Object.hasOwn(DEFAULTS, key)) return DEFAULTS[key];
  const canonical = Object.keys(aliases).find((name) =>
    aliases[name].includes(key),
  );
  return canonical ? DEFAULTS[canonical] : undefined;
}

export function readJson(
  raw: string | null,
  root: Document = document,
): Settings {
  try {
    if (!raw?.trim()) return {};
    const value = raw.trim().startsWith("#")
      ? root.querySelector(raw.trim())?.textContent
      : raw;
    const result = JSON.parse(value || "{}");
    return result && typeof result === "object" && !Array.isArray(result)
      ? result
      : {};
  } catch {
    return {};
  }
}

export function resolveCss(value: unknown, element: Element): unknown {
  if (typeof value === "string") {
    const style = getComputedStyle(element);
    let result = value;
    for (let attempt = 0; attempt < 10; attempt++) {
      const next = result.replace(
        /var\((--[^,)]+)(?:,\s*([^)]+))?\)/g,
        (whole, name, fallback) =>
          style.getPropertyValue(name.trim()).trim() || fallback || whole,
      );
      if (next === result) break;
      result = next;
    }
    return result;
  }
  if (Array.isArray(value))
    return value.map((item) => resolveCss(item, element));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        resolveCss(entry, element),
      ]),
    );
  return value;
}

export function canonicalize(config: Settings): Settings {
  const result: Settings = {};
  const keys = new Set(
    Object.keys(config).map((key) =>
      key
        .replace(/([A-Z])/g, "_$1")
        .replace(/-/g, "_")
        .toLowerCase(),
    ),
  );
  for (const key of [...keys, ...Object.keys(aliases)]) {
    const candidates = [key, ...(aliases[key] || [])];
    for (const candidate of candidates) {
      const found = formats(candidate).find((name) =>
        Object.hasOwn(config, name),
      );
      if (found !== undefined) {
        result[key] = config[found];
        break;
      }
    }
  }
  return result;
}

export function elementConfig(element: Element): Settings {
  const attrs: Settings = {};
  for (const key of [
    ...Object.keys(DEFAULTS),
    ...Object.keys(aliases).flatMap((key) => aliases[key]),
    "source_trigger",
    "agent_card_url",
    "context_key",
    "color",
  ]) {
    const value = getAttributeValue(element, key);
    if (value !== null) attrs[key] = value;
  }
  return {
    ...canonicalize(readJson(element.getAttribute("config"))),
    ...canonicalize(attrs),
  };
}

export function triggerConfig(trigger: Element): Settings {
  const attrs: Settings = {};
  for (const attr of trigger.attributes) {
    if (!attr.name.startsWith("data-focus-chat-")) continue;
    const key = attr.name.slice("data-focus-chat-".length);
    if (["config", "trigger", "launch"].includes(key)) continue;
    attrs[key] = attr.value;
  }
  return {
    ...canonicalize(readJson(trigger.getAttribute("data-focus-chat-config"))),
    ...canonicalize(attrs),
  };
}

export function effectiveConfig(
  card: Settings,
  prefetched: Settings,
  explicit: Settings,
  element: Element,
): Settings {
  const merged = {
    ...DEFAULTS,
    ...canonicalize(card),
    ...canonicalize(prefetched),
    ...canonicalize(explicit),
  };
  return resolveCss(merged, element) as Settings;
}

export function stringSetting(config: Settings, key: string): string {
  const value = config[key];
  if (typeof value === "string" || typeof value === "number")
    return String(value).trim();
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const localized = value as Record<string, unknown>;
    const lang = document.documentElement.lang || navigator.language || "en";
    return String(
      localized[lang] || localized[lang.split("-")[0]] || localized.en || "",
    );
  }
  return "";
}

export function streamSetting(value: unknown): boolean {
  return value !== false && value !== "false" && value !== "0";
}
