import Book from "../models/Book.js";

/**
 * Escapes regex characters to prevent regex injection or syntax errors
 */
const escapeRegex = (str = "") =>
  str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Common stopwords to remove when analyzing natural language queries
 */
const STOPWORDS = new Set([
  "a", "an", "the", "in", "on", "at", "to", "for", "of", "with", "by", "from",
  "up", "about", "into", "over", "after", "is", "are", "was", "were", "be",
  "been", "being", "have", "has", "had", "do", "does", "did", "can", "could",
  "should", "would", "will", "i", "you", "he", "she", "it", "we", "they",
  "me", "my", "your", "our", "their", "want", "need", "like", "suggest",
  "recommend", "find", "search", "show", "give", "tell", "books", "book",
  "read", "reading", "some", "any", "please", "help", "what", "which", "who",
  "where", "there", "available", "library"
]);

/**
 * Discovers books from the MongoDB database matching a natural language query or structured filters.
 *
 * @param {Object} options
 * @param {string} [options.query] - The natural language message or search phrase
 * @param {string} [options.category] - Optional category filter
 * @param {string} [options.author] - Optional author filter
 * @param {string} [options.libraryId] - Optional library ID filter
 * @param {boolean} [options.availableOnly] - Whether to filter only available copies
 * @param {number} [options.limit=10] - Maximum books to return
 * @returns {Promise<Array>} Array of populated Book documents
 */
export const searchBooksForAI = async ({
  query = "",
  category = "",
  author = "",
  libraryId = null,
  availableOnly = false,
  limit = 10,
} = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 20);
  const baseFilter = {};

  if (category) {
    baseFilter.category = category;
  }

  if (author) {
    baseFilter.author = { $regex: escapeRegex(author.trim()), $options: "i" };
  }

  if (libraryId) {
    baseFilter.library = libraryId;
  }

  const rawQuery = (typeof query === "string" ? query : "").trim();

  // If query explicitly mentions availability or availableOnly flag is set
  const asksAvailability =
    /available|in stock|copy|copies/i.test(rawQuery) || availableOnly;
  if (asksAvailability) {
    baseFilter.availableCopies = { $gt: 0 };
    baseFilter.status = "available";
  }

  if (!rawQuery && !category && !author) {
    return [];
  }

  // If no query string, search by category / author filters directly
  if (!rawQuery) {
    return await Book.find(baseFilter)
      .populate("library", "name city address")
      .sort({ rating: -1, availableCopies: -1 })
      .limit(safeLimit);
  }

  // Tokenize and clean
  const cleanQuery = rawQuery.replace(/[^a-zA-Z0-9\s]/g, " ").trim();
  const tokens = cleanQuery
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));

  // Phase 1: Try exact phrase search across title, author, category, description
  const phraseRegex = { $regex: escapeRegex(rawQuery), $options: "i" };
  const phraseQuery = {
    ...baseFilter,
    $or: [
      { title: phraseRegex },
      { author: phraseRegex },
      { category: phraseRegex },
      { description: phraseRegex },
    ],
  };

  let results = await Book.find(phraseQuery)
    .populate("library", "name city address")
    .sort({ rating: -1, availableCopies: -1 })
    .limit(safeLimit);

  if (results.length >= safeLimit) {
    return results;
  }

  // Phase 2: If tokens exist, match tokens
  if (tokens.length > 0) {
    const existingIds = new Set(results.map((b) => b._id.toString()));
    const remainingLimit = safeLimit - results.length;

    const tokenConditions = tokens.map((token) => ({
      $or: [
        { title: { $regex: escapeRegex(token), $options: "i" } },
        { author: { $regex: escapeRegex(token), $options: "i" } },
        { category: { $regex: escapeRegex(token), $options: "i" } },
        { description: { $regex: escapeRegex(token), $options: "i" } },
      ],
    }));

    // Try multi-token AND first if >= 2 tokens
    if (tokens.length >= 2 && remainingLimit > 0) {
      const andQuery = {
        ...baseFilter,
        _id: { $nin: Array.from(existingIds) },
        $and: tokenConditions,
      };

      const andResults = await Book.find(andQuery)
        .populate("library", "name city address")
        .sort({ rating: -1, availableCopies: -1 })
        .limit(remainingLimit);

      for (const b of andResults) {
        if (!existingIds.has(b._id.toString())) {
          existingIds.add(b._id.toString());
          results.push(b);
        }
      }
    }

    // Try token OR if still have room
    if (results.length < safeLimit) {
      const orConditions = tokenConditions.map((c) => c.$or).flat();
      const orQuery = {
        ...baseFilter,
        _id: { $nin: Array.from(existingIds) },
        $or: orConditions,
      };

      const orResults = await Book.find(orQuery)
        .populate("library", "name city address")
        .sort({ rating: -1, availableCopies: -1 })
        .limit(safeLimit - results.length);

      for (const b of orResults) {
        if (!existingIds.has(b._id.toString())) {
          existingIds.add(b._id.toString());
          results.push(b);
        }
      }
    }
  }

  return results;
};

/**
 * Formats a list of database books into a compact, factual context string for Gemini prompt grounding.
 * Does not expose internal or private student information.
 *
 * @param {Array} books
 * @returns {string}
 */
export const formatBooksForPrompt = (books = []) => {
  if (!books || books.length === 0) {
    return "CATALOG SEARCH RESULT: 0 matching books found in BookHive database.";
  }

  return books
    .map((b, idx) => {
      const libName = b.library?.name || "BookHive Central";
      const libCity = b.library?.city ? ` (${b.library.city})` : "";
      return [
        `[Book ${idx + 1}]`,
        `ID: ${b._id}`,
        `Title: ${b.title}`,
        `Author: ${b.author}`,
        `Genre: ${b.category}`,
        `ISBN: ${b.isbn}`,
        `Available Copies: ${b.availableCopies} of ${b.totalCopies}`,
        `Rating: ${b.rating || 0}/5 (${b.totalReviews || 0} reviews)`,
        `Library: ${libName}${libCity}`,
        `Description: ${b.description ? b.description.slice(0, 200) : "N/A"}`,
      ].join("\n");
    })
    .join("\n\n");
};

/**
 * Sanitizes a book document for safe client transmission.
 * Ensures consistent fields without leaking internal schema or unrelated properties.
 *
 * @param {Object} book
 * @returns {Object}
 */
export const sanitizeBookForClient = (book) => {
  if (!book) return null;
  return {
    _id: book._id,
    title: book.title,
    author: book.author,
    category: book.category,
    description: book.description || "",
    isbn: book.isbn,
    availableCopies: book.availableCopies,
    totalCopies: book.totalCopies,
    coverImage: book.coverImage || "",
    rating: book.rating || 0,
    totalReviews: book.totalReviews || 0,
    status: book.availableCopies > 0 ? "available" : "unavailable",
    library: book.library
      ? {
          _id: book.library._id || book.library,
          name: book.library.name || "BookHive Central",
          city: book.library.city || "",
          address: book.library.address || "",
        }
      : null,
  };
};

export default {
  searchBooksForAI,
  formatBooksForPrompt,
  sanitizeBookForClient,
};

