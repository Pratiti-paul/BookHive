import Book from "../models/Book.js";

/**
 * Generates deterministic candidate books from the MongoDB catalog.
 * Excludes currently borrowed and completed loans; ensures available copies.
 *
 * @param {Object} options
 * @param {Object} options.profile - Student reading profile
 * @param {string|mongoose.Types.ObjectId} [options.libraryId] - Optional library filter
 * @param {number} [options.limit=12] - Candidate count limit
 * @returns {Promise<{ candidates: Array, isColdStart: boolean, source: string }>}
 */
export const generateRecommendationCandidates = async ({
  profile,
  libraryId = null,
  limit = 12,
} = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 6, 1), 20);

  // 1. Cold-start strategy for students with no prior activity
  if (!profile || !profile.hasHistory) {
    const coldFilter = {
      availableCopies: { $gt: 0 },
      status: "available",
    };
    if (libraryId) {
      coldFilter.library = libraryId;
    }

    const coldCandidates = await Book.find(coldFilter)
      .populate("library", "name city address")
      .sort({ rating: -1, totalReviews: -1, availableCopies: -1 })
      .limit(safeLimit);

    const seenColdIds = new Set();
    const dedupedCold = [];
    for (const book of coldCandidates) {
      const idStr = book._id ? book._id.toString() : null;
      if (idStr && !seenColdIds.has(idStr)) {
        seenColdIds.add(idStr);
        dedupedCold.push(book);
      }
    }

    return {
      candidates: dedupedCold,
      isColdStart: true,
      source: "catalog_discovery",
    };
  }

  // 2. Personalized candidate strategy for active readers
  const excludedIds = [
    ...(profile.currentlyBorrowedIds || []),
    ...(profile.readBookIds || []),
  ];

  const baseFilter = {
    _id: { $nin: excludedIds },
    availableCopies: { $gt: 0 },
    status: "available",
  };

  if (libraryId) {
    baseFilter.library = libraryId;
  }

  const targetedConditions = [];
  if (profile.topCategories && profile.topCategories.length > 0) {
    targetedConditions.push({ category: { $in: profile.topCategories } });
  }
  if (profile.topAuthors && profile.topAuthors.length > 0) {
    targetedConditions.push({ author: { $in: profile.topAuthors } });
  }

  const query = targetedConditions.length > 0
    ? { ...baseFilter, $or: targetedConditions }
    : baseFilter;

  let candidates = await Book.find(query)
    .populate("library", "name city address")
    .sort({ rating: -1, availableCopies: -1 })
    .limit(safeLimit);

  // If targeted categories/authors yield fewer results than safeLimit, supplement with top catalog books
  if (candidates.length < safeLimit) {
    const existingIds = new Set(candidates.map((b) => b._id.toString()));
    const allExcluded = [...excludedIds, ...Array.from(existingIds)];

    const supplementFilter = {
      _id: { $nin: allExcluded },
      availableCopies: { $gt: 0 },
      status: "available",
    };
    if (libraryId) {
      supplementFilter.library = libraryId;
    }

    const supplement = await Book.find(supplementFilter)
      .populate("library", "name city address")
      .sort({ rating: -1, totalReviews: -1, availableCopies: -1 })
      .limit(safeLimit - candidates.length);

    candidates = [...candidates, ...supplement];
  }

  // Deduplicate candidates by _id
  const seenIds = new Set();
  const dedupedCandidates = [];
  for (const book of candidates) {
    const idStr = book._id.toString();
    if (!seenIds.has(idStr)) {
      seenIds.add(idStr);
      dedupedCandidates.push(book);
    }
  }

  return {
    candidates: dedupedCandidates,
    isColdStart: false,
    source: "reading_history",
  };
};

export default {
  generateRecommendationCandidates,
};
