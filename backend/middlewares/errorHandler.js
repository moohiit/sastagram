import multer from "multer";
import { reportError } from "../utils/errorReporter.js";
import { IMAGE_LIMIT_MB, VIDEO_LIMIT_MB } from "./multer.js";

// Global error handler — keeps internal details out of responses while the
// full error is still logged server-side.
const errorHandler = (err, req, res, next) => {
  console.error(err);

  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `That file is too large. Photos can be up to ${IMAGE_LIMIT_MB} MB and videos up to ${VIDEO_LIMIT_MB} MB.`
        : err.message;
    return res.status(400).json({ success: false, message });
  }

  if (err.message && err.message.startsWith("Only JPEG")) {
    return res.status(400).json({ success: false, message: err.message });
  }

  if (err.code === 11000) {
    // Mongo duplicate key
    const field = Object.keys(err.keyPattern || {})[0] || "value";
    return res.status(409).json({ success: false, message: `That ${field} is already taken` });
  }

  // Client errors raised by the body parsers (malformed JSON, body too large)
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ success: false, message: "Bad request" });
  }

  // Unexpected error: send it to the error webhook when one is configured
  // (utils/errorReporter.js), with the route pattern rather than the URL.
  res.locals.errorReported = true;
  reportError(err, {
    source: "backend",
    method: req.method,
    route: req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path,
  });
  return res.status(500).json({ success: false, message: "Internal server error" });
};

export default errorHandler;
