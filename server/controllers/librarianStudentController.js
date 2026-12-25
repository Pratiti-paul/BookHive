import mongoose from "mongoose";
import User from "../models/User.js";
import Library from "../models/Library.js";
import Borrow from "../models/Borrow.js";
import SeatBooking from "../models/SeatBooking.js";

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;
const ALLOWED_BORROW_FILTERS = new Set([
  "all",
  "active",
  "overdue",
  "pending",
  "returned",
  "none",
]);

const escapeRegex = (str = "") =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toObjectId = (id) => {
  if (!id) return null;
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === "string" && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return null;
};

/**
 * Resolves and authorizes the library scope for the requesting user.
 * - Librarians are strictly locked to req.user.library. Passing a different libraryId returns 403.
 * - Unassigned librarians receive 403.
 * - Admins receive global scope (null) or a validated libraryId.
 */
const resolveLibraryScope = async (req) => {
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

    const requestedLib = req.query.libraryId || req.query.library;
    if (requestedLib && requestedLib.toString() !== user.library.toString()) {
      const err = new Error(
        "You don't have permission to access students for another library."
      );
      err.statusCode = 403;
      throw err;
    }

    return user.library;
  }

  if (user.role === "admin") {
    const requestedLib = req.query.libraryId || req.query.library;
    if (requestedLib) {
      if (!mongoose.Types.ObjectId.isValid(requestedLib)) {
        const err = new Error("Invalid library ID.");
        err.statusCode = 400;
        throw err;
      }
      const exists = await Library.findById(requestedLib);
      if (!exists) {
        const err = new Error("Specified library not found.");
        err.statusCode = 404;
        throw err;
      }
      return requestedLib;
    }
    return null;
  }

  const err = new Error("You don't have permission to access this resource.");
  err.statusCode = 403;
  throw err;
};

/**
 * Computes borrowing statistics for a list of student IDs, strictly scoped to targetLibraryId
 * (or globally when targetLibraryId is null for admins).
 */
const getBorrowingStatsMap = async (studentIds, targetLibraryId = null) => {
  const statsMap = new Map();
  if (!studentIds || studentIds.length === 0) return statsMap;

  const objectIds = studentIds.map((id) => toObjectId(id)).filter(Boolean);
  const libObjId = toObjectId(targetLibraryId);
  const now = new Date();

  const borrowMatch = {
    student: { $in: objectIds },
    ...(libObjId ? { library: libObjId } : {}),
  };

  const seatMatch = {
    student: { $in: objectIds },
    ...(libObjId ? { library: libObjId } : {}),
  };

  const [borrowAgg, seatAgg] = await Promise.all([
    Borrow.aggregate([
      { $match: borrowMatch },
      {
        $group: {
          _id: "$student",
          totalBorrows: { $sum: 1 },
          activeLoans: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $eq: ["$status", "borrowed"] },
                    { $eq: ["$status", "overdue"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          overdueLoans: {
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
          pendingRequests: {
            $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
          },
          returnedBooks: {
            $sum: { $cond: [{ $eq: ["$status", "returned"] }, 1, 0] },
          },
          totalFines: { $sum: { $ifNull: ["$fine", 0] } },
          lastBorrowAt: { $max: "$createdAt" },
        },
      },
    ]),
    SeatBooking.aggregate([
      { $match: seatMatch },
      {
        $group: {
          _id: "$student",
          seatBookingsCount: { $sum: 1 },
          lastSeatBookingAt: { $max: "$createdAt" },
        },
      },
    ]),
  ]);

  const ensureEntry = (idStr) => {
    if (!statsMap.has(idStr)) {
      statsMap.set(idStr, {
        totalBorrows: 0,
        activeLoans: 0,
        overdueLoans: 0,
        pendingRequests: 0,
        returnedBooks: 0,
        totalFines: 0,
        seatBookingsCount: 0,
        lastActivityAt: null,
      });
    }
    return statsMap.get(idStr);
  };

  for (const row of borrowAgg) {
    const entry = ensureEntry(row._id.toString());
    entry.totalBorrows = row.totalBorrows || 0;
    entry.activeLoans = row.activeLoans || 0;
    entry.overdueLoans = row.overdueLoans || 0;
    entry.pendingRequests = row.pendingRequests || 0;
    entry.returnedBooks = row.returnedBooks || 0;
    entry.totalFines = row.totalFines || 0;
    if (row.lastBorrowAt) entry.lastActivityAt = row.lastBorrowAt;
  }

  for (const row of seatAgg) {
    const entry = ensureEntry(row._id.toString());
    entry.seatBookingsCount = row.seatBookingsCount || 0;
    if (row.lastSeatBookingAt) {
      if (
        !entry.lastActivityAt ||
        new Date(row.lastSeatBookingAt) > new Date(entry.lastActivityAt)
      ) {
        entry.lastActivityAt = row.lastSeatBookingAt;
      }
    }
  }

  return statsMap;
};

const emptyBorrowingStats = () => ({
  totalBorrows: 0,
  activeLoans: 0,
  overdueLoans: 0,
  pendingRequests: 0,
  returnedBooks: 0,
  totalFines: 0,
  seatBookingsCount: 0,
  lastActivityAt: null,
});

/**
 * Finds the IDs of all students associated with a specific library via Borrow or SeatBooking.
 * Because User.library is null for students in BookHive, library membership is derived from
 * real interactions (borrows and seat reservations) at that branch.
 */
const getLibraryAssociatedStudentIds = async (targetLibraryId) => {
  const libObjId = toObjectId(targetLibraryId);
  const [borrowStudentIds, seatStudentIds] = await Promise.all([
    Borrow.distinct("student", { library: libObjId }),
    SeatBooking.distinct("student", { library: libObjId }),
  ]);

  const idSet = new Set();
  for (const id of borrowStudentIds || []) {
    if (id) idSet.add(id.toString());
  }
  for (const id of seatStudentIds || []) {
    if (id) idSet.add(id.toString());
  }

  return Array.from(idSet)
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));
};

/**
 * @desc    List students for librarian's assigned library (or global / filtered for admin)
 * @route   GET /api/librarian/students
 * @access  Private (Librarian, Admin)
 */
export const getLibraryStudents = async (req, res, next) => {
  try {
    const targetLibraryId = await resolveLibraryScope(req);

    const rawSearch =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (rawSearch.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Search query cannot exceed 100 characters.",
      });
    }

    const rawFilter =
      typeof req.query.borrowStatus === "string"
        ? req.query.borrowStatus.toLowerCase().trim()
        : "all";
    if (!ALLOWED_BORROW_FILTERS.has(rawFilter)) {
      return res.status(400).json({
        success: false,
        message: `Invalid borrowStatus filter '${rawFilter}'. Supported values: ${Array.from(ALLOWED_BORROW_FILTERS).join(", ")}.`,
      });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );

    const userQuery = { role: "student" };

    // When scoped to a specific library, derive membership from Borrow / SeatBooking records
    if (targetLibraryId) {
      const associatedIds = await getLibraryAssociatedStudentIds(targetLibraryId);
      if (associatedIds.length === 0) {
        return res.status(200).json({
          success: true,
          data: {
            students: [],
            summary: {
              totalStudents: 0,
              studentsWithActiveLoans: 0,
              studentsWithOverdue: 0,
            },
            pagination: {
              page,
              limit,
              total: 0,
              totalPages: 1,
            },
            scope: {
              libraryId: targetLibraryId.toString(),
              isGlobal: false,
            },
          },
        });
      }
      userQuery._id = { $in: associatedIds };
    }

    if (rawSearch) {
      const regex = { $regex: escapeRegex(rawSearch), $options: "i" };
      userQuery.$or = [{ name: regex }, { email: regex }];
    }

    // Fetch matching students with strictly safe field projection
    const matchedStudents = await User.find(userQuery)
      .select("name email profileImage createdAt")
      .sort({ name: 1 })
      .lean();

    const matchedIds = matchedStudents.map((s) => s._id);
    const statsMap = await getBorrowingStatsMap(matchedIds, targetLibraryId);

    // Attach scoped borrowing statistics
    const enrichedStudents = matchedStudents.map((student) => ({
      _id: student._id,
      name: student.name,
      email: student.email,
      profileImage: student.profileImage || "",
      createdAt: student.createdAt,
      borrowingStats: statsMap.get(student._id.toString()) || emptyBorrowingStats(),
    }));

    // Summary counts across all matched students (before borrowStatus filter)
    const summary = {
      totalStudents: enrichedStudents.length,
      studentsWithActiveLoans: enrichedStudents.filter(
        (s) => s.borrowingStats.activeLoans > 0
      ).length,
      studentsWithOverdue: enrichedStudents.filter(
        (s) => s.borrowingStats.overdueLoans > 0
      ).length,
    };

    // Apply optional borrowing-status filter
    const filteredStudents = enrichedStudents.filter((student) => {
      const st = student.borrowingStats;
      switch (rawFilter) {
        case "active":
          return st.activeLoans > 0;
        case "overdue":
          return st.overdueLoans > 0;
        case "pending":
          return st.pendingRequests > 0;
        case "returned":
          return st.returnedBooks > 0;
        case "none":
          return st.totalBorrows === 0;
        default:
          return true;
      }
    });

    const total = filteredStudents.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const startIndex = (safePage - 1) * limit;
    const paginatedStudents = filteredStudents.slice(startIndex, startIndex + limit);

    return res.status(200).json({
      success: true,
      data: {
        students: paginatedStudents,
        summary,
        pagination: {
          page: safePage,
          limit,
          total,
          totalPages,
        },
        scope: {
          libraryId: targetLibraryId ? targetLibraryId.toString() : null,
          isGlobal: !targetLibraryId,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get safe student detail view with library-scoped borrowing activity
 * @route   GET /api/librarian/students/:studentId
 * @access  Private (Librarian, Admin)
 */
export const getLibraryStudentDetails = async (req, res, next) => {
  try {
    const targetLibraryId = await resolveLibraryScope(req);
    const { studentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid student ID.",
      });
    }

    const student = await User.findOne({ _id: studentId, role: "student" })
      .select("name email profileImage createdAt")
      .lean();

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found.",
      });
    }

    // For librarians, verify the student has actually interacted with their assigned library
    if (targetLibraryId) {
      const associatedIds = await getLibraryAssociatedStudentIds(targetLibraryId);
      const isAssociated = associatedIds.some(
        (id) => id.toString() === studentId.toString()
      );
      if (!isAssociated) {
        return res.status(403).json({
          success: false,
          message:
            "You don't have permission to view students who have no activity in your library.",
        });
      }
    }

    const borrowQuery = {
      student: student._id,
      ...(targetLibraryId ? { library: toObjectId(targetLibraryId) } : {}),
    };

    const [statsMap, borrows] = await Promise.all([
      getBorrowingStatsMap([student._id], targetLibraryId),
      Borrow.find(borrowQuery)
        .populate("book", "title author isbn coverImage category")
        .populate("library", "name city")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);

    const now = new Date();
    const currentLoans = borrows.filter(
      (b) => b.status === "borrowed" || b.status === "overdue"
    );
    const overdueLoans = borrows.filter(
      (b) =>
        b.status === "overdue" ||
        (b.status === "borrowed" && b.dueDate && new Date(b.dueDate) < now)
    );
    const pendingRequests = borrows.filter((b) => b.status === "pending");
    const borrowingHistory = borrows.filter(
      (b) => b.status === "returned" || b.status === "rejected"
    );

    return res.status(200).json({
      success: true,
      data: {
        student: {
          _id: student._id,
          name: student.name,
          email: student.email,
          profileImage: student.profileImage || "",
          createdAt: student.createdAt,
        },
        borrowingStats:
          statsMap.get(student._id.toString()) || emptyBorrowingStats(),
        currentLoans,
        overdueLoans,
        pendingRequests,
        borrowingHistory,
        scope: {
          libraryId: targetLibraryId ? targetLibraryId.toString() : null,
          isGlobal: !targetLibraryId,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export default {
  getLibraryStudents,
  getLibraryStudentDetails,
};
