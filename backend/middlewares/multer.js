import multer from "multer";
import rateLimit from "express-rate-limit";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

export const IMAGE_LIMIT_MB = 10;
export const VIDEO_LIMIT_MB = 50;

const onlyTypes = (types, message) => (req, file, cb) =>
  types.includes(file.mimetype) ? cb(null, true) : cb(new Error(message));

// Files are held in memory until they are sent on to Cloudinary, so each
// route reads no more than it can use: posts take a video up to 50 MB (the
// image branch of addNewPost still refuses images over 10 MB), everything
// else is images only, up to 10 MB, and multer stops reading beyond that.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: VIDEO_LIMIT_MB * 1024 * 1024, files: 1 },
  fileFilter: onlyTypes(
    [...IMAGE_TYPES, ...VIDEO_TYPES],
    "Only JPEG/PNG/WEBP/GIF images or MP4/MOV/WEBM videos are allowed"
  ),
});

/** Avatars, stories and AI captions: one image, at most 10 MB. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_LIMIT_MB * 1024 * 1024, files: 1 },
  fileFilter: onlyTypes(IMAGE_TYPES, "Only JPEG/PNG/WEBP/GIF images are allowed"),
});

/**
 * Uploads per account per hour, on every upload route. It sits after
 * isAuthenticated (it counts per account) and before multer, so a refused
 * upload is never read into memory. The shared demo account has its own,
 * stricter budget (demoUploadLimiter).
 */
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.isDemo || process.env.NODE_ENV === "test",
  keyGenerator: (req) => `upload:${req.id}`,
  message: {
    success: false,
    message: "You have uploaded a lot in the last hour. Please try again later.",
  },
});

export const isImageFile = (file) => IMAGE_TYPES.includes(file?.mimetype);
export const isVideoFile = (file) => VIDEO_TYPES.includes(file?.mimetype);

export default upload;
