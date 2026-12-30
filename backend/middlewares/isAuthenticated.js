import { readSession } from '../utils/session.js';

// A valid session cookie is required. Tokens issued before the account's last
// password change, or for an account that no longer exists, are refused.
export const isAuthenticated = async (req, res, next) => {
  try {
    const token = req.cookies.token;
    if (!token) {
      return res.status(401).json({
        message: "User is not authenticated.",
        success: false
      })
    }
    const decoded = await readSession(token);
    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired session. Please log in again.",
      });
    }
    req.id = decoded.userId;
    // Only demo login issues tokens with this claim (see middlewares/demoGuard.js)
    req.isDemo = decoded.demo === true;
    next();
  } catch (error) {
    next(error);
  }
}
// Optional auth: attaches req.id when a valid token cookie is present but
// never rejects — used by public read endpoints so guests can browse while
// logged-in users still get personalized responses (e.g. own bookmarks).
export const optionalAuth = async (req, res, next) => {
  try {
    const decoded = await readSession(req.cookies.token);
    if (decoded) {
      req.id = decoded.userId;
      req.isDemo = decoded.demo === true;
    }
  } catch {
    // treat as guest
  }
  next();
};
