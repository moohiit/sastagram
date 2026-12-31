// Render free-tier keep-alive (optional; ShopEase has the same file).
//
// Once this instance is awake it requests the listed public URLs every 10
// minutes from 10:00 to 19:00 IST (04:30-13:30 UTC). A request that arrives
// through Render's proxy resets the 15-minute sleep timer, so the two sites
// keep each other awake through that window. Something outside wakes them
// each morning: the GitHub profile's status check at 10:01 IST and AI
// Playground's daily cron (app/api/cron/wake, between 10:30 and 11:30 IST).
// Outside the window nothing is requested and the instance sleeps until a
// visitor wakes it.
//
// Why 9 hours: Render gives a workspace 750 free instance-hours a month,
// shared by all its free services. Two services awake 9 hours a day use about
// 575 in a 31-day month, which leaves room for visitors at other times. A
// 12-hour window used up the whole month's hours by 31 December 2026, and
// Render suspended every free service until the month ended.
//
// Configure on Render:
//   KEEP_ALIVE_URLS=https://sastagram.mohitpatel.org/healthz,https://shopease.mohitpatel.org/healthz

/** Start and end of the window, in minutes after midnight UTC. */
export const AWAKE_FROM_UTC = 4 * 60 + 30; // 10:00 IST
export const AWAKE_UNTIL_UTC = 13 * 60 + 30; // 19:00 IST

/** True while the keep-alive should be requesting the URLs. */
export function inKeepAliveWindow(date = new Date()) {
  const minute = date.getUTCHours() * 60 + date.getUTCMinutes();
  return minute >= AWAKE_FROM_UTC && minute < AWAKE_UNTIL_UTC;
}

/** Starts the loop for KEEP_ALIVE_URLS (comma-separated); nothing when empty. */
export function startKeepAlive(list = process.env.KEEP_ALIVE_URLS) {
  const urls = String(list || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  if (urls.length === 0) return null;
  const tick = () => {
    if (!inKeepAliveWindow()) return;
    for (const url of urls) {
      fetch(url, { signal: AbortSignal.timeout(60_000) }).catch((error) =>
        console.error(`keep-alive ping failed (${url}):`, error.message)
      );
    }
  };
  tick();
  const timer = setInterval(tick, 10 * 60 * 1000);
  timer.unref();
  console.log(`Keep-alive pinging ${urls.length} URL(s) from 10:00 to 19:00 IST`);
  return timer;
}
