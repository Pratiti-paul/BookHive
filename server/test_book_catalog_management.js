import mongoose from "mongoose";
import Book from "./models/Book.js";
import Borrow from "./models/Borrow.js";
import Library from "./models/Library.js";
import Review from "./models/Review.js";
import Wishlist from "./models/Wishlist.js";
import {
  createBook,
  getAllBooks,
  updateBook,
  deleteBook,
} from "./controllers/bookController.js";

function createMockResponse() {
  return {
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
}

let failures = 0;
let passed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  ✅ PASS: ${message}`);
  } else {
    failures++;
    console.error(`  ❌ FAIL: ${message}`);
  }
}

const libA = new mongoose.Types.ObjectId();
const libB = new mongoose.Types.ObjectId();
const bookId = new mongoose.Types.ObjectId();
const librarianA = { _id: new mongoose.Types.ObjectId(), role: "librarian", library: libA };
const adminUser = { _id: new mongoose.Types.ObjectId(), role: "admin" };
const studentUser = { _id: new mongoose.Types.ObjectId(), role: "student" };

async function runTests() {
  console.log("=== Running BookHive Phase 5E Book Catalog Management Tests ===\n");

  const origBookFind = Book.find;
  const origBookFindById = Book.findById;
  const origBookFindOne = Book.findOne;
  const origBookCreate = Book.create;
  const origBookFindByIdAndUpdate = Book.findByIdAndUpdate;
  const origBookCountDocuments = Book.countDocuments;
  const origLibraryFindById = Library.findById;
  const origBorrowFindOne = Borrow.findOne;
  const origReviewFindOne = Review.findOne;
  const origWishlistDeleteMany = Wishlist.deleteMany;

  try {
    // 1. createBook rejects totalCopies < 1 or non-integer
    console.log("Scenario 1: createBook validates totalCopies >= 1 integer");
    let res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: { title: "A", author: "B", isbn: "111", category: "Tech", totalCopies: 0 },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects totalCopies=0 (got ${res.statusCode})`);

    res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: { title: "A", author: "B", isbn: "111", category: "Tech", totalCopies: 2.5 },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects float totalCopies=2.5 (got ${res.statusCode})`);

    // 2. createBook rejects availableCopies > totalCopies and negative
    console.log("\nScenario 2: createBook validates availableCopies bounds");
    res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: {
          title: "A",
          author: "B",
          isbn: "111",
          category: "Tech",
          totalCopies: 3,
          availableCopies: 5,
        },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects availableCopies > totalCopies (got ${res.statusCode})`);

    res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: {
          title: "A",
          author: "B",
          isbn: "111",
          category: "Tech",
          totalCopies: 3,
          availableCopies: -1,
        },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects negative availableCopies (got ${res.statusCode})`);

    // 3. createBook auto-derives status="unavailable" when availableCopies=0 & rejects bad coverImage URL
    console.log("\nScenario 3: createBook derives status & validates coverImage URL");
    let createdPayload = null;
    Book.findOne = () => Promise.resolve(null);
    Book.create = (doc) => {
      createdPayload = doc;
      return Promise.resolve({ _id: bookId, ...doc });
    };
    Book.findById = () => ({
      populate: () => ({
        populate: () => Promise.resolve({ _id: bookId, ...createdPayload }),
      }),
    });

    res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: {
          title: "Zero Avail Book",
          author: "Author",
          isbn: "222",
          category: "Tech",
          totalCopies: 2,
          availableCopies: 0,
        },
      },
      res
    );
    assert(
      res.statusCode === 201 && createdPayload?.status === "unavailable",
      `Auto-sets status="unavailable" when availableCopies=0 (status=${createdPayload?.status})`
    );

    res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: {
          title: "Bad URL Book",
          author: "Author",
          isbn: "333",
          category: "Tech",
          totalCopies: 1,
          coverImage: "javascript:alert(1)",
        },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects javascript: coverImage URL (got ${res.statusCode})`);

    // 4. createBook handles MongoDB duplicate key 11000 as 409
    console.log("\nScenario 4: createBook maps Mongo 11000 race error to 409");
    Book.create = () => {
      const err = new Error("duplicate key");
      err.code = 11000;
      return Promise.reject(err);
    };
    res = createMockResponse();
    await createBook(
      {
        user: librarianA,
        body: { title: "Dup", author: "A", isbn: "444", category: "Tech", totalCopies: 1 },
      },
      res
    );
    assert(res.statusCode === 409, `Returns 409 on 11000 duplicate index error (got ${res.statusCode})`);

    // 5. Student role rejected from create/update/delete
    console.log("\nScenario 5: Student role rejected from book write operations");
    res = createMockResponse();
    await createBook(
      {
        user: studentUser,
        body: { title: "S", author: "A", isbn: "555", category: "Tech", totalCopies: 1 },
      },
      res
    );
    assert(res.statusCode === 403, `Student createBook rejected with 403 (got ${res.statusCode})`);

    Book.findById = () => Promise.resolve({ _id: bookId, library: libA, isbn: "555", totalCopies: 3, availableCopies: 3 });
    res = createMockResponse();
    await updateBook({ user: studentUser, params: { id: bookId.toString() }, body: { title: "Hack" } }, res);
    assert(res.statusCode === 403, `Student updateBook rejected with 403 (got ${res.statusCode})`);

    res = createMockResponse();
    await deleteBook({ user: studentUser, params: { id: bookId.toString() } }, res);
    assert(res.statusCode === 403, `Student deleteBook rejected with 403 (got ${res.statusCode})`);

    // 6. updateBook enforces field allowlist (ignores rating, totalReviews, addedBy)
    console.log("\nScenario 6: updateBook ignores protected fields (mass-assignment guard)");
    let capturedUpdate = null;
    Book.findById = () =>
      Promise.resolve({
        _id: bookId,
        library: libA,
        isbn: "978-111",
        totalCopies: 5,
        availableCopies: 3,
        status: "available",
      });
    Book.findByIdAndUpdate = (_id, updates) => {
      capturedUpdate = updates;
      return {
        populate: () => ({
          populate: () => Promise.resolve({ _id: bookId, ...updates }),
        }),
      };
    };

    res = createMockResponse();
    await updateBook(
      {
        user: librarianA,
        params: { id: bookId.toString() },
        body: {
          title: "Safe Title",
          rating: 5,
          totalReviews: 999,
          addedBy: new mongoose.Types.ObjectId(),
          library: libB,
        },
      },
      res
    );
    assert(
      res.statusCode === 200 &&
        capturedUpdate.title === "Safe Title" &&
        capturedUpdate.rating === undefined &&
        capturedUpdate.totalReviews === undefined &&
        capturedUpdate.addedBy === undefined &&
        capturedUpdate.library === undefined,
      "Mass-assignment fields and librarian library override stripped"
    );

    // 7. updateBook delta adjustment on totalCopies & blocks reduction below borrowed count
    console.log("\nScenario 7: updateBook adjusts availableCopies safely when only totalCopies changes");
    capturedUpdate = null;
    res = createMockResponse();
    await updateBook(
      {
        user: librarianA,
        params: { id: bookId.toString() },
        body: { totalCopies: 7 }, // was 5 total / 3 avail (2 borrowed) -> should become 7 / 5
      },
      res
    );
    assert(
      res.statusCode === 200 && capturedUpdate.totalCopies === 7 && capturedUpdate.availableCopies === 5,
      `Delta adjusted availableCopies from 3 to 5 (got ${capturedUpdate?.availableCopies})`
    );

    res = createMockResponse();
    await updateBook(
      {
        user: librarianA,
        params: { id: bookId.toString() },
        body: { totalCopies: 1 }, // 2 copies borrowed -> cannot reduce to 1
      },
      res
    );
    assert(
      res.statusCode === 400 && res.body?.message?.includes("currently borrowed"),
      `Rejects reducing totalCopies below borrowed count (got ${res.statusCode}: "${res.body?.message}")`
    );

    // 8. updateBook rejects availableCopies > totalCopies & marking available with 0 copies
    console.log("\nScenario 8: updateBook rejects invalid inventory and status mismatch");
    res = createMockResponse();
    await updateBook(
      {
        user: librarianA,
        params: { id: bookId.toString() },
        body: { totalCopies: 4, availableCopies: 6 },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects availableCopies > totalCopies (got ${res.statusCode})`);

    Book.findById = () =>
      Promise.resolve({
        _id: bookId,
        library: libA,
        isbn: "978-111",
        totalCopies: 3,
        availableCopies: 0,
        status: "unavailable",
      });
    res = createMockResponse();
    await updateBook(
      {
        user: librarianA,
        params: { id: bookId.toString() },
        body: { status: "available" },
      },
      res
    );
    assert(res.statusCode === 400, `Rejects status="available" when availableCopies=0 (got ${res.statusCode})`);

    // 9. Admin can reassign book to another library (checks ISBN uniqueness in target library)
    console.log("\nScenario 9: Admin reassigning library checks ISBN uniqueness in target library");
    Library.findById = () => Promise.resolve({ _id: libB, name: "Library B" });
    Book.findOne = ({ isbn, library }) => {
      if (isbn === "978-111" && library.toString() === libB.toString()) {
        return Promise.resolve({ _id: new mongoose.Types.ObjectId(), isbn, library });
      }
      return Promise.resolve(null);
    };
    res = createMockResponse();
    await updateBook(
      {
        user: adminUser,
        params: { id: bookId.toString() },
        body: { library: libB.toString() },
      },
      res
    );
    assert(res.statusCode === 400, `Blocks admin move when ISBN already exists in target library (got ${res.statusCode})`);

    // 10. getAllBooks searches ISBN, escapes regex, allowlists sort
    console.log("\nScenario 10: getAllBooks ISBN search, regex escaping & sort allowlisting");
    let capturedQuery = null;
    let capturedSort = null;
    Book.find = (q) => {
      capturedQuery = q;
      return {
        populate: () => ({
          populate: () => ({
            sort: (s) => {
              capturedSort = s;
              return {
                skip: () => ({
                  limit: () => Promise.resolve([]),
                }),
              };
            },
          }),
        }),
      };
    };
    Book.countDocuments = () => Promise.resolve(0);

    res = createMockResponse();
    await getAllBooks(
      { query: { search: "978-013(test)+", sort: "__proto__", page: "1", limit: "500" } },
      res
    );
    assert(res.statusCode === 200, `getAllBooks succeeded (got ${res.statusCode})`);
    assert(
      Array.isArray(capturedQuery?.$or) &&
        capturedQuery.$or.some((c) => c.isbn?.$regex === "978-013\\(test\\)\\+"),
      "ISBN search included and regex special characters escaped"
    );
    assert(capturedSort === "createdAt", `Unsafe sort fell back to createdAt (got ${capturedSort})`);

    // 11. deleteBook blocks borrowed/overdue/pending, historical borrows, and reviews
    console.log("\nScenario 11: deleteBook protects active, historical borrows, and reviews");
    let deletedCalled = false;
    let wishlistCleaned = false;
    Book.findById = () =>
      Promise.resolve({
        _id: bookId,
        library: libA,
        deleteOne: async () => {
          deletedCalled = true;
        },
      });

    // Active/overdue/pending borrow
    Borrow.findOne = (q) =>
      q.status?.$in ? Promise.resolve({ _id: new mongoose.Types.ObjectId(), status: "overdue" }) : Promise.resolve(null);
    res = createMockResponse();
    await deleteBook({ user: librarianA, params: { id: bookId.toString() } }, res);
    assert(res.statusCode === 400 && !deletedCalled, `Blocks delete when active/overdue/pending borrow exists (got ${res.statusCode})`);

    // Historical borrow
    Borrow.findOne = (q) =>
      q.status?.$in ? Promise.resolve(null) : Promise.resolve({ _id: new mongoose.Types.ObjectId(), status: "returned" });
    res = createMockResponse();
    await deleteBook({ user: librarianA, params: { id: bookId.toString() } }, res);
    assert(res.statusCode === 400 && !deletedCalled, `Blocks delete when historical borrow exists (got ${res.statusCode})`);

    // Review exists
    Borrow.findOne = () => Promise.resolve(null);
    Review.findOne = () => Promise.resolve({ _id: new mongoose.Types.ObjectId() });
    res = createMockResponse();
    await deleteBook({ user: librarianA, params: { id: bookId.toString() } }, res);
    assert(res.statusCode === 400 && !deletedCalled, `Blocks delete when review exists (got ${res.statusCode})`);

    // 12. deleteBook succeeds when no borrow/review references exist & cleans wishlist
    console.log("\nScenario 12: deleteBook succeeds cleanly and removes wishlist pointers");
    Review.findOne = () => Promise.resolve(null);
    Wishlist.deleteMany = async () => {
      wishlistCleaned = true;
      return { deletedCount: 1 };
    };
    res = createMockResponse();
    await deleteBook({ user: librarianA, params: { id: bookId.toString() } }, res);
    assert(
      res.statusCode === 200 && wishlistCleaned && deletedCalled,
      `Deleted book cleanly and removed wishlist references (got ${res.statusCode})`
    );
  } finally {
    Book.find = origBookFind;
    Book.findById = origBookFindById;
    Book.findOne = origBookFindOne;
    Book.create = origBookCreate;
    Book.findByIdAndUpdate = origBookFindByIdAndUpdate;
    Book.countDocuments = origBookCountDocuments;
    Library.findById = origLibraryFindById;
    Borrow.findOne = origBorrowFindOne;
    Review.findOne = origReviewFindOne;
    Wishlist.deleteMany = origWishlistDeleteMany;
  }

  console.log(
    `\n=== Book Catalog Tests Complete: ${passed} passed, ${failures} failed ===`
  );
  if (failures > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});
