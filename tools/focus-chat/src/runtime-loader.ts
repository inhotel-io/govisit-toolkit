import { version } from "../package.json";
import type * as ChatRuntime from "./overlay";

// Capture the original classic script URL before document.currentScript changes.
const loaderScript = document.currentScript as HTMLScriptElement | null;
const scriptUrl = loaderScript?.src;
const scriptNonce = loaderScript?.nonce;
const runtimeName = "__InhotelFocusChatRuntime_" + version.replaceAll(".", "_");
const runtimeFile = `focus-chat-runtime-v${version}.min.js`;
const globals = window as typeof window & Record<string, typeof ChatRuntime | undefined>;
let pending: Promise<typeof ChatRuntime> | undefined;

export function loadChatRuntime(): Promise<typeof ChatRuntime> {
  if (globals[runtimeName]) return Promise.resolve(globals[runtimeName]);
  if (pending) return pending;
  if (!scriptUrl) return Promise.reject(new Error("Focus Chat requires an external script URL"));

  const directory = new URL(".", scriptUrl);
  // The mutable CDN alias must resolve the same version as this launcher.
  const runtimeDirectory = directory.pathname.endsWith("/focus-chat/latest/")
    ? new URL(`../v${version}/`, directory)
    : directory;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL(runtimeFile, runtimeDirectory).href;
    if (scriptNonce) script.nonce = scriptNonce;
    const fail = () => {
      script.remove();
      pending = undefined;
      reject(new Error("Focus Chat runtime failed to load"));
    };
    script.addEventListener("error", fail, { once: true });
    script.addEventListener("load", () => {
      const runtime = globals[runtimeName];
      if (runtime) resolve(runtime);
      else fail();
    }, { once: true });
    document.head.append(script);
  });
  return pending;
}
