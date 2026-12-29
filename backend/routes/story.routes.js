import express from "express";
import { addNewStory, deleteStory, getStoriesFeed, markStorySeen, replyToStory } from '../controllers/story.controller.js';
import { isAuthenticated } from "../middlewares/isAuthenticated.js";
import { imageUpload, uploadLimiter } from '../middlewares/multer.js';
import { demoUploadLimiter } from '../middlewares/demoGuard.js';

const router = express.Router();

router.post('/', isAuthenticated, demoUploadLimiter, uploadLimiter, imageUpload.single('image'), addNewStory);
router.get('/feed', isAuthenticated, getStoriesFeed);
router.patch('/:id/seen', isAuthenticated, markStorySeen);
router.post('/:id/reply', isAuthenticated, replyToStory);
router.delete('/:id', isAuthenticated, deleteStory);

export default router;
