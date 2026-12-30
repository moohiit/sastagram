// Backfill: alt text and search embeddings for posts made before AI was on, or
// whose upload-time enrichment failed. Search and "More like this" can only
// match posts that have an embedding. Safe to re-run: it only touches posts
// that are missing something. Newest posts first, one every few seconds to stay
// inside Gemini's free-tier rate limits.
//
//   node backend/scripts/backfillPostAI.js --dry-run        # count what's missing
//   node backend/scripts/backfillPostAI.js --limit 50       # do the 50 newest
//   node backend/scripts/backfillPostAI.js                  # do all of them
//
// Reads MONGO_URI and GEMINI_API_KEY from .env.
import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";
import { Post } from "../models/post.model.js";
import { isAiEnabled, embedText } from "../utils/gemini.js";
import { describeImage, embeddingTextFor } from "../utils/postAI.js";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const limitAt = args.indexOf("--limit");
const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : Infinity;
const PAUSE_MS = 4500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!dryRun && !isAiEnabled()) {
  console.error("GEMINI_API_KEY is not set.");
  process.exit(1);
}

const missingAlt = { mediaType: { $ne: "video" }, image: { $nin: [null, ""] }, altText: { $in: [null, ""] } };
const missingEmbedding = { $or: [{ embedding: { $exists: false } }, { embedding: { $size: 0 } }] };

await mongoose.connect(process.env.MONGO_URI);
try {
  const [altCount, embCount] = await Promise.all([Post.countDocuments(missingAlt), Post.countDocuments(missingEmbedding)]);
  console.log(`${altCount} image post(s) without alt text, ${embCount} post(s) without an embedding.`);
  if (dryRun) process.exit(0);

  let done = 0;
  let failed = 0;
  const cursor = Post.find({ $or: [missingAlt, missingEmbedding] })
    .select("+embedding caption image video mediaType altText")
    .sort({ _id: -1 })
    .cursor();
  for await (const post of cursor) {
    if (done + failed >= limit) break;
    try {
      let altText = post.altText;
      if (!altText && post.mediaType !== "video" && post.image) {
        const res = await fetch(post.image, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`image download: HTTP ${res.status}`);
        const mime = res.headers.get("content-type") || "image/jpeg";
        altText = await describeImage(Buffer.from(await res.arrayBuffer()), mime);
      }
      const update = {};
      if (altText && altText !== post.altText) update.altText = altText;
      if (!Array.isArray(post.embedding) || post.embedding.length === 0) {
        const text = embeddingTextFor(post.caption, altText);
        if (text) update.embedding = await embedText(text);
      }
      if (Object.keys(update).length) await Post.updateOne({ _id: post._id }, { $set: update });
      done += 1;
      console.log(`${done}. ${post._id} ${update.altText ? "alt text" : ""}${update.altText && update.embedding ? " + " : ""}${update.embedding ? "embedding" : ""}`);
    } catch (error) {
      failed += 1;
      console.error(`   ${post._id} failed: ${error.message}`);
    }
    await sleep(PAUSE_MS);
  }
  console.log(`Finished: ${done} updated, ${failed} failed.`);
} finally {
  await mongoose.disconnect();
}
