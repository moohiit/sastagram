// Optional crash reporting. Set VITE_ERROR_REPORT_URL at build time and the
// error boundaries POST a small JSON report there; leave it unset and nothing
// is ever sent. The usual value is "/api/v1/client-error", which the backend
// relays to its own ERROR_WEBHOOK_URL so no webhook address ships in the bundle.
const endpoint = import.meta.env.VITE_ERROR_REPORT_URL;

const clip = (value, max) => (typeof value === 'string' ? value.slice(0, max) : undefined);

export const reportClientError = (error, info = {}) => {
  if (!endpoint) return;
  try {
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        message: clip(String(error?.message || error || 'Unknown error'), 500),
        stack: clip(error?.stack, 4000),
        componentStack: clip(info.componentStack, 2000),
        url: clip(window.location.href, 300),
      }),
    }).catch(() => {});
  } catch {
    // Reporting must never make a crash worse
  }
};
