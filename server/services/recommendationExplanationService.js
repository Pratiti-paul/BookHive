import aiService from "./aiService.js";
import { isGeminiConfigured } from "../config/gemini.js";
import { getSanitizedProfileSummary } from "./recommendationProfileService.js";

// Dynamic AI generator reference allowing clean testing/stubbing without frozen ESM mutations
let currentAIGenerator = aiService.generateJSON;

export const setAIGenerator = (fn) => {
  currentAIGenerator = fn;
};

export const resetAIGenerator = () => {
  currentAIGenerator = aiService.generateJSON;
};

const SYSTEM_INSTRUCTION = `You are the BookHive Recommendation Assistant. Your role is to provide warm, personalized 1-to-2 sentence explanations for why pre-selected books match a student's reading profile.

CRITICAL RULES:
1. ONLY explain the candidate books provided in the prompt. NEVER invent new books, authors, libraries, or availability.
2. Ground your explanations strictly in the provided reasons, student profile, and catalog metadata.
3. Every explanation must reference the EXACT book ID provided under "[Book ID]".
4. Return ONLY valid JSON adhering to this schema:
{
  "explanations": [
    {
      "bookId": "exact_book_id_string",
      "explanation": "Concise, friendly 1-2 sentence explanation."
    }
  ]
}`;

/**
 * Enhances scored recommendation candidates with personalized AI explanations.
 * Falls back safely to deterministic explanations if Gemini is unavailable, unconfigured, or errors.
 *
 * @param {Object} options
 * @param {Array} options.scoredCandidates - List of scored recommendation objects
 * @param {Object} options.profile - Student reading profile
 * @param {boolean} options.isColdStart - Whether this is a cold-start recommendation
 * @returns {Promise<{ recommendations: Array, aiEnhanced: boolean }>}
 */
export const enhanceRecommendationsWithAI = async ({
  scoredCandidates = [],
  profile = null,
  isColdStart = false,
} = {}) => {
  if (!scoredCandidates || scoredCandidates.length === 0) {
    return { recommendations: [], aiEnhanced: false };
  }

  // If Gemini is unconfigured, return deterministic candidates immediately
  if (!isGeminiConfigured()) {
    return {
      recommendations: scoredCandidates,
      aiEnhanced: false,
    };
  }

  const profileSummary = getSanitizedProfileSummary(profile);
  const candidateLookup = new Map();

  // Bounded prompt candidates (up to 8)
  const promptBooks = scoredCandidates.slice(0, 8).map((sc, idx) => {
    const b = sc.book;
    const bookIdStr = b._id.toString();
    candidateLookup.set(bookIdStr, sc);

    return [
      `[Candidate ${idx + 1}]`,
      `Book ID: ${bookIdStr}`,
      `Title: ${b.title}`,
      `Author: ${b.author}`,
      `Category: ${b.category}`,
      `Library: ${b.library?.name || "BookHive"}`,
      `Available Copies: ${b.availableCopies}`,
      `Matching Reasons: ${sc.reasons.join(", ")}`,
      `Baseline Explanation: ${sc.fallbackExplanation}`,
    ].join("\n");
  });

  const promptText = [
    `[STUDENT READING PROFILE]`,
    profileSummary,
    "",
    `[PRE-SELECTED CANDIDATE BOOKS]`,
    promptBooks.join("\n\n"),
    "",
    `Generate personalized 1-2 sentence explanations for each book based on the profile and matching reasons.`,
  ].join("\n");

  try {
    const { data: aiResponse } = await currentAIGenerator({
      prompt: promptText,
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.3,
    });

    const returnedExplanations = Array.isArray(aiResponse?.explanations)
      ? aiResponse.explanations
      : [];

    let matchedAny = false;

    for (const item of returnedExplanations) {
      const bookId = item?.bookId ? item.bookId.toString().trim() : "";
      const explanation = item?.explanation ? item.explanation.trim() : "";

      // Validate ID belongs to actual candidate set and explanation is non-empty
      if (bookId && candidateLookup.has(bookId) && explanation) {
        const candidate = candidateLookup.get(bookId);
        candidate.explanation = explanation;
        matchedAny = true;
      }
    }

    return {
      recommendations: scoredCandidates,
      aiEnhanced: matchedAny,
    };
  } catch (err) {
    // Upstream Gemini failure, timeout, or parsing error:
    // Safely preserve deterministic recommendations without throwing or failing user request
    console.warn("AI recommendation explanation fallback:", err.message || err.code || err);
    return {
      recommendations: scoredCandidates,
      aiEnhanced: false,
    };
  }
};

export default {
  enhanceRecommendationsWithAI,
  setAIGenerator,
  resetAIGenerator,
};

