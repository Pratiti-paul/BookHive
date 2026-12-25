import mongoose from "mongoose";
import app from "./app.js";
import Book from "./models/Book.js";
import Borrow from "./models/Borrow.js";
import Seat from "./models/Seat.js";
import SeatBooking from "./models/SeatBooking.js";
import Library from "./models/Library.js";
import { protect, authorize } from "./middleware/authMiddleware.js";
import {
  getLibrarianDashboard,
  getLibrarianInventory,
  getLibrarianActivity,
  getLibrarianPopularBooks,
} from "./controllers/analyticsController.js";
import {
  getLibraryOverviewMetrics,
  getBorrowingOverviewMetrics,
  getSeatOverviewMetrics,
  getInventoryAnalytics,
  getBorrowingActivityAnalytics,
  getLibrarianDashboardAnalytics,
  LOW_STOCK_THRESHOLD,
  SUPPORTED_PERIODS,
} from "./services/librarianAnalyticsService.js";

function createMockResponse() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
}

let testFailures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    testFailures++;
  }
}

async function runTests() {
  console.log("=== Running BookHive Phase 5A Librarian Dashboard & Analytics Verification ===\n");

  const libraryIdA = new mongoose.Types.ObjectId();
  const libraryIdB = new mongoose.Types.ObjectId();
  const librarianIdA = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();

  const originalBookAggregate = Book.aggregate;
  const originalBookFind = Book.find;
  const originalBookCountDocuments = Book.countDocuments;
  const originalBorrowAggregate = Borrow.aggregate;
  const originalBorrowCountDocuments = Borrow.countDocuments;
  const originalSeatAggregate = Seat.aggregate;
  const originalSeatBookingAggregate = SeatBooking.aggregate;
  const originalLibraryFindById = Library.findById;

  try {
    // -------------------------------------------------------------
    // SCENARIO 1: Authentication requirements (unauthenticated request rejected with 401)
    // -------------------------------------------------------------
    console.log("Scenario 1: Authentication requirements");
    {
      const req = { headers: {} };
      const res = createMockResponse();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });

      assert(res.statusCode === 401, `Unauthenticated request returns 401 (got ${res.statusCode})`);
      assert(res.body?.success === false, "Response has success: false");
      assert(!nextCalled, "Next() was not called for unauthenticated request");
    }

    // -------------------------------------------------------------
    // SCENARIO 2: Librarian role authorization (student role rejected with 403)
    // -------------------------------------------------------------
    console.log("\nScenario 2: Librarian role authorization");
    {
      const authMiddleware = authorize("librarian", "admin");
      const req = { user: { _id: studentId, role: "student" } };
      const res = createMockResponse();
      let nextCalled = false;

      authMiddleware(req, res, () => { nextCalled = true; });

      assert(res.statusCode === 403, `Student role rejected with 403 Forbidden (got ${res.statusCode})`);
      assert(!nextCalled, "Next() was not called for student role");
    }

    // -------------------------------------------------------------
    // SCENARIO 3: Library isolation (Librarian A cannot access Library B analytics)
    // -------------------------------------------------------------
    console.log("\nScenario 3: Library isolation");
    {
      // Librarian A tries to request analytics for Library B via query parameter
      const req = {
        user: { _id: librarianIdA, role: "librarian", library: libraryIdA },
        query: { libraryId: libraryIdB.toString() },
      };
      const res = createMockResponse();

      await getLibrarianDashboard(req, res, (err) => {
        if (err) res.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(res.statusCode === 403, `Cross-library analytics request rejected with 403 (got ${res.statusCode})`);
      assert(res.body?.message?.includes("another library"), "Error message forbids cross-library access");
    }

    // -------------------------------------------------------------
    // SCENARIO 4: Total book counts (active and total book counts match DB records)
    // -------------------------------------------------------------
    console.log("\nScenario 4: Total book counts");
    {
      let capturedMatch = null;
      Book.aggregate = (pipeline) => {
        capturedMatch = pipeline[0].$match;
        return Promise.resolve([
          {
            _id: null,
            totalBooks: 42,
            totalActiveBooks: 40,
            totalCopies: 120,
            availableCopies: 85,
          },
        ]);
      };

      Seat.aggregate = () => Promise.resolve([
        { _id: null, totalSeats: 20, totalActiveSeats: 18, inactiveSeats: 2 },
      ]);

      const metrics = await getLibraryOverviewMetrics(libraryIdA);

      assert(capturedMatch.library.toString() === libraryIdA.toString(), "Book query strictly scoped to libraryIdA");
      assert(metrics.totalBooks === 42, `Total books matches aggregate count (got ${metrics.totalBooks})`);
      assert(metrics.totalActiveBooks === 40, `Active books matches count (got ${metrics.totalActiveBooks})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 5: Total available and borrowed copies
    // -------------------------------------------------------------
    console.log("\nScenario 5: Total available and borrowed copies");
    {
      Book.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalBooks: 10,
          totalActiveBooks: 10,
          totalCopies: 50,
          availableCopies: 32,
        },
      ]);
      Seat.aggregate = () => Promise.resolve([]);

      const metrics = await getLibraryOverviewMetrics(libraryIdA);

      assert(metrics.totalCopies === 50, "Total copies is 50");
      assert(metrics.availableCopies === 32, "Available copies is 32");
      assert(metrics.borrowedCopies === 18, `Borrowed copies correctly calculated as 50 - 32 = 18 (got ${metrics.borrowedCopies})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 6: Pending borrow requests
    // -------------------------------------------------------------
    console.log("\nScenario 6: Pending borrow requests");
    {
      Borrow.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalBorrowings: 30,
          currentlyBorrowed: 10,
          overdueBorrowings: 2,
          pendingBorrowRequests: 7,
          pendingRenewalRequests: 3,
          returnedBooks: 18,
          rejectedRequests: 2,
        },
      ]);

      const borrowing = await getBorrowingOverviewMetrics(libraryIdA);

      assert(borrowing.pendingBorrowRequests === 7, `Pending borrow requests count is 7 (got ${borrowing.pendingBorrowRequests})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 7: Pending renewal requests
    // -------------------------------------------------------------
    console.log("\nScenario 7: Pending renewal requests");
    {
      Borrow.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalBorrowings: 15,
          currentlyBorrowed: 5,
          overdueBorrowings: 1,
          pendingBorrowRequests: 2,
          pendingRenewalRequests: 4,
          returnedBooks: 8,
          rejectedRequests: 0,
        },
      ]);

      const borrowing = await getBorrowingOverviewMetrics(libraryIdA);

      assert(borrowing.pendingRenewalRequests === 4, `Pending renewal requests count is 4 (got ${borrowing.pendingRenewalRequests})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 8: Overdue borrowing counts
    // -------------------------------------------------------------
    console.log("\nScenario 8: Overdue borrowing counts");
    {
      Borrow.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalBorrowings: 25,
          currentlyBorrowed: 12,
          overdueBorrowings: 5,
          pendingBorrowRequests: 1,
          pendingRenewalRequests: 1,
          returnedBooks: 7,
          rejectedRequests: 0,
        },
      ]);

      const borrowing = await getBorrowingOverviewMetrics(libraryIdA);

      assert(borrowing.overdueBorrowings === 5, `Overdue borrowing count is 5 (got ${borrowing.overdueBorrowings})`);
      assert(borrowing.onTimeBorrowed === 12, `On-time borrowed count is 12 (got ${borrowing.onTimeBorrowed})`);
      assert(borrowing.totalActiveBorrowings === 17, `totalActiveBorrowings = 12 on-time + 5 overdue = 17 (no double-count)`);
    }

    // -------------------------------------------------------------
    // SCENARIO 8B: Pipeline stages prevent double-counting overdue loans
    // -------------------------------------------------------------
    console.log("\nScenario 8B: Borrowing overview pipeline separates onTimeBorrowed from overdueBorrowings");
    {
      let capturedBorrowPipeline = null;
      Borrow.aggregate = (pipeline) => {
        capturedBorrowPipeline = pipeline;
        return Promise.resolve([
          {
            _id: null,
            totalBorrowings: 20,
            onTimeBorrowed: 6,
            overdueBorrowings: 4,
            pendingBorrowRequests: 3,
            pendingRenewalRequests: 1,
            returnedBooks: 7,
            rejectedRequests: 0,
          },
        ]);
      };

      const borrowing = await getBorrowingOverviewMetrics(libraryIdA);
      const groupStage = capturedBorrowPipeline.find((s) => s.$group)?.$group;
      assert(Boolean(groupStage?.onTimeBorrowed), "Pipeline computes onTimeBorrowed separately");
      assert(borrowing.totalActiveBorrowings === 10, `totalActiveBorrowings is 6 + 4 = 10 (got ${borrowing.totalActiveBorrowings})`);
      assert(borrowing.currentlyBorrowed === 6, `currentlyBorrowed reflects on-time active loans (6)`);
    }

    // -------------------------------------------------------------
    // SCENARIO 9: Returned borrowing counts
    // -------------------------------------------------------------
    console.log("\nScenario 9: Returned borrowing counts");
    {
      Borrow.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalBorrowings: 50,
          currentlyBorrowed: 10,
          overdueBorrowings: 2,
          pendingBorrowRequests: 0,
          pendingRenewalRequests: 0,
          returnedBooks: 38,
          rejectedRequests: 0,
        },
      ]);

      const borrowing = await getBorrowingOverviewMetrics(libraryIdA);

      assert(borrowing.returnedBooks === 38, `Returned books count is 38 (got ${borrowing.returnedBooks})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 10: Active and inactive seat counts
    // -------------------------------------------------------------
    console.log("\nScenario 10: Active and inactive seat counts");
    {
      Seat.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalSeats: 30,
          activeSeats: 25,
          inactiveSeats: 5,
        },
      ]);

      SeatBooking.aggregate = () => Promise.resolve([
        {
          _id: null,
          totalReservations: 10,
          upcomingReservations: 4,
          completedReservations: 5,
          cancelledReservations: 1,
        },
      ]);

      const seats = await getSeatOverviewMetrics(libraryIdA);

      assert(seats.totalSeats === 30, "Total seats is 30");
      assert(seats.activeSeats === 25, "Active seats is 25");
      assert(seats.inactiveSeats === 5, "Inactive seats is 5");
    }

    // -------------------------------------------------------------
    // SCENARIO 11: Seat reservation status aggregation
    // -------------------------------------------------------------
    console.log("\nScenario 11: Seat reservation status aggregation");
    {
      Seat.aggregate = () => Promise.resolve([]);
      let capturedMostReservedMatch = null;
      SeatBooking.aggregate = (pipeline) => {
        if (pipeline[1]?.$group?.reservationCount) {
          capturedMostReservedMatch = pipeline[0]?.$match;
          // most reserved seats pipeline
          return Promise.resolve([
            {
              seatDetails: {
                _id: new mongoose.Types.ObjectId(),
                seatNumber: "A1",
                row: 1,
                column: 1,
                type: "window",
                isActive: true,
              },
              reservationCount: 15,
            },
          ]);
        }
        return Promise.resolve([
          {
            _id: null,
            totalReservations: 60,
            activeReservations: 3,
            upcomingReservations: 12,
            completedReservations: 40,
            cancelledReservations: 8,
          },
        ]);
      };

      const seats = await getSeatOverviewMetrics(libraryIdA);

      assert(seats.totalReservations === 60, `Total reservations is 60 (got ${seats.totalReservations})`);
      assert(seats.activeReservations === 3, `Active (in-progress) reservations is 3 (got ${seats.activeReservations})`);
      assert(seats.upcomingReservations === 12, `Upcoming reservations is 12 (got ${seats.upcomingReservations})`);
      assert(seats.completedReservations === 40, `Completed reservations is 40 (got ${seats.completedReservations})`);
      assert(seats.cancelledReservations === 8, `Cancelled reservations is 8 (got ${seats.cancelledReservations})`);
      assert(
        Array.isArray(capturedMostReservedMatch?.status?.$in) &&
          !capturedMostReservedMatch.status.$in.includes("cancelled") &&
          !capturedMostReservedMatch.status.$in.includes("Cancelled"),
        "mostReservedSeats excludes cancelled bookings"
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 12: Date-period filtering (validates 7d, 30d, 90d, rejects invalid)
    // -------------------------------------------------------------
    console.log("\nScenario 12: Date-period filtering");
    {
      // Valid period: 7d
      assert(SUPPORTED_PERIODS["7d"] === 7, "7d period is supported and maps to 7 days");
      assert(SUPPORTED_PERIODS["30d"] === 30, "30d period is supported and maps to 30 days");
      assert(SUPPORTED_PERIODS["90d"] === 90, "90d period is supported and maps to 90 days");

      // Invalid period: 365d
      const reqInvalid = {
        user: { _id: librarianIdA, role: "librarian", library: libraryIdA },
        query: { period: "365d" },
      };
      const resInvalid = createMockResponse();

      await getLibrarianDashboard(reqInvalid, resInvalid, (err) => {
        if (err) resInvalid.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(resInvalid.statusCode === 400, `Unsupported period '365d' rejected with 400 (got ${resInvalid.statusCode})`);
      assert(resInvalid.body?.message?.includes("Unsupported period"), "Error explains supported periods");
    }

    // -------------------------------------------------------------
    // SCENARIO 13: Popular books and categories
    // -------------------------------------------------------------
    console.log("\nScenario 13: Popular books and categories");
    {
      const mockPopularBooks = [
        {
          _id: new mongoose.Types.ObjectId(),
          title: "Clean Code",
          author: "Robert C. Martin",
          category: "Software Engineering",
          isbn: "978-0132350884",
          availableCopies: 2,
          totalCopies: 5,
          borrowCount: 28,
        },
      ];

      const mockCategories = [
        { category: "Software Engineering", borrowCount: 45 },
        { category: "Algorithms", borrowCount: 22 },
      ];

      let capturedTrendMatch = null;
      const capturedCountQueries = [];
      Borrow.aggregate = (pipeline) => {
        if (pipeline.some((s) => s.$group?._id === "$book")) {
          return Promise.resolve(mockPopularBooks);
        }
        if (pipeline.some((s) => s.$group?._id === "$bookDetails.category")) {
          return Promise.resolve(mockCategories);
        }
        capturedTrendMatch = pipeline[0]?.$match;
        return Promise.resolve([]);
      };

      Borrow.countDocuments = (query) => {
        capturedCountQueries.push(query);
        return Promise.resolve(10);
      };

      const activity = await getBorrowingActivityAnalytics(libraryIdA, "30d");

      assert(activity.mostBorrowedBooks.length === 1, "Returns 1 popular book");
      assert(activity.mostBorrowedBooks[0].title === "Clean Code", "Top book is Clean Code");
      assert(activity.mostBorrowedBooks[0].borrowCount === 28, "Top book has borrowCount 28");
      assert(activity.popularCategories.length === 2, "Returns 2 popular categories");
      assert(activity.popularCategories[0].category === "Software Engineering", "Top category is Software Engineering");
      assert(
        Array.isArray(capturedTrendMatch?.status?.$in) &&
          !capturedTrendMatch.status.$in.includes("pending") &&
          !capturedTrendMatch.status.$in.includes("rejected"),
        "borrowingTrends excludes pending and rejected requests"
      );
      const borrowedCountQuery = capturedCountQueries[0];
      assert(
        Array.isArray(borrowedCountQuery?.status?.$in) &&
          !borrowedCountQuery.status.$in.includes("pending") &&
          !borrowedCountQuery.status.$in.includes("rejected"),
        "borrowedInPeriod excludes pending and rejected requests"
      );
      const overdueCountQuery = capturedCountQueries[2];
      assert(
        overdueCountQuery?.$or?.every((cond) => Boolean(cond.dueDate?.$gte)),
        "overdueInPeriod filters by period startDate"
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 14: Empty library behavior (0 counts, no crashes)
    // -------------------------------------------------------------
    console.log("\nScenario 14: Empty library behavior");
    {
      Book.aggregate = () => Promise.resolve([]);
      Seat.aggregate = () => Promise.resolve([]);
      Borrow.aggregate = () => Promise.resolve([]);
      SeatBooking.aggregate = () => Promise.resolve([]);
      Book.find = () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([]) }) }) }) });
      Book.countDocuments = () => Promise.resolve(0);
      Borrow.countDocuments = () => Promise.resolve(0);

      const data = await getLibrarianDashboardAnalytics({ libraryId: libraryIdA, period: "30d" });

      assert(data.overview.totalBooks === 0, "totalBooks is 0 for empty library");
      assert(data.overview.totalCopies === 0, "totalCopies is 0");
      assert(data.overview.availableCopies === 0, "availableCopies is 0");
      assert(data.borrowing.totalBorrowings === 0, "totalBorrowings is 0");
      assert(data.seats.totalSeats === 0, "totalSeats is 0");
      assert(Array.isArray(data.inventory.lowStockBooks), "lowStockBooks is an array");
      assert(data.inventory.lowStockBooks.length === 0, "lowStockBooks is empty");
      assert(Array.isArray(data.activity.mostBorrowedBooks), "mostBorrowedBooks is an array");
      assert(data.activity.mostBorrowedBooks.length === 0, "mostBorrowedBooks is empty");
    }

    // -------------------------------------------------------------
    // SCENARIO 15: Missing library assignment (librarian with null library receives 403)
    // -------------------------------------------------------------
    console.log("\nScenario 15: Missing library assignment");
    {
      const req = {
        user: { _id: librarianIdA, role: "librarian", library: null },
      };
      const res = createMockResponse();

      await getLibrarianDashboard(req, res, (err) => {
        if (err) res.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(res.statusCode === 403, `Unassigned librarian rejected with 403 (got ${res.statusCode})`);
      assert(res.body?.message?.includes("No library assigned"), "Error cites missing library assignment");
    }

    // -------------------------------------------------------------
    // SCENARIO 16: Admin global access
    // -------------------------------------------------------------
    console.log("\nScenario 16: Admin global access");
    {
      let capturedMatchGlobal = null;
      Book.aggregate = (pipeline) => {
        capturedMatchGlobal = pipeline[0].$match;
        return Promise.resolve([
          { _id: null, totalBooks: 150, totalActiveBooks: 145, totalCopies: 500, availableCopies: 350 },
        ]);
      };
      Seat.aggregate = () => Promise.resolve([]);
      Borrow.aggregate = () => Promise.resolve([]);
      SeatBooking.aggregate = () => Promise.resolve([]);
      Book.find = () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: () => Promise.resolve([]) }) }) }) });
      Book.countDocuments = () => Promise.resolve(0);
      Borrow.countDocuments = () => Promise.resolve(0);

      // Admin requests global dashboard without libraryId
      const reqGlobal = {
        user: { _id: adminId, role: "admin" },
        query: {},
      };
      const resGlobal = createMockResponse();

      await getLibrarianDashboard(reqGlobal, resGlobal, (err) => {
        if (err) resGlobal.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(resGlobal.statusCode === 200, "Admin global access returns 200 OK");
      assert(Object.keys(capturedMatchGlobal).length === 0, "Global query has unconstrained match filter {}");
      assert(resGlobal.body?.data?.overview?.totalBooks === 150, "Admin receives platform-wide book count (150)");
      assert(resGlobal.body?.data?.library === null, "Global admin dashboard has null library metadata");

      // Admin requests specific library
      Library.findById = (id) => Promise.resolve({ _id: libraryIdA, name: "Central Library", city: "Pune" });
      const reqSpecific = {
        user: { _id: adminId, role: "admin" },
        query: { libraryId: libraryIdA.toString() },
      };
      const resSpecific = createMockResponse();

      await getLibrarianDashboard(reqSpecific, resSpecific, (err) => {
        if (err) resSpecific.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(resSpecific.statusCode === 200, "Admin specific library access returns 200 OK");
      assert(resSpecific.body?.data?.library?.name === "Central Library", "Specific library dashboard returns library metadata");
    }

    // -------------------------------------------------------------
    // SCENARIO 17: No private student information in responses
    // -------------------------------------------------------------
    console.log("\nScenario 17: No private student information in responses");
    {
      const req = {
        user: { _id: librarianIdA, role: "librarian", library: libraryIdA },
        query: {},
      };
      const res = createMockResponse();

      await getLibrarianDashboard(req, res, (err) => {
        if (err) res.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      const serialized = JSON.stringify(res.body);

      assert(!serialized.includes("password"), "Serialized response contains no password field");
      assert(!serialized.includes("email"), "Serialized response contains no email addresses");
      assert(!serialized.includes(studentId.toString()), "Serialized response contains no student ID");
      assert(res.body?.data?.overview !== undefined, "Response contains safe aggregate overview");
      assert(res.body?.data?.inventory !== undefined, "Response contains inventory data");
    }

    // -------------------------------------------------------------
    // SCENARIO 18: Analytics do not mutate inventory or borrowing records
    // -------------------------------------------------------------
    console.log("\nScenario 18: Analytics do not mutate inventory or borrowing records");
    {
      let mutateCalled = false;
      const originalBookSave = Book.prototype.save;
      const originalBorrowSave = Borrow.prototype.save;
      const originalBookUpdate = Book.updateOne;
      const originalBorrowUpdate = Borrow.updateOne;

      Book.prototype.save = () => { mutateCalled = true; };
      Borrow.prototype.save = () => { mutateCalled = true; };
      Book.updateOne = () => { mutateCalled = true; };
      Borrow.updateOne = () => { mutateCalled = true; };

      const req = {
        user: { _id: librarianIdA, role: "librarian", library: libraryIdA },
        query: { period: "7d" },
      };
      const res = createMockResponse();

      await getLibrarianDashboard(req, res, (err) => {
        if (err) res.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(res.statusCode === 200, "Analytics calculation succeeds (200 OK)");
      assert(mutateCalled === false, "No database write or update method was invoked during analytics");

      Book.prototype.save = originalBookSave;
      Borrow.prototype.save = originalBorrowSave;
      Book.updateOne = originalBookUpdate;
      Borrow.updateOne = originalBorrowUpdate;
    }

  } finally {
    Book.aggregate = originalBookAggregate;
    Book.find = originalBookFind;
    Book.countDocuments = originalBookCountDocuments;
    Borrow.aggregate = originalBorrowAggregate;
    Borrow.countDocuments = originalBorrowCountDocuments;
    Seat.aggregate = originalSeatAggregate;
    SeatBooking.aggregate = originalSeatBookingAggregate;
    Library.findById = originalLibraryFindById;
  }

  console.log("\n========================================================");
  if (testFailures === 0) {
    console.log("🎉 ALL 18 PHASE 5A LIBRARIAN ANALYTICS TESTS PASSED!\n");
    process.exit(0);
  } else {
    console.error(`❌ ${testFailures} TEST(S) FAILED.\n`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unhandled test suite error:", err);
  process.exit(1);
});
