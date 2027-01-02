import { Notification } from "../models/notification.model.js";
import { emitToUser, isUserOnline } from "../socket.io/socket.io.js";
import { isPushEnabled, sendPushTo } from "./webPush.js";
import { isSilentInDemo } from "../demo/registry.js";
import { isBlockedEitherWay } from "./visibility.js";

// Persist a notification and push it live if the recipient is online.
// Never throws — a failed notification must not fail the triggering action.
export const notify = async ({ recipient, sender, type, post = null, text = "" }) => {
  try {
    if (recipient.toString() === sender.toString()) return;
    // Nothing the shared demo account does notifies real people, and sample
    // accounts never receive notifications.
    if (await isSilentInDemo(recipient, sender)) return;
    // Nobody hears from someone they blocked, or who blocked them: no saved
    // notification, no live event, no push.
    if (await isBlockedEitherWay(recipient, sender)) return;
    const notification = await Notification.create({ recipient, sender, type, post, text });
    await notification.populate({ path: "sender", select: "username profilePicture" });

    // Room emit — routed across instances by the Redis adapter; must not be
    // gated on the local presence map.
    emitToUser(recipient.toString(), "notification", notification);
    if (!isUserOnline(recipient.toString()) && isPushEnabled()) {
      // Recipient is offline — try web push. Never let a push failure
      // propagate to the caller.
      try {
        await sendPushTo(recipient, {
          title: "SastaGram",
          body: `${notification.sender.username} ${text || "interacted with you"}`,
          url: "/notifications",
        });
      } catch (error) {
        console.error("push notify failed:", error.message);
      }
    }
  } catch (error) {
    console.error("notify failed:", error.message);
  }
};
