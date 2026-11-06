import { GoogleGenAI } from "@google/genai";

let clientInstance = null;
let lastApiKey = null;

/**
 * Returns the configured Gemini model identifier.
 * Defaults to "gemini-2.5-flash" if GEMINI_MODEL is not set in environment.
 */
export const getGeminiModel = () => {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
};

/**
 * Checks whether the Gemini API key is configured.
 */
export const isGeminiConfigured = () => {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && typeof key === "string" && key.trim().length > 0);
};

/**
 * Retrieves the initialized GoogleGenAI singleton client.
 * Returns null if GEMINI_API_KEY is not set or initialization fails.
 */
export const getGeminiClient = () => {
  const currentKey = process.env.GEMINI_API_KEY?.trim();

  if (!currentKey) {
    clientInstance = null;
    lastApiKey = null;
    return null;
  }

  // Reuse existing instance if key has not changed
  if (clientInstance && lastApiKey === currentKey) {
    return clientInstance;
  }

  try {
    clientInstance = new GoogleGenAI({ apiKey: currentKey });
    lastApiKey = currentKey;
    return clientInstance;
  } catch (err) {
    console.error("Gemini client initialization error:", err?.message || err);
    clientInstance = null;
    lastApiKey = null;
    return null;
  }
};

/**
 * Resets the client singleton (primarily for testing and environment reloads).
 */
export const resetGeminiClient = () => {
  clientInstance = null;
  lastApiKey = null;
};

export default {
  getGeminiModel,
  isGeminiConfigured,
  getGeminiClient,
  resetGeminiClient,
};

