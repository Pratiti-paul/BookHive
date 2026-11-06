import {
  getGeminiClient,
  isGeminiConfigured,
  getGeminiModel,
} from "../config/gemini.js";

const DEFAULT_TIMEOUT_MS = 25000;
const MAX_PROMPT_LENGTH = 15000;

/**
 * Normalizes upstream Gemini errors into safe, structured application errors
 * without leaking raw API keys, credentials, or internal stack traces.
 */
export const normalizeAIError = (err) => {
  const errMsg = (err?.message || "").toLowerCase();
  const errStatus = err?.status || err?.statusCode;

  // Rate limit / Quota exceeded
  if (errStatus === 429 || errMsg.includes("429") || errMsg.includes("quota") || errMsg.includes("resource_exhausted")) {
    const error = new Error("Gemini AI service is currently busy due to rate limits. Please try again in a few moments.");
    error.statusCode = 429;
    error.code = "AI_RATE_LIMIT";
    return error;
  }

  // Authentication or Invalid Key
  if (errStatus === 401 || errStatus === 403 || errMsg.includes("api key") || errMsg.includes("unauthenticated") || errMsg.includes("permission_denied")) {
    const error = new Error("Gemini AI authentication failed. Please verify server configuration.");
    error.statusCode = 503;
    error.code = "AI_AUTH_FAILED";
    return error;
  }

  // Request Timeout
  if (errMsg.includes("timed out") || errMsg.includes("timeout") || errStatus === 504) {
    const error = new Error("Gemini AI request timed out. Please try again.");
    error.statusCode = 504;
    error.code = "AI_TIMEOUT";
    return error;
  }

  // Invalid argument / content policy
  if (errStatus === 400 || errMsg.includes("invalid argument") || errMsg.includes("safety")) {
    const error = new Error("Unable to process the prompt due to content constraints. Please refine your request.");
    error.statusCode = 400;
    error.code = "AI_INVALID_PROMPT";
    return error;
  }

  // General service failure
  const error = new Error("AI service is temporarily unavailable. Please try again later.");
  error.statusCode = errStatus >= 400 && errStatus < 600 ? errStatus : 502;
  error.code = "AI_SERVICE_UNAVAILABLE";
  return error;
};

/**
 * Returns a health and status report for the AI service.
 * Does not make external network requests to avoid consuming quota.
 */
export const checkAIHealth = () => {
  const configured = isGeminiConfigured();
  const client = configured ? getGeminiClient() : null;
  const model = getGeminiModel();

  return {
    configured,
    initialized: Boolean(client),
    model,
    status: configured && client ? "ready" : "unconfigured",
    message: configured && client
      ? "Gemini AI service is configured and ready."
      : "Gemini API key is not configured on this server.",
  };
};

/**
 * Core text generation helper using GoogleGenAI.
 *
 * @param {Object} options
 * @param {string} options.prompt - The input prompt text
 * @param {string} [options.systemInstruction] - Optional system prompt/guidelines
 * @param {number} [options.temperature] - Generation temperature (0.0 to 1.0)
 * @param {number} [options.maxOutputTokens] - Optional maximum tokens to generate
 * @param {number} [options.timeoutMs] - Request timeout in milliseconds
 * @returns {Promise<{ text: string, model: string }>}
 */
export const generateText = async ({
  prompt,
  systemInstruction,
  temperature = 0.7,
  maxOutputTokens,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) => {
  if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
    const err = new Error("Prompt must be a non-empty string.");
    err.statusCode = 400;
    throw err;
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    const err = new Error(`Prompt exceeds maximum allowable length of ${MAX_PROMPT_LENGTH} characters.`);
    err.statusCode = 400;
    throw err;
  }

  if (!isGeminiConfigured()) {
    const err = new Error("Gemini AI service is not configured. Please set GEMINI_API_KEY.");
    err.statusCode = 503;
    err.code = "AI_NOT_CONFIGURED";
    throw err;
  }

  const client = getGeminiClient();
  if (!client) {
    const err = new Error("Gemini AI client could not be initialized.");
    err.statusCode = 503;
    err.code = "AI_INIT_FAILED";
    throw err;
  }

  const model = getGeminiModel();

  try {
    // Wrap API call in timeout Promise
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const timeoutErr = new Error("Gemini request timed out");
        timeoutErr.statusCode = 504;
        reject(timeoutErr);
      }, timeoutMs);
    });

    const callPromise = client.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction || undefined,
        temperature,
        maxOutputTokens: maxOutputTokens || undefined,
      },
    });

    const response = await Promise.race([callPromise, timeoutPromise]);

    const outputText =
      response.text ||
      response.candidates?.[0]?.content?.parts?.[0]?.text ||
      "";

    if (!outputText || !outputText.trim()) {
      const emptyErr = new Error("The AI model returned an empty response.");
      emptyErr.statusCode = 502;
      throw emptyErr;
    }

    return {
      text: outputText.trim(),
      model,
    };
  } catch (err) {
    // Do not log prompts with potential private data; log normalized error
    const normalized = normalizeAIError(err);
    console.error("Gemini AI service error:", normalized.code || normalized.message);
    throw normalized;
  }
};

/**
 * JSON generation helper for structured AI tasks.
 */
export const generateJSON = async ({
  prompt,
  systemInstruction,
  temperature = 0.2,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) => {
  const jsonInstruction =
    (systemInstruction ? `${systemInstruction}\n\n` : "") +
    "You must return ONLY a valid, parseable JSON object or array. Do not enclose the output in backticks, markdown markers, or commentary.";

  const result = await generateText({
    prompt,
    systemInstruction: jsonInstruction,
    temperature,
    timeoutMs,
  });

  try {
    // Strip possible markdown fences if model included them
    const cleanText = result.text
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanText);
    return {
      data: parsed,
      model: result.model,
    };
  } catch (parseErr) {
    console.error("Failed to parse JSON response from AI:", parseErr?.message);
    const err = new Error("Failed to parse structured response from AI service.");
    err.statusCode = 502;
    throw err;
  }
};

export default {
  checkAIHealth,
  generateText,
  generateJSON,
  normalizeAIError,
};

