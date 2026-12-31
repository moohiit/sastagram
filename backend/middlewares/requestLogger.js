// One short line per API request, written when the response is sent:
//   GET /api/v1/post/all 200 34ms
// Only the method, the path (no query string), the status and the time are
// logged: never headers, cookies, tokens, bodies or who made the request.
// Static files, the single-page app and /healthz are skipped, and nothing is
// logged under test. REQUEST_LOG=off turns it off.
const requestLogger = (req, res, next) => {
  if (!req.path.startsWith("/api/")) return next();
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    // originalUrl keeps the mount path (/api/v1/...); drop the query string
    const path = req.originalUrl.split("?")[0].slice(0, 200);
    console.log(`${req.method} ${path} ${res.statusCode} ${Math.round(ms)}ms`);
  });
  return next();
};

export const requestLoggingEnabled = () =>
  process.env.NODE_ENV !== "test" && process.env.REQUEST_LOG !== "off";

export default requestLogger;
