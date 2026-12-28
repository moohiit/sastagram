import rateLimit from "express-rate-limit";

// Rules for the shared demo account (see backend/demo/world.js).
//
// The demo account is a private sandbox inside the real app:
//  - it cannot change its password, profile, avatar or privacy, delete
//    itself, accept followers, or subscribe to push;
//  - it comments only on its own posts and messages only the sample accounts;
//  - it never sends follow requests to private accounts;
//  - nobody can follow it, message it or add it to a group.
// Sample accounts are ordinary public accounts that nobody logs into: they
// can be followed, liked and commented on, but they take no messages.
//
// req.isDemo comes from the session token, which only demo login issues.

export const DEMO_REFUSAL = "That's switched off in the demo. Create a free account to try it.";

export const refuseDemo = (res, message = DEMO_REFUSAL) =>
  res.status(403).json({ success: false, demo: true, message });

// Route guard: put after isAuthenticated on anything the demo account may not do.
export const blockDemo = (req, res, next) => (req.isDemo ? refuseDemo(res) : next());

// Uploads by the demo account come from anonymous visitors, so they share one
// hourly budget on top of the normal size limits. Sits before multer, so a
// refused upload is never read into memory.
export const demoUploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.isDemo || process.env.NODE_ENV === "test",
  keyGenerator: () => "demo-account",
  message: {
    success: false,
    demo: true,
    message: "The demo account has posted a lot in the last hour. Create a free account to keep going.",
  },
});
