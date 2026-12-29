import mongoose from "mongoose";

// Media to delete from Cloudinary later. Stories are removed by a MongoDB
// TTL index 24 hours after they are posted, which deletes the database row
// but not the picture; each story's picture is listed here at upload time
// and removed by utils/mediaCleanup.js once the story has expired.
const mediaCleanupSchema = new mongoose.Schema({
  url: { type: String, required: true },
  deleteAfter: { type: Date, required: true },
});

mediaCleanupSchema.index({ deleteAfter: 1 });

export const MediaCleanup = mongoose.model("MediaCleanup", mediaCleanupSchema);
