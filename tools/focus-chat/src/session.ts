import type { ChatMessage } from "../vendor/shared-chat/helpers/a2a-client";

const globalKey = "inhotel_global_history";

function readHistory(storage: Storage, key: string): ChatMessage[] {
  try {
    const value = JSON.parse(storage.getItem(key) || "[]");
    return Array.isArray(value)
      ? value.filter(
          (message) =>
            message &&
            ["user", "assistant"].includes(message.role) &&
            typeof message.content === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export class FocusSession {
  readonly historyKey: string;
  readonly contextIdKey: string;
  history: ChatMessage[];
  contextId: string | null = null;

  constructor(
    readonly agentId: string,
    contextKey: string,
  ) {
    this.historyKey = "inhotel_history_" + agentId + "_" + contextKey;
    this.contextIdKey = "inhotel_contextId_" + agentId + "_" + contextKey;
    this.history = [];
    try {
      this.history = readHistory(sessionStorage, this.historyKey);
      this.contextId = sessionStorage.getItem(this.contextIdKey);
    } catch {
      /* storage may be disabled */
    }
  }

  append(role: ChatMessage["role"], content: string) {
    const entry = { role, content, timestamp: new Date().toISOString() };
    this.history = [...this.history, entry].slice(-20);
    try {
      sessionStorage.setItem(this.historyKey, JSON.stringify(this.history));
      const global = readHistory(localStorage, globalKey);
      localStorage.setItem(
        globalKey,
        JSON.stringify(
          [
            ...global,
            {
              ...entry,
              assistant_id: role === "assistant" ? this.agentId : null,
            },
          ].slice(-2000),
        ),
      );
    } catch {
      /* storage may be disabled */
    }
  }

  remember(contextId?: string) {
    if (!contextId || this.contextId) return;
    this.contextId = contextId;
    try {
      sessionStorage.setItem(this.contextIdKey, contextId);
    } catch {
      /* storage may be disabled */
    }
  }

  clear() {
    this.history = [];
    this.contextId = null;
    try {
      sessionStorage.removeItem(this.historyKey);
      sessionStorage.removeItem(this.contextIdKey);
      const global = readHistory(localStorage, globalKey).filter(
        (entry) =>
          (entry as ChatMessage & { assistant_id?: string }).assistant_id !==
          this.agentId,
      );
      localStorage.setItem(globalKey, JSON.stringify(global));
    } catch {
      /* storage may be disabled */
    }
  }
}
