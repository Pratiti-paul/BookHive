import { checkAIHealth } from "../services/aiService.js";

/**
 * @desc    Get Gemini AI service configuration and readiness status
 * @route   GET /api/ai/status
 * @access  Private (Authenticated users)
 */
export const getAIStatus = async (req, res, next) => {
  try {
    const health = checkAIHealth();

    return res.status(200).json({
      success: true,
      data: {
        configured: health.configured,
        initialized: health.initialized,
        model: health.model,
        status: health.status,
        message: health.message,
      },
    });
  } catch (error) {
    next(error);
  }
};

export default {
  getAIStatus,
};

