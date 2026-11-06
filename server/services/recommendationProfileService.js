import Borrow from "../models/Borrow.js";
import Wishlist from "../models/Wishlist.js";
import Review from "../models/Review.js";

/**
 * Builds a dynamic reading-interest profile for the authenticated student.
 * Extracts signals from loans, wishlist, and reviews without persistent profile storage.
 *
 * @param {string|mongoose.Types.ObjectId} studentId
 * @returns {Promise<Object>} The computed student profile
 */
export const buildStudentReadingProfile = async (studentId) => {
  if (!studentId) {
    throw new Error("Student ID is required to build a reading profile.");
  }

  // 1. Fetch borrowing activity (only active loans and completed returns)
  // Pending and rejected requests are strictly ignored
  const borrowRecords = await Borrow.find({
    student: studentId,
    status: { $in: ["borrowed", "returned", "overdue"] },
  })
    .populate("book", "title author category description rating library")
    .lean();

  // 2. Fetch wishlist items
  const wishlistRecords = await Wishlist.find({ student: studentId })
    .populate("book", "title author category description rating library")
    .lean();

  // 3. Fetch reviews and student ratings
  const reviewRecords = await Review.find({ student: studentId })
    .populate("book", "title author category description rating library")
    .lean();

  const categoryScores = new Map();
  const authorScores = new Map();
  const categoryCounts = new Map();

  const currentlyBorrowedIds = new Set();
  const readBookIds = new Set();
  const wishlistBookIds = new Set();
  const wishlistCategories = new Set();
  const reviewedBookIds = new Set();

  const addCategoryScore = (cat, score) => {
    if (!cat) return;
    const clean = cat.trim();
    categoryScores.set(clean, (categoryScores.get(clean) || 0) + score);
    categoryCounts.set(clean, (categoryCounts.get(clean) || 0) + 1);
  };

  const addAuthorScore = (author, score) => {
    if (!author) return;
    const clean = author.trim();
    authorScores.set(clean, (authorScores.get(clean) || 0) + score);
  };

  // Process Borrow records
  for (const record of borrowRecords) {
    const book = record.book;
    if (!book) continue;
    const bookIdStr = book._id ? book._id.toString() : null;

    if (record.status === "borrowed" || record.status === "overdue") {
      if (bookIdStr) currentlyBorrowedIds.add(bookIdStr);
      addCategoryScore(book.category, 2.5);
      addAuthorScore(book.author, 2.0);
    } else if (record.status === "returned") {
      if (bookIdStr) readBookIds.add(bookIdStr);
      addCategoryScore(book.category, 3.0);
      addAuthorScore(book.author, 2.5);
    }
  }

  // Process Wishlist records
  for (const item of wishlistRecords) {
    const book = item.book;
    if (!book) continue;
    const bookIdStr = book._id ? book._id.toString() : null;
    if (bookIdStr) wishlistBookIds.add(bookIdStr);

    if (book.category) {
      wishlistCategories.add(book.category.trim());
      addCategoryScore(book.category, 2.0);
    }
    if (book.author) {
      addAuthorScore(book.author, 1.5);
    }
  }

  // Process Review records
  for (const rev of reviewRecords) {
    const book = rev.book;
    if (!book) continue;
    const bookIdStr = book._id ? book._id.toString() : null;
    if (bookIdStr) reviewedBookIds.add(bookIdStr);

    const rating = Number(rev.rating) || 0;
    if (rating >= 4) {
      addCategoryScore(book.category, 3.0);
      addAuthorScore(book.author, 2.0);
    } else if (rating === 3) {
      addCategoryScore(book.category, 1.0);
      addAuthorScore(book.author, 0.5);
    }
  }

  // Sort preferred categories by affinity score
  const preferredCategories = Array.from(categoryScores.entries())
    .map(([category, score]) => ({
      category,
      score,
      count: categoryCounts.get(category) || 0,
    }))
    .sort((a, b) => b.score - a.score);

  // Sort preferred authors by affinity score
  const preferredAuthors = Array.from(authorScores.entries())
    .map(([author, score]) => ({
      author,
      score,
    }))
    .sort((a, b) => b.score - a.score);

  const totalInteractions =
    borrowRecords.length + wishlistRecords.length + reviewRecords.length;

  const hasHistory = totalInteractions > 0;

  return {
    studentId: studentId.toString(),
    hasHistory,
    totalInteractions,
    preferredCategories,
    topCategories: preferredCategories.slice(0, 5).map((c) => c.category),
    preferredAuthors,
    topAuthors: preferredAuthors.slice(0, 5).map((a) => a.author),
    currentlyBorrowedIds: Array.from(currentlyBorrowedIds),
    readBookIds: Array.from(readBookIds),
    wishlistBookIds: Array.from(wishlistBookIds),
    wishlistCategories: Array.from(wishlistCategories),
    reviewedBookIds: Array.from(reviewedBookIds),
  };
};

/**
 * Returns a sanitized, high-level summary of the student's reading profile for AI prompt context.
 * Never includes personal identifiers, emails, passwords, or raw loan history IDs.
 */
export const getSanitizedProfileSummary = (profile) => {
  if (!profile || !profile.hasHistory) {
    return "New reader with no prior borrowing or reading history in BookHive.";
  }

  const parts = [];
  if (profile.topCategories.length > 0) {
    parts.push(`Preferred genres and categories: ${profile.topCategories.join(", ")}`);
  }
  if (profile.topAuthors.length > 0) {
    parts.push(`Frequently read authors: ${profile.topAuthors.join(", ")}`);
  }
  if (profile.wishlistCategories.length > 0) {
    parts.push(`Categories of interest saved to wishlist: ${profile.wishlistCategories.join(", ")}`);
  }

  return parts.join(". ") || "Reader with exploratory interest across library categories.";
};

export default {
  buildStudentReadingProfile,
  getSanitizedProfileSummary,
};
