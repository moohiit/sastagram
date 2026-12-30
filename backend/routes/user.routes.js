import express from 'express';
import {
  editProfile,
  followOrUnfollow,
  getFollowers,
  getFollowing,
  getProfile,
  getMe,
  searchUsers,
  getSuggestedUsers,
  login, logout, register,
  searchProfile,
  changePassword,
  setPrivacy,
  getFollowRequests,
  acceptFollowRequest,
  declineFollowRequest,
  blockUser,
  unblockUser,
  getBlockedUsers,
  deleteAccount,
  demoLogin,
  forgotPassword,
  resetPassword,
  } from '../controllers/user.controller.js';
import { isAuthenticated, optionalAuth } from '../middlewares/isAuthenticated.js';
import { imageUpload, uploadLimiter } from '../middlewares/multer.js';
import { blockDemo } from '../middlewares/demoGuard.js';

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
// One-click demo: resets the shared demo account, then logs in as it
router.post('/demo-login', demoLogin);
router.post('/password/forgot', forgotPassword);
router.post('/password/reset', resetPassword);
router.post('/logout', logout);
router.get('/me', isAuthenticated, getMe);
router.get('/search', optionalAuth, searchUsers);
router.get('/:id/profile', optionalAuth, getProfile);
// blockDemo: the shared demo account keeps its profile, password and privacy
router.post('/profile/edit', isAuthenticated, blockDemo, uploadLimiter, imageUpload.single('profilePicture'), editProfile);
router.get('/suggested',isAuthenticated, getSuggestedUsers)
router.post('/followorunfollow/:id', isAuthenticated, followOrUnfollow);
router.get('/search/:id', optionalAuth, searchProfile);
router.post('/password/change', isAuthenticated, blockDemo, changePassword);
router.patch('/privacy', isAuthenticated, blockDemo, setPrivacy);
router.get('/follow-requests', isAuthenticated, getFollowRequests);
router.post('/follow-requests/:id/accept', isAuthenticated, blockDemo, acceptFollowRequest);
router.post('/follow-requests/:id/decline', isAuthenticated, declineFollowRequest);
router.post('/block/:id', isAuthenticated, blockUser);
router.post('/unblock/:id', isAuthenticated, unblockUser);
router.get('/blocked', isAuthenticated, getBlockedUsers);
router.delete('/account', isAuthenticated, blockDemo, deleteAccount);
router.get('/:id/followers', optionalAuth, getFollowers);
router.get("/:id/following", optionalAuth, getFollowing);

export default router;