// Optional error reporting, with no extra dependency and no account needed.
//
// When ERROR_WEBHOOK_URL is set, server errors (and browser crashes relayed
// through POST /api/v1/client-error) are sent to that URL as one JSON POST:
//   { text, content, app, environment, source, message, stack, context, time }
// `text` and `content` both hold a one-line summary, which is the field chat
// webhooks display. When the variable is not set, nothing here does anything.
//
// Reports are deduplicated and capped so a crash loop or an abusive client
// cannot flood the receiver.

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 20;
const DEDUPE_MS = 5 * 60 * 1000;
const SEND_TIMEOUT_MS = 5000;

let windowStart = 0;
let sentInWindow = 0;
const lastSent = new Map(); // fingerprint -> time

export const isErrorReportingEnabled = () => Boolean(process.env.ERROR_WEBHOOK_URL);

const clip = (value, max) => (typeof value === "string" ? value.slice(0, max) : undefined);

// Resolves to true when a report was delivered. Never throws.
export const reportError = async (error, context = {}) => {
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return false;
  try {
    const { source = "backend", ...details } = context;
    const message = clip(String(error?.message || error || "Unknown error"), 500);
    const now = Date.now();
    if (now - windowStart > WINDOW_MS) {
      windowStart = now;
      sentInWindow = 0;
      lastSent.clear();
    }
    const fingerprint = `${source}:${message}`;
    if (lastSent.has(fingerprint) && now - lastSent.get(fingerprint) < DEDUPE_MS) return false;
    if (sentInWindow >= MAX_PER_WINDOW) return false;
    sentInWindow += 1;
    lastSent.set(fingerprint, now);

    const environment = process.env.NODE_ENV || "development";
    const summary = `[SastaGram ${environment}] ${source}: ${message}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: summary,
        content: summary,
        app: "sastagram",
        environment,
        source,
        message,
        stack: clip(error?.stack, 4000),
        context: details,
        time: new Date(now).toISOString(),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return response.ok;
  } catch (sendError) {
    console.error("Error report could not be sent:", sendError.message);
    return false;
  }
};

// Test hook: forget what was sent.
export const resetErrorReporter = () => {
  windowStart = 0;
  sentInWindow = 0;
  lastSent.clear();
};
