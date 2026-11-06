import { sanitizeBookForClient } from "./bookDiscoveryService.js";

/**
 * Configurable weights for recommendation ranking signals
 */
export const SCORING_WEIGHTS = {
  WISHLIST_BOOK_MATCH: 5.0,   // Book is directly in student's wishlist
  CATEGORY_PRIMARY: 4.0,       // Matches student's top preferred category
  CATEGORY_SECONDARY: 2.0,     // Matches secondary preferred categories
  AUTHOR_MATCH: 3.5,           // Matches an author the student frequently reads
  WISHLIST_CATEGORY: 2.5,      // Belongs to a genre from student's wishlist
  HIGH_RATING_CATEGORY: 2.0,   // Belongs to a category where student gave >= 4 stars
  CATALOG_RATING_FACTOR: 0.5,  // Boost from BookHive average reader rating (e.g. 4.8 * 0.5 = 2.4)
  STOCK_AVAILABILITY_BOOST: 1.0 // Has multiple copies ready for borrowing
};

/**
 * Scores and ranks candidate books deterministically.
 * Produces structured reasons and fallback explanations.
 *
 * @param {Object} options
 * @param {Array} options.candidates - List of populated Book documents
 * @param {Object} options.profile - Student reading profile
 * @param {boolean} options.isColdStart - Whether this is a cold-start recommendation
 * @returns {Array<Object>} Ranked recommendations with scores, reasons, and explanations
 */
export const scoreAndRankCandidates = ({
  candidates = [],
  profile = null,
  isColdStart = false,
} = {}) => {
  if (!candidates || candidates.length === 0) {
    return [];
  }

  const wishlistBookSet = new Set(profile?.wishlistBookIds || []);
  const wishlistCategorySet = new Set(profile?.wishlistCategories || []);
  const topCategories = profile?.topCategories || [];
  const primaryCategory = topCategories[0] || null;
  const secondaryCategories = new Set(topCategories.slice(1));
  const topAuthors = new Set(profile?.topAuthors || []);

  const scoredResults = candidates.map((candidate) => {
    let score = 0;
    const reasons = [];

    const bookIdStr = candidate._id.toString();
    const category = candidate.category ? candidate.category.trim() : "";
    const author = candidate.author ? candidate.author.trim() : "";
    const libName = candidate.library?.name || "BookHive";

    if (!isColdStart && profile?.hasHistory) {
      // 1. Wishlist direct match
      if (wishlistBookSet.has(bookIdStr)) {
        score += SCORING_WEIGHTS.WISHLIST_BOOK_MATCH;
        reasons.push("Saved in your wishlist");
      }

      // 2. Category match
      if (category && category === primaryCategory) {
        score += SCORING_WEIGHTS.CATEGORY_PRIMARY;
        reasons.push(`Matches your most read category (${category})`);
      } else if (category && secondaryCategories.has(category)) {
        score += SCORING_WEIGHTS.CATEGORY_SECONDARY;
        reasons.push(`Matches categories you have enjoyed reading (${category})`);
      } else if (category && wishlistCategorySet.has(category)) {
        score += SCORING_WEIGHTS.WISHLIST_CATEGORY;
        reasons.push(`Related to genres saved in your wishlist (${category})`);
      }

      // 3. Author match
      if (author && topAuthors.has(author)) {
        score += SCORING_WEIGHTS.AUTHOR_MATCH;
        reasons.push(`By an author you have read before (${author})`);
      }

      // 4. Rating & stock signals
      if (candidate.rating && candidate.rating >= 4.0) {
        score += candidate.rating * SCORING_WEIGHTS.CATALOG_RATING_FACTOR;
        reasons.push(`Highly rated by BookHive readers (${candidate.rating.toFixed(1)}/5)`);
      } else if (candidate.rating) {
        score += candidate.rating * SCORING_WEIGHTS.CATALOG_RATING_FACTOR;
      }

      if (candidate.availableCopies > 1) {
        score += SCORING_WEIGHTS.STOCK_AVAILABILITY_BOOST;
      }

      // Fallback default reason if needed
      if (reasons.length === 0) {
        reasons.push(`Available for borrowing in ${libName}`);
      }
    } else {
      // Cold-start scoring based on rating, reviews, and stock
      const baseRating = candidate.rating || 0;
      score += baseRating * 2.0;

      if (baseRating >= 4.0) {
        reasons.push(`Highly rated by BookHive readers (${baseRating.toFixed(1)}/5)`);
      }

      if (category) {
        reasons.push(`Popular title in ${category}`);
      }

      if (candidate.availableCopies > 0) {
        score += SCORING_WEIGHTS.STOCK_AVAILABILITY_BOOST;
        reasons.push(`Available for loan at ${libName}`);
      }
    }

    // Build concise, factual fallback explanation
    let fallbackExplanation = "";
    if (!isColdStart && reasons.length > 0) {
      fallbackExplanation = `Recommended because it ${reasons[0].toLowerCase()} and is available for borrowing at ${libName}.`;
    } else {
      fallbackExplanation = `Recommended as a popular, highly rated title in ${category || "the library"} available in BookHive.`;
    }

    return {
      book: sanitizeBookForClient(candidate),
      score: Math.round(score * 10) / 10,
      reasons,
      fallbackExplanation,
      explanation: fallbackExplanation, // Default explanation prior to AI enhancement
    };
  });

  // Sort descending by score; if tied, sort by book rating
  scoredResults.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return (b.book.rating || 0) - (a.book.rating || 0);
  });

  return scoredResults;
};

export default {
  SCORING_WEIGHTS,
  scoreAndRankCandidates,
};

