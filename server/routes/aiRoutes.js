import express from "express";
import { getAIStatus, chatBookAssistant } from "../controllers/aiController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

/**
 * AI Service Health & Configuration Status
 * GET /api/ai/status
 * Protected: Requires valid authentication token
 */
router.get("/status", protect, getAIStatus);

/**
 * AI Book Assistant Conversational Chat
 * POST /api/ai/chat
 * Protected: Student only
 */
router.post("/chat", protect, authorize("student"), chatBookAssistant);

export default router;
