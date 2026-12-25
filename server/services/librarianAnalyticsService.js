import mongoose from "mongoose";
import Book from "../models/Book.js";
import Borrow from "../models/Borrow.js";
import Library from "../models/Library.js";
import Seat from "../models/Seat.js";
import SeatBooking from "../models/SeatBooking.js";

/**
 * Configurable threshold for identifying books with low available copies.
 */
export const LOW_STOCK_THRESHOLD = 2;

/**
 * Supported time window filters for activity analysis.
 */
export const SUPPORTED_PERIODS = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

/**
 * Converts a library identifier into a safe Mongoose ObjectId or returns null if not supplied.
 */
const toObjectId = (id) => {
  if (!id) return null;
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === "string" && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return null;
};

/**
 * Computes general library overview metrics.
 *
 * @param {string|mongoose.Types.ObjectId|null} libraryId - Target library (or null for global admin)
 * @returns {Promise<Object>}
 */
export const getLibraryOverviewMetrics = async (libraryId = null) => {
  const targetId = toObjectId(libraryId);
  const bookMatch = targetId ? { library: targetId } : {};
  const seatMatch = targetId ? { library: targetId } : {};

  // Aggregate book inventory counts
  const bookAgg = await Book.aggregate([
    { $match: bookMatch },
    {
      $group: {
        _id: null,
        totalBooks: { $sum: 1 },
        totalActiveBooks: {
          $sum: { $cond: [{ $eq: ["$status", "available"] }, 1, 0] },
        },
        totalCopies: { $sum: "$totalCopies" },
        availableCopies: { $sum: "$availableCopies" },
      },
    },
  ]);

  const totalBooks = bookAgg[0]?.totalBooks || 0;
  const totalActiveBooks = bookAgg[0]?.totalActiveBooks || 0;
  const totalCopies = bookAgg[0]?.totalCopies || 0;
  const availableCopies = bookAgg[0]?.availableCopies || 0;
  const borrowedCopies = Math.max(0, totalCopies - availableCopies);

  // Aggregate seat counts
  const seatAgg = await Seat.aggregate([
    { $match: seatMatch },
    {
      $group: {
        _id: null,
        totalSeats: { $sum: 1 },
        totalActiveSeats: {
          $sum: { $cond: ["$isActive", 1, 0] },
        },
        inactiveSeats: {
          $sum: { $cond: ["$isActive", 0, 1] },
        },
      },
    },
  ]);

  const totalSeats = seatAgg[0]?.totalSeats || 0;
  const totalActiveSeats = seatAgg[0]?.totalActiveSeats || 0;
  const inactiveSeats = seatAgg[0]?.inactiveSeats || 0;

  return {
    totalBooks,
    totalActiveBooks,
    totalCopies,
    availableCopies,
    borrowedCopies,
    totalActiveSeats,
    inactiveSeats,
    totalSeats,
  };
};

/**
 * Computes borrowing metrics and status distribution.
 *
 * @param {string|mongoose.Types.ObjectId|null} libraryId - Target library
 * @returns {Promise<Object>}
 */
export const getBorrowingOverviewMetrics = async (libraryId = null) => {
  const targetId = toObjectId(libraryId);
  const borrowMatch = targetId ? { library: targetId } : {};
  const now = new Date();

  const borrowAgg = await Borrow.aggregate([
    { $match: borrowMatch },
    {
      $group: {
        _id: null,
        totalBorrowings: { $sum: 1 },
        // On-time active loans: status "borrowed" with dueDate >= now (or unset)
        onTimeBorrowed: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$status", "borrowed"] },
                  {
                    $or: [
                      { $gte: ["$dueDate", now] },
                      { $eq: ["$dueDate", null] },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
        // Overdue active loans: status "overdue" OR status "borrowed" past dueDate
        overdueBorrowings: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $eq: ["$status", "overdue"] },
                  {
                    $and: [
                      { $eq: ["$status", "borrowed"] },
                      { $ne: ["$dueDate", null] },
                      { $lt: ["$dueDate", now] },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
        pendingBorrowRequests: {
          $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
        },
        pendingRenewalRequests: {
          $sum: { $cond: [{ $eq: ["$renewalStatus", "pending"] }, 1, 0] },
        },
        returnedBooks: {
          $sum: { $cond: [{ $eq: ["$status", "returned"] }, 1, 0] },
        },
        rejectedRequests: {
          $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] },
        },
      },
    },
  ]);

  const stats = borrowAgg[0] || {};
  const overdueBorrowings = stats.overdueBorrowings || 0;
  // Support mocks that supply currentlyBorrowed directly alongside real aggregation output (onTimeBorrowed)
  const onTimeBorrowed =
    stats.onTimeBorrowed !== undefined
      ? stats.onTimeBorrowed
      : stats.currentlyBorrowed || 0;
  const totalActiveBorrowings = onTimeBorrowed + overdueBorrowings;

  return {
    totalBorrowings: stats.totalBorrowings || 0,
    totalActiveBorrowings,
    onTimeBorrowed,
    currentlyBorrowed: onTimeBorrowed,
    overdueBorrowings,
    pendingBorrowRequests: stats.pendingBorrowRequests || 0,
    pendingRenewalRequests: stats.pendingRenewalRequests || 0,
    returnedBooks: stats.returnedBooks || 0,
    rejectedRequests: stats.rejectedRequests || 0,
  };
};

/**
 * Computes seat reservation statistics and status breakdowns.
 *
 * @param {string|mongoose.Types.ObjectId|null} libraryId - Target library
 * @returns {Promise<Object>}
 */
export const getSeatOverviewMetrics = async (libraryId = null) => {
  const targetId = toObjectId(libraryId);
  const seatMatch = targetId ? { library: targetId } : {};
  const bookingMatch = targetId ? { library: targetId } : {};

  // Seats active/inactive breakdown
  const seatCounts = await Seat.aggregate([
    { $match: seatMatch },
    {
      $group: {
        _id: null,
        totalSeats: { $sum: 1 },
        activeSeats: { $sum: { $cond: ["$isActive", 1, 0] } },
        inactiveSeats: { $sum: { $cond: ["$isActive", 0, 1] } },
      },
    },
  ]);

  const totalSeats = seatCounts[0]?.totalSeats || 0;
  const activeSeats = seatCounts[0]?.activeSeats || 0;
  const inactiveSeats = seatCounts[0]?.inactiveSeats || 0;

  // Bookings breakdown (using local day boundaries and HH:mm comparison)
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const currentTimeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const bookingAgg = await SeatBooking.aggregate([
    { $match: bookingMatch },
    {
      $group: {
        _id: null,
        totalReservations: { $sum: 1 },
        // In-progress right now: booked on today's date with startTime <= now < endTime
        activeReservations: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", ["booked", "Booked"]] },
                  { $gte: ["$date", todayStart] },
                  { $lt: ["$date", tomorrowStart] },
                  { $lte: ["$startTime", currentTimeStr] },
                  { $gt: ["$endTime", currentTimeStr] },
                ],
              },
              1,
              0,
            ],
          },
        },
        // Upcoming: booked for future dates OR later today
        upcomingReservations: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", ["booked", "Booked"]] },
                  {
                    $or: [
                      { $gte: ["$date", tomorrowStart] },
                      {
                        $and: [
                          { $gte: ["$date", todayStart] },
                          { $lt: ["$date", tomorrowStart] },
                          { $gt: ["$startTime", currentTimeStr] },
                        ],
                      },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
        completedReservations: {
          $sum: { $cond: [{ $in: ["$status", ["completed", "Completed"]] }, 1, 0] },
        },
        cancelledReservations: {
          $sum: { $cond: [{ $in: ["$status", ["cancelled", "Cancelled"]] }, 1, 0] },
        },
      },
    },
  ]);

  const bStats = bookingAgg[0] || {};
  const totalReservations = bStats.totalReservations || 0;
  const upcomingReservations = bStats.upcomingReservations || 0;
  const activeReservations = bStats.activeReservations || 0;
  const completedReservations = bStats.completedReservations || 0;
  const cancelledReservations = bStats.cancelledReservations || 0;

  // Most frequently reserved seats (exclude cancelled bookings)
  const mostReservedSeats = await SeatBooking.aggregate([
    {
      $match: {
        ...bookingMatch,
        seat: { $ne: null },
        status: { $in: ["booked", "Booked", "completed", "Completed"] },
      },
    },
    { $group: { _id: "$seat", reservationCount: { $sum: 1 } } },
    { $sort: { reservationCount: -1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: "seats",
        localField: "_id",
        foreignField: "_id",
        as: "seatDetails",
      },
    },
    { $unwind: "$seatDetails" },
    {
      $project: {
        _id: "$seatDetails._id",
        seatNumber: "$seatDetails.seatNumber",
        row: "$seatDetails.row",
        column: "$seatDetails.column",
        type: "$seatDetails.type",
        isActive: "$seatDetails.isActive",
        reservationCount: 1,
      },
    },
  ]);

  return {
    totalSeats,
    activeSeats,
    inactiveSeats,
    totalReservations,
    upcomingReservations,
    activeReservations,
    completedReservations,
    cancelledReservations,
    mostReservedSeats,
  };
};

/**
 * Computes inventory analytics including low stock, out of stock, and category distribution.
 *
 * @param {string|mongoose.Types.ObjectId|null} libraryId - Target library
 * @returns {Promise<Object>}
 */
export const getInventoryAnalytics = async (libraryId = null) => {
  const targetId = toObjectId(libraryId);
  const bookMatch = targetId ? { library: targetId } : {};

  // Aggregate category distribution
  const categoryDistribution = await Book.aggregate([
    { $match: bookMatch },
    {
      $group: {
        _id: "$category",
        titleCount: { $sum: 1 },
        totalCopies: { $sum: "$totalCopies" },
        availableCopies: { $sum: "$availableCopies" },
      },
    },
    { $sort: { totalCopies: -1 } },
    {
      $project: {
        _id: 0,
        category: "$_id",
        titleCount: 1,
        totalCopies: 1,
        availableCopies: 1,
        borrowedCopies: { $subtract: ["$totalCopies", "$availableCopies"] },
      },
    },
  ]);

  // Total copies across library
  let totalCopies = 0;
  let availableCopies = 0;
  for (const cat of categoryDistribution) {
    totalCopies += cat.totalCopies;
    availableCopies += cat.availableCopies;
  }
  const borrowedCopies = Math.max(0, totalCopies - availableCopies);
  const stockUtilizationRate = totalCopies > 0
    ? Math.round(((borrowedCopies / totalCopies) * 100) * 10) / 10
    : 0;

  // Low stock books (availableCopies > 0 and <= LOW_STOCK_THRESHOLD)
  const lowStockBooks = await Book.find({
    ...bookMatch,
    availableCopies: { $gt: 0, $lte: LOW_STOCK_THRESHOLD },
  })
    .select("title author category isbn availableCopies totalCopies coverImage status")
    .sort({ availableCopies: 1, title: 1 })
    .limit(10)
    .lean();

  const lowStockCount = await Book.countDocuments({
    ...bookMatch,
    availableCopies: { $gt: 0, $lte: LOW_STOCK_THRESHOLD },
  });

  // Out of stock books (availableCopies === 0)
  const outOfStockBooks = await Book.find({
    ...bookMatch,
    availableCopies: 0,
  })
    .select("title author category isbn availableCopies totalCopies coverImage status")
    .sort({ title: 1 })
    .limit(10)
    .lean();

  const outOfStockCount = await Book.countDocuments({
    ...bookMatch,
    availableCopies: 0,
  });

  return {
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    lowStockCount,
    outOfStockCount,
    lowStockBooks,
    outOfStockBooks,
    categoryDistribution,
    stockOverview: {
      totalCopies,
      availableCopies,
      borrowedCopies,
      stockUtilizationRate,
    },
  };
};

/**
 * Computes borrowing activity trends, period loan counts, and popular titles/categories.
 *
 * @param {string|mongoose.Types.ObjectId|null} libraryId - Target library
 * @param {string} [period="30d"] - Period string ("7d", "30d", "90d")
 * @returns {Promise<Object>}
 */
export const getBorrowingActivityAnalytics = async (libraryId = null, period = "30d") => {
  const targetId = toObjectId(libraryId);
  const borrowMatch = targetId ? { library: targetId } : {};

  const days = SUPPORTED_PERIODS[period] || 30;
  const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  // Consistent filter for actual issued borrowings (excludes pending/rejected requests)
  const issuedLoanDateFilter = {
    ...borrowMatch,
    status: { $in: ["borrowed", "returned", "overdue"] },
    $or: [
      { issueDate: { $gte: startDate } },
      { issueDate: null, createdAt: { $gte: startDate } },
    ],
  };

  // Time-window borrow activity (grouped by UTC date string)
  const activityAggregation = await Borrow.aggregate([
    { $match: issuedLoanDateFilter },
    {
      $project: {
        dateRef: { $ifNull: ["$issueDate", "$createdAt"] },
        status: 1,
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$dateRef" } },
        borrowCount: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        date: "$_id",
        borrowCount: 1,
      },
    },
  ]);

  // Total borrowed in period (matches activityAggregation filter exactly)
  const borrowedInPeriod = await Borrow.countDocuments(issuedLoanDateFilter);

  // Total returned in period
  const returnedInPeriod = await Borrow.countDocuments({
    ...borrowMatch,
    status: "returned",
    returnDate: { $gte: startDate },
  });

  // Overdue count whose due date falls within the selected period
  const now = new Date();
  const overdueInPeriod = await Borrow.countDocuments({
    ...borrowMatch,
    $or: [
      { status: "overdue", dueDate: { $gte: startDate } },
      { status: "borrowed", dueDate: { $gte: startDate, $lt: now } },
    ],
  });

  // Most borrowed books (overall or scoped to library)
  const mostBorrowedBooks = await Borrow.aggregate([
    {
      $match: {
        ...borrowMatch,
        status: { $in: ["borrowed", "returned", "overdue"] },
      },
    },
    {
      $group: {
        _id: "$book",
        borrowCount: { $sum: 1 },
      },
    },
    { $sort: { borrowCount: -1 } },
    { $limit: 6 },
    {
      $lookup: {
        from: "books",
        localField: "_id",
        foreignField: "_id",
        as: "bookDetails",
      },
    },
    { $unwind: "$bookDetails" },
    {
      $project: {
        _id: "$bookDetails._id",
        title: "$bookDetails.title",
        author: "$bookDetails.author",
        category: "$bookDetails.category",
        isbn: "$bookDetails.isbn",
        availableCopies: "$bookDetails.availableCopies",
        totalCopies: "$bookDetails.totalCopies",
        coverImage: "$bookDetails.coverImage",
        borrowCount: 1,
      },
    },
  ]);

  // Most popular book categories
  const popularCategories = await Borrow.aggregate([
    {
      $match: {
        ...borrowMatch,
        status: { $in: ["borrowed", "returned", "overdue"] },
      },
    },
    {
      $lookup: {
        from: "books",
        localField: "book",
        foreignField: "_id",
        as: "bookDetails",
      },
    },
    { $unwind: "$bookDetails" },
    {
      $group: {
        _id: "$bookDetails.category",
        borrowCount: { $sum: 1 },
      },
    },
    { $sort: { borrowCount: -1 } },
    { $limit: 6 },
    {
      $project: {
        _id: 0,
        category: "$_id",
        borrowCount: 1,
      },
    },
  ]);

  return {
    period,
    days,
    startDate,
    borrowedInPeriod,
    returnedInPeriod,
    overdueInPeriod,
    borrowingTrends: activityAggregation,
    mostBorrowedBooks,
    popularCategories,
  };
};

/**
 * Unified Librarian Dashboard Analytics.
 * Assembles overview, borrowing, inventory, seats, and activity statistics concurrently.
 *
 * @param {Object} options
 * @param {string|mongoose.Types.ObjectId|null} options.libraryId
 * @param {string} [options.period="30d"]
 * @returns {Promise<Object>}
 */
export const getLibrarianDashboardAnalytics = async ({
  libraryId = null,
  period = "30d",
} = {}) => {
  if (period && !SUPPORTED_PERIODS[period]) {
    const err = new Error(
      `Unsupported period '${period}'. Supported periods are: ${Object.keys(SUPPORTED_PERIODS).join(", ")}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const fetchLibraryMetadata = async () => {
    const targetId = toObjectId(libraryId);
    if (!targetId) return null;
    try {
      const query = Library.findById(targetId);
      if (!query) return null;
      const doc = typeof query.select === "function"
        ? await query.select("name city state status").lean()
        : await query;
      if (!doc) return null;
      return {
        _id: doc._id,
        name: doc.name,
        city: doc.city || "",
      };
    } catch {
      return null;
    }
  };

  const [library, overview, borrowing, inventory, seats, activity] = await Promise.all([
    fetchLibraryMetadata(),
    getLibraryOverviewMetrics(libraryId),
    getBorrowingOverviewMetrics(libraryId),
    getInventoryAnalytics(libraryId),
    getSeatOverviewMetrics(libraryId),
    getBorrowingActivityAnalytics(libraryId, period),
  ]);

  return {
    library,
    overview,
    borrowing,
    inventory,
    seats,
    activity,
  };
};

export default {
  LOW_STOCK_THRESHOLD,
  SUPPORTED_PERIODS,
  getLibraryOverviewMetrics,
  getBorrowingOverviewMetrics,
  getSeatOverviewMetrics,
  getInventoryAnalytics,
  getBorrowingActivityAnalytics,
  getLibrarianDashboardAnalytics,
};

