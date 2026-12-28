import mongoose from "mongoose";

// Where each piece of seed media for the demo world ended up after it was
// copied into this app's own Cloudinary account (see backend/demo/media.js).
// Without Cloudinary credentials nothing is stored here.
const demoMediaSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    // Image URL; for a video this is its poster frame
    image: { type: String, required: true },
    video: { type: String },
  },
  { timestamps: true }
);

export const DemoMedia = mongoose.model("DemoMedia", demoMediaSchema);
