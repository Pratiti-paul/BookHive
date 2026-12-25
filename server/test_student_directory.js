import mongoose from "mongoose";
import User from "./models/User.js";
import Library from "./models/Library.js";
import Borrow from "./models/Borrow.js";
import SeatBooking from "./models/SeatBooking.js";
import {
  getLibraryStudents,
  getLibraryStudentDetails,
} from "./controllers/librarianStudentController.js";
import { authorize } from "./middleware/authMiddleware.js";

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

const callController = async (fn, req) => {
  const res = createMockResponse();
  await fn(req, res, (err) => {
    if (err) {
      res.status(err.statusCode || 500).json({
        success: false,
        message: err.message,
      });
    }
  });
  return res;
};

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
  console.log("=== Running BookHive Phase 5D.3 Library Student Directory Verification ===\n");

  const libA = new mongoose.Types.ObjectId();
  const libB = new mongoose.Types.ObjectId();
  const librarianA = new mongoose.Types.ObjectId();
  const admin1 = new mongoose.Types.ObjectId();
  const student1 = new mongoose.Types.ObjectId(); // Borrowed in Lib A
  const student2 = new mongoose.Types.ObjectId(); // Seat-only in Lib A (no borrows)
  const student3 = new mongoose.Types.ObjectId(); // Only in Lib B
  const student4 = new mongoose.Types.ObjectId(); // New student with no activity

  const origUserFind = User.find;
  const origUserFindOne = User.findOne;
  const origLibraryFindById = Library.findById;
  const origBorrowDistinct = Borrow.distinct;
  const origBorrowAggregate = Borrow.aggregate;
  const origBorrowFind = Borrow.find;
  const origSeatDistinct = SeatBooking.distinct;
  const origSeatAggregate = SeatBooking.aggregate;

  const mockUsers = [
    { _id: student1, name: "Alice Reader", email: "alice@test.com", profileImage: "", password: "hashed_secret_password_1", createdAt: new Date() },
    { _id: student2, name: "Bob Desk", email: "bob@test.com", profileImage: "https://example.com/bob.png", password: "hashed_secret_password_2", createdAt: new Date() },
    { _id: student3, name: "Carol BranchB", email: "carol@test.com", profileImage: "", password: "hashed_secret_password_3", createdAt: new Date() },
    { _id: student4, name: "Dave New", email: "dave@test.com", profileImage: "", password: "hashed_secret_password_4", createdAt: new Date() },
  ];

  const setupDefaultMocks = () => {
    Borrow.distinct = (field, query) => {
      if (query?.library?.toString() === libA.toString()) return Promise.resolve([student1]);
      if (query?.library?.toString() === libB.toString()) return Promise.resolve([student3]);
      return Promise.resolve([]);
    };

    SeatBooking.distinct = (field, query) => {
      if (query?.library?.toString() === libA.toString()) return Promise.resolve([student2]);
      if (query?.library?.toString() === libB.toString()) return Promise.resolve([]);
      return Promise.resolve([]);
    };

    Library.findById = (id) => {
      if (id?.toString() === libA.toString()) return Promise.resolve({ _id: libA, name: "Library A" });
      if (id?.toString() === libB.toString()) return Promise.resolve({ _id: libB, name: "Library B" });
      return Promise.resolve(null);
    };

    Borrow.aggregate = () =>
      Promise.resolve([
        {
          _id: student1,
          totalBorrows: 3,
          activeLoans: 1,
          overdueLoans: 1,
          pendingRequests: 0,
          returnedBooks: 2,
          totalFines: 20,
          lastBorrowAt: new Date(),
        },
      ]);

    SeatBooking.aggregate = () =>
      Promise.resolve([
        {
          _id: student2,
          seatBookingsCount: 2,
          lastSeatBookingAt: new Date(),
        },
      ]);

    User.find = (query) => {
      let list = [...mockUsers];
      if (query?._id?.$in) {
        const allowed = new Set(query._id.$in.map((id) => id.toString()));
        list = list.filter((u) => allowed.has(u._id.toString()));
      }
      if (query?.$or) {
        const pattern = query.$or[0]?.name?.$regex;
        if (pattern) {
          const rx = new RegExp(pattern, "i");
          list = list.filter((u) => rx.test(u.name) || rx.test(u.email));
        }
      }
      return {
        select: (sel) => ({
          sort: () => ({
            lean: () => {
              // Strip password unless explicitly selected (verifies safe projection)
              const projected = list.map((u) => {
                if (sel && sel.includes("password")) return { ...u };
                const { password, ...safe } = u;
                return safe;
              });
              return Promise.resolve(projected);
            },
          }),
        }),
      };
    };
  };

  try {
    setupDefaultMocks();

    // -------------------------------------------------------------
    // SCENARIO 1: Librarian sees only students associated with their library
    // -------------------------------------------------------------
    console.log("Scenario 1: Librarian sees only students associated with Library A (borrow + seat)");
    const res1 = await callController(getLibraryStudents, {
      user: { _id: librarianA, role: "librarian", library: libA },
      query: {},
    });
    assert(res1.statusCode === 200, `Status is 200 OK (got ${res1.statusCode})`);
    const ids1 = (res1.body?.data?.students || []).map((s) => s._id.toString());
    assert(ids1.includes(student1.toString()), "Includes student1 (borrower in Library A)");
    assert(ids1.includes(student2.toString()), "Includes student2 (seat booking in Library A)");
    assert(!ids1.includes(student3.toString()), "Excludes student3 (Library B only)");
    assert(!ids1.includes(student4.toString()), "Excludes student4 (no activity in Library A)");
    assert(res1.body?.data?.scope?.libraryId === libA.toString(), "Response scope locked to Library A");

    // -------------------------------------------------------------
    // SCENARIO 2: Librarian cannot override library scope via query parameter
    // -------------------------------------------------------------
    console.log("\nScenario 2: Librarian cannot override library scope via libraryId query");
    const res2 = await callController(getLibraryStudents, {
      user: { _id: librarianA, role: "librarian", library: libA },
      query: { libraryId: libB.toString() },
    });
    assert(res2.statusCode === 403, `Cross-library query rejected with 403 (got ${res2.statusCode})`);
    assert(res2.body?.message?.includes("another library"), "Error forbids cross-library access");

    // -------------------------------------------------------------
    // SCENARIO 3: Unassigned librarian is rejected
    // -------------------------------------------------------------
    console.log("\nScenario 3: Unassigned librarian is rejected with 403");
    const res3 = await callController(getLibraryStudents, {
      user: { _id: librarianA, role: "librarian", library: null },
      query: {},
    });
    assert(res3.statusCode === 403, `Unassigned librarian rejected with 403 (got ${res3.statusCode})`);
    assert(res3.body?.message?.includes("No library assigned"), "Error mentions missing library assignment");

    // -------------------------------------------------------------
    // SCENARIO 4: Admin global access returns all students
    // -------------------------------------------------------------
    console.log("\nScenario 4: Admin global access returns all platform students");
    const res4 = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: {},
    });
    assert(res4.statusCode === 200, `Admin global returns 200 OK (got ${res4.statusCode})`);
    assert(res4.body?.data?.scope?.isGlobal === true, "Scope reports isGlobal: true");
    assert(res4.body?.data?.students?.length === 4, `Returns all 4 students (got ${res4.body?.data?.students?.length})`);

    // -------------------------------------------------------------
    // SCENARIO 5: Admin library filtering
    // -------------------------------------------------------------
    console.log("\nScenario 5: Admin can filter directory by specific libraryId");
    const res5 = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { libraryId: libB.toString() },
    });
    assert(res5.statusCode === 200, `Admin filtered returns 200 OK (got ${res5.statusCode})`);
    const ids5 = (res5.body?.data?.students || []).map((s) => s._id.toString());
    assert(ids5.length === 1 && ids5[0] === student3.toString(), "Returns only student3 for Library B");

    const res5Bad = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { libraryId: "not-an-object-id" },
    });
    assert(res5Bad.statusCode === 400, `Invalid libraryId rejected with 400 (got ${res5Bad.statusCode})`);

    // -------------------------------------------------------------
    // SCENARIO 6: Student role is rejected (middleware & controller)
    // -------------------------------------------------------------
    console.log("\nScenario 6: Student role is rejected");
    let nextCalled = false;
    const res6Mw = createMockResponse();
    authorize("librarian", "admin")({ user: { _id: student1, role: "student" } }, res6Mw, () => {
      nextCalled = true;
    });
    assert(res6Mw.statusCode === 403 && !nextCalled, "authorize middleware blocks student with 403");

    const res6Ctrl = await callController(getLibraryStudents, {
      user: { _id: student1, role: "student" },
      query: {},
    });
    assert(res6Ctrl.statusCode === 403, `Controller rejects student with 403 (got ${res6Ctrl.statusCode})`);

    // -------------------------------------------------------------
    // SCENARIO 7: Search validation & regex escaping
    // -------------------------------------------------------------
    console.log("\nScenario 7: Search validation and regex escaping");
    let capturedSearchQuery = null;
    const prevUserFind = User.find;
    User.find = (q) => {
      capturedSearchQuery = q;
      return prevUserFind(q);
    };
    const res7 = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { search: "alice+test(1)" },
    });
    assert(res7.statusCode === 200, "Special regex search does not crash");
    assert(
      capturedSearchQuery?.$or?.[0]?.name?.$regex === "alice\\+test\\(1\\)",
      `Regex metacharacters escaped (got "${capturedSearchQuery?.$or?.[0]?.name?.$regex}")`
    );
    User.find = prevUserFind;

    const res7Long = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { search: "a".repeat(101) },
    });
    assert(res7Long.statusCode === 400, `Oversized search (>100 chars) rejected with 400 (got ${res7Long.statusCode})`);

    // -------------------------------------------------------------
    // SCENARIO 8: Pagination limits & borrowStatus validation
    // -------------------------------------------------------------
    console.log("\nScenario 8: Pagination max limit clamping and borrowStatus validation");
    const res8 = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { page: "1", limit: "999" },
    });
    assert(res8.body?.data?.pagination?.limit === 50, `Limit clamped to max 50 (got ${res8.body?.data?.pagination?.limit})`);

    const res8Page = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { page: "2", limit: "2" },
    });
    assert(res8Page.body?.data?.students?.length === 2, "Page 2 with limit 2 returns 2 students");
    assert(res8Page.body?.data?.pagination?.totalPages === 2, "totalPages is 2");

    const res8Invalid = await callController(getLibraryStudents, {
      user: { _id: admin1, role: "admin" },
      query: { borrowStatus: "bogus" },
    });
    assert(res8Invalid.statusCode === 400, `Invalid borrowStatus rejected with 400 (got ${res8Invalid.statusCode})`);

    // -------------------------------------------------------------
    // SCENARIO 9: Sensitive fields are never returned
    // -------------------------------------------------------------
    console.log("\nScenario 9: Sensitive fields excluded from response");
    const serialized = JSON.stringify(res4.body);
    assert(!serialized.includes("password"), "Serialized response contains no password key");
    assert(!serialized.includes("hashed_secret"), "Serialized response contains no password hash");

    // -------------------------------------------------------------
    // SCENARIO 10: Students with no borrowing history handled cleanly
    // -------------------------------------------------------------
    console.log("\nScenario 10: Students with no borrowing history handled cleanly");
    const res10 = await callController(getLibraryStudents, {
      user: { _id: librarianA, role: "librarian", library: libA },
      query: { borrowStatus: "none" },
    });
    assert(res10.statusCode === 200, "borrowStatus=none returns 200 OK");
    assert(res10.body?.data?.students?.length === 1, "Returns student2 (seat-only, 0 borrows)");
    assert(res10.body?.data?.students?.[0]?.borrowingStats?.totalBorrows === 0, "totalBorrows is 0");
    assert(res10.body?.data?.students?.[0]?.borrowingStats?.seatBookingsCount === 2, "seatBookingsCount is 2");

    // -------------------------------------------------------------
    // SCENARIO 11: Student details endpoint scoping & validation
    // -------------------------------------------------------------
    console.log("\nScenario 11: Student detail view enforces library scope and ObjectId validation");
    User.findOne = (q) => ({
      select: () => ({
        lean: () => {
          const found = mockUsers.find((u) => u._id.toString() === q._id.toString());
          if (!found) return Promise.resolve(null);
          const { password, ...safe } = found;
          return Promise.resolve(safe);
        },
      }),
    });

    let capturedDetailBorrowQuery = null;
    Borrow.find = (q) => {
      capturedDetailBorrowQuery = q;
      return {
        populate: () => ({
          populate: () => ({
            sort: () => ({
              limit: () => ({
                lean: () =>
                  Promise.resolve([
                    { _id: new mongoose.Types.ObjectId(), status: "borrowed", dueDate: new Date(Date.now() - 86400000), fine: 0 },
                    { _id: new mongoose.Types.ObjectId(), status: "returned", returnDate: new Date(), fine: 10 },
                  ]),
              }),
            }),
          }),
        }),
      };
    };

    const res11Invalid = await callController(getLibraryStudentDetails, {
      user: { _id: librarianA, role: "librarian", library: libA },
      params: { studentId: "bad-id" },
      query: {},
    });
    assert(res11Invalid.statusCode === 400, "Invalid studentId rejected with 400");

    // Librarian A cannot view student3 (who only used Library B)
    const res11Cross = await callController(getLibraryStudentDetails, {
      user: { _id: librarianA, role: "librarian", library: libA },
      params: { studentId: student3.toString() },
      query: {},
    });
    assert(res11Cross.statusCode === 403, `Cross-library student detail rejected with 403 (got ${res11Cross.statusCode})`);

    // Librarian A views student1 strictly scoped to Library A
    const res11Ok = await callController(getLibraryStudentDetails, {
      user: { _id: librarianA, role: "librarian", library: libA },
      params: { studentId: student1.toString() },
      query: {},
    });
    assert(res11Ok.statusCode === 200, `Valid student detail returns 200 OK (got ${res11Ok.statusCode})`);
    assert(capturedDetailBorrowQuery?.library?.toString() === libA.toString(), "Detail borrow query strictly scoped to Library A");
    assert(res11Ok.body?.data?.currentLoans?.length === 1, "Categorizes 1 current loan");
    assert(res11Ok.body?.data?.overdueLoans?.length === 1, "Detects 1 overdue loan");
    assert(res11Ok.body?.data?.borrowingHistory?.length === 1, "Categorizes 1 history record");

    // -------------------------------------------------------------
    // SCENARIO 12: Empty library returns clean empty response
    // -------------------------------------------------------------
    console.log("\nScenario 12: Empty library returns empty list & zero summary");
    Borrow.distinct = () => Promise.resolve([]);
    SeatBooking.distinct = () => Promise.resolve([]);
    const res12 = await callController(getLibraryStudents, {
      user: { _id: librarianA, role: "librarian", library: libA },
      query: {},
    });
    assert(res12.statusCode === 200, "Empty library returns 200 OK");
    assert(res12.body?.data?.students?.length === 0, "Empty students array returned");
    assert(res12.body?.data?.summary?.totalStudents === 0, "totalStudents is 0");
  } finally {
    User.find = origUserFind;
    User.findOne = origUserFindOne;
    Library.findById = origLibraryFindById;
    Borrow.distinct = origBorrowDistinct;
    Borrow.aggregate = origBorrowAggregate;
    Borrow.find = origBorrowFind;
    SeatBooking.distinct = origSeatDistinct;
    SeatBooking.aggregate = origSeatAggregate;
  }

  console.log("\n========================================================");
  if (testFailures === 0) {
    console.log("🎉 ALL 12 PHASE 5D.3 STUDENT DIRECTORY TESTS PASSED!\n");
    process.exit(0);
  } else {
    console.error(`❌ ${testFailures} TEST(S) FAILED.\n`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unhandled test error:", err);
  process.exit(1);
});
