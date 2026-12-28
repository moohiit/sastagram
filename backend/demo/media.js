import sharp from "sharp";
import cloudinary from "../utils/cloudinary.js";
import { DemoMedia } from "../models/demoMedia.model.js";

// Seed media for the demo world.
//
// Sources:
//  - Photos come from Lorem Picsum (https://picsum.photos) by fixed id.
//    Picsum serves photographs from Unsplash, whose licence allows free use,
//    copying and redistribution without asking permission.
//  - The one video is the sample clip Cloudinary publishes on its public
//    "demo" cloud for documentation and examples, resized to 640px.
//
// When Cloudinary credentials are configured the files are copied once into
// this app's own Cloudinary account (folder SEED_FOLDER), so the live site
// does not depend on those hosts afterwards. Without credentials (tests,
// local preview) the source URLs are used as they are.

export const SEED_FOLDER = "sastagram-demo";
// Tag put on everything the demo account uploads, so leftovers are easy to
// find in the Cloudinary media library.
export const DEMO_UPLOAD_TAG = "sastagram-demo-upload";

const photo = (id, width = 1080, height = 1080) =>
  `https://picsum.photos/id/${id}/${width}/${height}`;

export const SEED_MEDIA = {
  latte: { image: photo(431) },
  waterfall: { image: photo(1039) },
  walk: {
    video: "https://res.cloudinary.com/demo/video/upload/w_640,q_auto/dog.mp4",
    image: "https://res.cloudinary.com/demo/video/upload/w_640/dog.jpg",
  },
  cookies: { image: photo(835) },
  jellyfish: { image: photo(1069) },
  camp: { image: photo(1036) },
  teapot: { image: photo(225) },
  breakfast: { image: photo(493) },
  pug: { image: photo(1025) },
  petunias: { image: photo(152) },
  peaks: { image: photo(29) },
  strawberries: { image: photo(1080) },
  redTable: { image: photo(63) },
  puppy: { image: photo(237) },
  lane: { image: photo(1047) },
  valley: { image: photo(1015) },
  onions: { image: photo(292) },
  pourOver: { image: photo(1060) },
  forest: { image: photo(10) },
  sea: { image: photo(16) },
  // Stories are portrait
  storySteam: { image: photo(365, 720, 1280) },
  storyCup: { image: photo(63, 720, 1280) },
  storyFalls: { image: photo(15, 720, 1280) },
  storyPug: { image: photo(1062, 720, 1280) },
  storyBerries: { image: photo(429, 720, 1280) },
};

const DOWNLOAD_TIMEOUT_MS = 20_000;
const DOWNLOAD_MAX_BYTES = 20 * 1024 * 1024;
const COPY_CONCURRENCY = 4;
const RETRY_AFTER_MS = 10 * 60 * 1000;

export const isCloudinaryConfigured = () =>
  Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );

const remoteSeedUrls = new Set(
  Object.values(SEED_MEDIA).flatMap((item) => [item.image, item.video].filter(Boolean))
);

// True for any URL that belongs to the seed set, in either form. Seed media
// is shared by every reset and must never be deleted from Cloudinary.
export const isSeedMediaUrl = (url) =>
  typeof url === "string" && (url.includes(`/${SEED_FOLDER}/`) || remoteSeedUrls.has(url));

// "https://res.cloudinary.com/<cloud>/image/upload/v1/folder/name.jpg"
//   -> { publicId: "folder/name", resourceType: "image" }
// Null for anything that is not an asset in this app's own Cloudinary cloud.
export const cloudinaryAsset = (url) => {
  const match = /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video)\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i.exec(
    url || ""
  );
  if (!match || match[1] !== process.env.CLOUDINARY_CLOUD_NAME) return null;
  return { publicId: match[3], resourceType: match[2] };
};

// Delete media the demo account uploaded (never seed media). Waits a few
// seconds at most; anything slower finishes in the background.
export const destroyUploadedMedia = async (urls, { waitMs = 4000 } = {}) => {
  if (!isCloudinaryConfigured()) return;
  const assets = [...new Set(urls)]
    .filter((url) => url && !isSeedMediaUrl(url))
    .map(cloudinaryAsset)
    .filter(Boolean);
  if (assets.length === 0) return;
  const work = Promise.allSettled(
    assets.map(({ publicId, resourceType }) =>
      cloudinary.uploader.destroy(publicId, { resource_type: resourceType })
    )
  ).then((results) => {
    for (const result of results) {
      if (result.status === "rejected") {
        console.error("Demo reset: Cloudinary cleanup failed:", result.reason?.message);
      }
    }
  });
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, waitMs).unref())]);
};

const download = async (url, expectedType) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers.get("content-type") || "";
  if (!type.startsWith(expectedType)) throw new Error(`unexpected content type "${type}"`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length === 0 || buffer.length > DOWNLOAD_MAX_BYTES) {
    throw new Error(`unexpected size ${buffer.length}`);
  }
  return buffer;
};

// Stand-in picture for a source that could not be downloaded: the app's
// gradient with a ring, drawn locally. No text, so it needs no fonts.
const placeholderImage = (portrait) => {
  const width = portrait ? 720 : 1080;
  const height = portrait ? 1280 : 1080;
  const radius = Math.round(width * 0.2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="g" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stop-color="#f09433"/>
        <stop offset="0.5" stop-color="#dc2743"/>
        <stop offset="1" stop-color="#bc1888"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <circle cx="${width / 2}" cy="${height / 2}" r="${radius}" fill="none" stroke="#ffffff" stroke-opacity="0.85" stroke-width="${Math.round(radius * 0.18)}"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
};

const uploadBuffer = (buffer, key, resourceType) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: SEED_FOLDER, public_id: key, overwrite: true, resource_type: resourceType },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(buffer);
  });

// Copy one seed item into Cloudinary. A failed download falls back to a
// locally drawn image (a video then becomes a plain image post) and marks the
// result `degraded`, so only a failing Cloudinary upload can make this throw.
const copyToCloudinary = async (key, source) => {
  let degraded = false;
  if (source.video) {
    try {
      const uploaded = await uploadBuffer(await download(source.video, "video/"), key, "video");
      return {
        video: uploaded.secure_url,
        // Cloudinary renders a poster frame when the extension is swapped
        image: uploaded.secure_url.replace(/\.[^/.]+$/, ".jpg"),
        degraded,
      };
    } catch (error) {
      degraded = true;
      console.error(`Demo seed: video "${key}" not copied (${error.message}); using an image instead`);
    }
  }
  let buffer;
  try {
    buffer = await download(source.image, "image/");
  } catch (error) {
    degraded = true;
    console.error(`Demo seed: image "${key}" not downloaded (${error.message}); drawing a placeholder`);
    buffer = await placeholderImage(key.startsWith("story"));
  }
  const uploaded = await uploadBuffer(buffer, key, "image");
  return { image: uploaded.secure_url, degraded };
};

const runPool = async (items, size, worker) => {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      while (queue.length) await worker(queue.shift());
    })
  );
};

let retryAfter = 0;

// Map of media key -> { image, video? } to use for the demo world right now.
// Never throws: whatever cannot be copied keeps its source URL and is tried
// again on a later demo login (at most once every ten minutes).
export const resolveSeedMedia = async () => {
  const media = new Map(Object.entries(SEED_MEDIA).map(([key, item]) => [key, { ...item }]));
  if (!isCloudinaryConfigured()) return media;

  try {
    const stored = await DemoMedia.find({}).lean();
    const have = new Set();
    for (const doc of stored) {
      if (!media.has(doc.key)) continue;
      media.set(doc.key, { image: doc.image, ...(doc.video ? { video: doc.video } : {}) });
      have.add(doc.key);
    }
    const missing = [...media.keys()].filter((key) => !have.has(key));
    if (missing.length === 0 || Date.now() < retryAfter) return media;

    // Only clean copies are remembered. A stand-in is used for this login
    // and the real file is tried again later.
    let failed = false;
    await runPool(missing, COPY_CONCURRENCY, async (key) => {
      try {
        const { degraded, ...copied } = await copyToCloudinary(key, SEED_MEDIA[key]);
        media.set(key, copied);
        if (degraded) {
          failed = true;
          return;
        }
        await DemoMedia.updateOne(
          { key },
          copied.video
            ? { $set: { image: copied.image, video: copied.video } }
            : { $set: { image: copied.image }, $unset: { video: "" } },
          { upsert: true }
        );
      } catch (error) {
        failed = true;
        console.error(`Demo seed: "${key}" not copied to Cloudinary: ${error.message}`);
      }
    });
    if (failed) retryAfter = Date.now() + RETRY_AFTER_MS;
  } catch (error) {
    console.error("Demo seed: media step failed, using source URLs:", error.message);
  }
  return media;
};

// Test hook: forget the retry cooldown.
export const resetSeedMediaRetry = () => {
  retryAfter = 0;
};
