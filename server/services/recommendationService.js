import mongoose from "mongoose";
import { buildStudentReadingProfile } from "./recommendationProfileService.js";
import { generateRecommendationCandidates } from "./recommendationCandidateService.js";
import { scoreAndRankCandidates } from "./recommendationScoringService.js";
import { enhanceRecommendationsWithAI } from "./recommendationExplanationService.js";

/**
 * Gets personalized or cold-start book recommendations for an authenticated student.
 *
 * @param {Object} options
 * @param {string|mongoose.Types.ObjectId} options.studentId - Authenticated student ID
 * @param {string|mongoose.Types.ObjectId} [options.libraryId] - Optional library filter
 * @param {number} [options.limit=6] - Desired count of recommendations (1 to 20)
 * @returns {Promise<Object>} Recommendation payload adhering to BookHive API standards
 */
export const getStudentRecommendations = async ({
  studentId,
  libraryId = null,
  limit = 6,
} = {}) => {
  if (!studentId) {
    const err = new Error("Authentication required: student identity missing.");
    err.statusCode = 401;
    throw err;
  }

  // Validate optional libraryId
  if (libraryId) {
    if (!mongoose.Types.ObjectId.isValid(libraryId)) {
      const err = new Error("Invalid libraryId parameter.");
      err.statusCode = 400;
      throw err;
    }
  }

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 6, 1), 20);

  // 1. Build student reading profile dynamically from DB records
  const profile = await buildStudentReadingProfile(studentId);

  // 2. Generate candidate books deterministically from MongoDB
  const { candidates, isColdStart, source } = await generateRecommendationCandidates({
    profile,
    libraryId,
    limit: safeLimit * 2, // Request extra candidates for scoring & ranking
  });

  // 3. Score and rank candidates deterministically
  const scoredCandidates = scoreAndRankCandidates({
    candidates,
    profile,
    isColdStart,
  });

  // Take top N candidates for final explanation
  const topCandidates = scoredCandidates.slice(0, safeLimit);

  // 4. Enhance with personalized Gemini explanations (with automatic deterministic fallback)
  const { recommendations, aiEnhanced } = await enhanceRecommendationsWithAI({
    scoredCandidates: topCandidates,
    profile,
    isColdStart,
  });

  return {
    personalized: !isColdStart,
    source, // "reading_history" or "catalog_discovery"
    aiEnhanced,
    recommendations,
  };
};

export default {
  getStudentRecommendations,
};

