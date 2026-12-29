import { MediaCleanup } from "../models/mediaCleanup.model.js";
import { destroyUploadedMedia } from "../demo/media.js";

// A little past the 24 hours a story is shown for, so the picture never goes
// before the story does.
export const STORY_MEDIA_GRACE_MS = 24 * 60 * 60 * 1000 + 10 * 60 * 1000;

/** Remember to delete this Cloudinary URL after `deleteAfter`. Best-effort. */
export const scheduleMediaCleanup = async (url, deleteAfter) => {
  if (!url) return;
  try {
    await MediaCleanup.create({ url, deleteAfter });
  } catch (error) {
    console.error("Could not schedule media cleanup:", error.message);
  }
};

/**
 * Delete what is due (up to `batch` items a run). destroyUploadedMedia skips
 * anything that is not in this app's Cloudinary cloud and all seed media.
 * Returns how many rows were handled.
 */
export const sweepExpiredMedia = async ({ batch = 100, now = new Date() } = {}) => {
  const due = await MediaCleanup.find({ deleteAfter: { $lte: now } })
    .sort({ deleteAfter: 1 })
    .limit(batch)
    .lean();
  if (due.length === 0) return 0;
  await destroyUploadedMedia(due.map((d) => d.url));
  await MediaCleanup.deleteMany({ _id: { $in: due.map((d) => d._id) } });
  return due.length;
};

/** Run the sweep now and every 15 minutes while the server is up. */
export const startMediaCleanup = () => {
  const run = () =>
    sweepExpiredMedia().catch((error) =>
      console.error("Media cleanup failed:", error.message)
    );
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, 15 * 60 * 1000).unref();
};
