import type { Page } from "@playwright/test";
import path from "node:path";

// Browser injection with a URL exercises the same sibling-runtime resolution
// as a real classic-script installation. Historical fixtures stay inline.
export async function addFocusChatScript(page: Page, script: string) {
  if (!script.includes("dist/")) return page.addScriptTag({ path: script });
  const directory = path.dirname(script);
  const origin = new URL(page.url()).origin;
  const assetPath = "/focus-chat-test-dist/";
  await page.route(origin + assetPath + "*", route => {
    const filename = path.basename(new URL(route.request().url()).pathname);
    return route.fulfill({ path: path.join(directory, filename), contentType: "application/javascript" });
  });
  return page.addScriptTag({ url: origin + assetPath + path.basename(script) });
}
