import express from "express";
import { getAIStatus } from "../controllers/aiController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

/**
 * AI Service Health & Configuration Status
 * GET /api/ai/status
 * Protected: Requires valid authentication token
 */
router.get("/status", protect, getAIStatus);

export default router;

