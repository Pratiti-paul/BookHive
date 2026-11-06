import { checkAIHealth } from "../services/aiService.js";
import { chatWithBookAssistant } from "../services/bookAssistantService.js";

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

/**
 * @desc    Chat with the AI Book Assistant (Database-grounded)
 * @route   POST /api/ai/chat
 * @access  Private (Student)
 */
export const chatBookAssistant = async (req, res, next) => {
  try {
    const { message, history } = req.body;

    const result = await chatWithBookAssistant({
      message,
      history,
      user: req.user,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export default {
  getAIStatus,
  chatBookAssistant,
};
