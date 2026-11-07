import mongoose from "mongoose";
import Library from "../models/Library.js";
import {
  getLibrarianDashboardAnalytics,
  getInventoryAnalytics,
  getBorrowingActivityAnalytics,
  SUPPORTED_PERIODS,
} from "../services/librarianAnalyticsService.js";

/**
 * Resolves and authorizes the library context for the requesting user.
 * - Librarians are strictly constrained to their assigned library.
 * - Admins can view global platform analytics or specify an authorized libraryId.
 * - Non-librarians / non-admins are rejected.
 */
const resolveAuthorizedLibrary = async (req) => {
  const { user } = req;

  if (!user) {
    const err = new Error("Access denied. No token provided.");
    err.statusCode = 401;
    throw err;
  }

  if (user.role === "librarian") {
    if (!user.library) {
      const err = new Error("No library assigned to this librarian.");
      err.statusCode = 403;
      throw err;
    }

    // A librarian must never be able to inspect a different library
    const requestedLib = req.query.libraryId;
    if (requestedLib && requestedLib.toString() !== user.library.toString()) {
      const err = new Error("You don't have permission to access analytics for another library.");
      err.statusCode = 403;
      throw err;
    }

    return user.library;
  }

  if (user.role === "admin") {
    const requestedLib = req.query.libraryId;
    if (requestedLib) {
      if (!mongoose.Types.ObjectId.isValid(requestedLib)) {
        const err = new Error("Invalid library ID.");
        err.statusCode = 400;
        throw err;
      }

      const libraryExists = await Library.findById(requestedLib);
      if (!libraryExists) {
        const err = new Error("Specified library not found.");
        err.statusCode = 404;
        throw err;
      }

      return requestedLib;
    }

    // Admin without libraryId receives global platform analytics
    return null;
  }

  const err = new Error("You don't have permission to access this resource.");
  err.statusCode = 403;
  throw err;
};

/**
 * @desc    Get consolidated librarian dashboard analytics
 * @route   GET /api/analytics/librarian/dashboard
 * @access  Private (Librarian, Admin)
 */
export const getLibrarianDashboard = async (req, res, next) => {
  try {
    const targetLibraryId = await resolveAuthorizedLibrary(req);
    const { period = "30d" } = req.query;

    if (period && !SUPPORTED_PERIODS[period]) {
      return res.status(400).json({
        success: false,
        message: `Unsupported period '${period}'. Supported periods are: ${Object.keys(SUPPORTED_PERIODS).join(", ")}.`,
      });
    }

    const data = await getLibrarianDashboardAnalytics({
      libraryId: targetLibraryId,
      period,
    });

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get detailed inventory analytics (low stock, out of stock, category distribution)
 * @route   GET /api/analytics/librarian/inventory
 * @access  Private (Librarian, Admin)
 */
export const getLibrarianInventory = async (req, res, next) => {
  try {
    const targetLibraryId = await resolveAuthorizedLibrary(req);
    const data = await getInventoryAnalytics(targetLibraryId);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get borrowing activity trends over time
 * @route   GET /api/analytics/librarian/activity
 * @access  Private (Librarian, Admin)
 */
export const getLibrarianActivity = async (req, res, next) => {
  try {
    const targetLibraryId = await resolveAuthorizedLibrary(req);
    const { period = "30d" } = req.query;

    if (period && !SUPPORTED_PERIODS[period]) {
      return res.status(400).json({
        success: false,
        message: `Unsupported period '${period}'. Supported periods are: ${Object.keys(SUPPORTED_PERIODS).join(", ")}.`,
      });
    }

    const data = await getBorrowingActivityAnalytics(targetLibraryId, period);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get most borrowed books and popular categories
 * @route   GET /api/analytics/librarian/popular-books
 * @access  Private (Librarian, Admin)
 */
export const getLibrarianPopularBooks = async (req, res, next) => {
  try {
    const targetLibraryId = await resolveAuthorizedLibrary(req);
    const activity = await getBorrowingActivityAnalytics(targetLibraryId, "90d");

    return res.status(200).json({
      success: true,
      data: {
        mostBorrowedBooks: activity.mostBorrowedBooks,
        popularCategories: activity.popularCategories,
      },
    });
  } catch (error) {
    next(error);
  }
};

export default {
  getLibrarianDashboard,
  getLibrarianInventory,
  getLibrarianActivity,
  getLibrarianPopularBooks,
};

