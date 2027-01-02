import express from "express";
import { isAuthenticated } from "../middlewares/isAuthenticated.js";
import { PushSubscription } from "../models/pushSubscription.model.js";
import { isKnownPushEndpoint, isPushEnabled } from "../utils/webPush.js";
import { blockDemo } from "../middlewares/demoGuard.js";

const router = express.Router();

// Public: the frontend asks whether push is configured before showing any UI.
router.get("/public-key", (req, res) => {
  if (!isPushEnabled()) {
    return res.status(200).json({ success: true, enabled: false });
  }
  return res.status(200).json({
    success: true,
    enabled: true,
    key: process.env.VAPID_PUBLIC_KEY,
  });
});

// Body is the browser's PushSubscription JSON: { endpoint, keys: { p256dh, auth } }
// blockDemo: a visitor's browser must not receive the shared demo account's pushes
router.post("/subscribe", isAuthenticated, blockDemo, async (req, res) => {
  try {
    const { endpoint, keys } = req.body || {};
    const key = (value) => typeof value === "string" && value.length > 0 && value.length <= 200;
    if (!endpoint || !key(keys?.p256dh) || !key(keys?.auth)) {
      return res.status(400).json({ success: false, message: "Invalid subscription" });
    }
    // Only the browsers' own push services (utils/webPush.js): the server
    // posts to this address, so it must not point anywhere else.
    if (!isKnownPushEndpoint(endpoint)) {
      return res.status(400).json({ success: false, message: "Unsupported push service" });
    }
    // An endpoint already registered to another account may only be re-claimed
    // by a caller presenting the same browser keys (i.e. the same browser
    // switching accounts). Knowing an endpoint URL alone must not be enough to
    // redirect someone else's notifications.
    const existing = await PushSubscription.findOne({ endpoint });
    if (
      existing &&
      existing.user.toString() !== req.id &&
      (existing.keys?.p256dh !== keys.p256dh || existing.keys?.auth !== keys.auth)
    ) {
      return res
        .status(403)
        .json({ success: false, message: "Subscription belongs to another account" });
    }
    await PushSubscription.findOneAndUpdate(
      { endpoint },
      { user: req.id, endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.status(201).json({ success: true, message: "Subscribed to push notifications" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
});

router.delete("/unsubscribe", isAuthenticated, async (req, res) => {
  try {
    const { endpoint } = req.body || {};
    if (typeof endpoint !== "string" || !endpoint) {
      return res.status(400).json({ success: false, message: "Endpoint is required" });
    }
    await PushSubscription.deleteOne({ endpoint, user: req.id });
    return res.status(200).json({ success: true, message: "Unsubscribed from push notifications" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export default router;
