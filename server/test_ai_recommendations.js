import mongoose from "mongoose";
import app from "./app.js";
import Book from "./models/Book.js";
import Borrow from "./models/Borrow.js";
import Wishlist from "./models/Wishlist.js";
import Review from "./models/Review.js";
import { protect, authorize } from "./middleware/authMiddleware.js";
import { getRecommendations } from "./controllers/aiController.js";
import { buildStudentReadingProfile } from "./services/recommendationProfileService.js";
import { generateRecommendationCandidates } from "./services/recommendationCandidateService.js";
import { scoreAndRankCandidates } from "./services/recommendationScoringService.js";
import {
  enhanceRecommendationsWithAI,
  setAIGenerator,
  resetAIGenerator,
} from "./services/recommendationExplanationService.js";
import { getStudentRecommendations } from "./services/recommendationService.js";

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
  console.log("=== Running BookHive Phase 4C Personalized AI Book Recommendations Verification ===\n");

  const originalApiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = originalApiKey || "test_gemini_key_for_testing";

  const studentId1 = new mongoose.Types.ObjectId();
  const studentId2 = new mongoose.Types.ObjectId();
  const librarianId = new mongoose.Types.ObjectId();
  const libraryId1 = new mongoose.Types.ObjectId();
  const libraryId2 = new mongoose.Types.ObjectId();

  const bookA = {
    _id: new mongoose.Types.ObjectId(),
    title: "Clean Code",
    author: "Robert C. Martin",
    category: "Software Engineering",
    description: "Craftsmanship in software design.",
    isbn: "978-0132350884",
    totalCopies: 5,
    availableCopies: 3,
    status: "available",
    rating: 4.8,
    totalReviews: 20,
    library: { _id: libraryId1, name: "Central Library", city: "Metropolis" },
  };

  const bookB = {
    _id: new mongoose.Types.ObjectId(),
    title: "The Pragmatic Programmer",
    author: "Andy Hunt",
    category: "Software Engineering",
    description: "Journey to mastery.",
    isbn: "978-0201616224",
    totalCopies: 4,
    availableCopies: 2,
    status: "available",
    rating: 4.7,
    totalReviews: 15,
    library: { _id: libraryId1, name: "Central Library", city: "Metropolis" },
  };

  const bookC = {
    _id: new mongoose.Types.ObjectId(),
    title: "Dune",
    author: "Frank Herbert",
    category: "Science Fiction",
    description: "Epic desert planet sci-fi.",
    isbn: "978-0441172719",
    totalCopies: 6,
    availableCopies: 4,
    status: "available",
    rating: 4.9,
    totalReviews: 35,
    library: { _id: libraryId2, name: "Westside Library", city: "Gotham" },
  };

  const bookBorrowed = {
    _id: new mongoose.Types.ObjectId(),
    title: "Currently Borrowed Book",
    author: "Active Author",
    category: "Software Engineering",
    availableCopies: 0,
    status: "available",
    totalCopies: 2,
    rating: 4.0,
    library: { _id: libraryId1, name: "Central Library" },
  };

  const bookReturned = {
    _id: new mongoose.Types.ObjectId(),
    title: "Already Read Book",
    author: "Prior Author",
    category: "Software Engineering",
    availableCopies: 2,
    status: "available",
    totalCopies: 2,
    rating: 4.5,
    library: { _id: libraryId1, name: "Central Library" },
  };

  const originalBorrowFind = Borrow.find;
  const originalWishlistFind = Wishlist.find;
  const originalReviewFind = Review.find;
  const originalBookFind = Book.find;

  try {
    // -------------------------------------------------------------
    // SCENARIO 1: Unauthenticated requests are rejected (401)
    // -------------------------------------------------------------
    console.log("Scenario 1: Unauthenticated requests are rejected");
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
    // SCENARIO 2: Non-student roles are rejected (403)
    // -------------------------------------------------------------
    console.log("\nScenario 2: Non-student roles are rejected");
    {
      const authorizeStudent = authorize("student");
      const req = { user: { _id: librarianId, role: "librarian" } };
      const res = createMockResponse();
      let nextCalled = false;

      authorizeStudent(req, res, () => { nextCalled = true; });

      assert(res.statusCode === 403, `Librarian role rejected with 403 (got ${res.statusCode})`);
      assert(!nextCalled, "Next() was not called for librarian");
    }

    // -------------------------------------------------------------
    // SCENARIO 3: Student profile uses only authenticated student's records
    // -------------------------------------------------------------
    console.log("\nScenario 3: Student profile uses only authenticated student's records");
    {
      let queriedBorrowStudent = null;
      let queriedWishlistStudent = null;
      let queriedReviewStudent = null;

      Borrow.find = (filter) => {
        queriedBorrowStudent = filter.student;
        return {
          populate: () => ({
            lean: () => Promise.resolve([
              {
                student: studentId1,
                book: bookReturned,
                status: "returned",
              },
            ]),
          }),
        };
      };

      Wishlist.find = (filter) => {
        queriedWishlistStudent = filter.student;
        return {
          populate: () => ({
            lean: () => Promise.resolve([]),
          }),
        };
      };

      Review.find = (filter) => {
        queriedReviewStudent = filter.student;
        return {
          populate: () => ({
            lean: () => Promise.resolve([]),
          }),
        };
      };

      const profile = await buildStudentReadingProfile(studentId1);

      assert(queriedBorrowStudent.toString() === studentId1.toString(), "Borrow query scoped to studentId1");
      assert(queriedWishlistStudent.toString() === studentId1.toString(), "Wishlist query scoped to studentId1");
      assert(queriedReviewStudent.toString() === studentId1.toString(), "Review query scoped to studentId1");
      assert(profile.hasHistory === true, "Profile reflects student's reading history");
    }

    // -------------------------------------------------------------
    // SCENARIO 4: Student with no history receives cold-start recommendations
    // -------------------------------------------------------------
    console.log("\nScenario 4: Student with no history receives cold-start recommendations");
    {
      Borrow.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Wishlist.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Review.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });

      Book.find = () => ({
        populate: () => ({
          sort: () => ({
            limit: () => Promise.resolve([bookA, bookC]),
          }),
        }),
      });

      const res = await getStudentRecommendations({ studentId: studentId1 });

      assert(res.personalized === false, "Cold-start returns personalized: false");
      assert(res.source === "catalog_discovery", "Cold-start reports source as catalog_discovery");
      assert(res.recommendations.length === 2, `Returns 2 cold-start books (got ${res.recommendations.length})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 5: Borrowing history affects candidate ranking
    // -------------------------------------------------------------
    console.log("\nScenario 5: Borrowing history affects candidate ranking");
    {
      // Student 1 has returned a Software Engineering book
      const profileWithBorrow = {
        hasHistory: true,
        topCategories: ["Software Engineering"],
        topAuthors: ["Robert C. Martin"],
        preferredCategories: [{ category: "Software Engineering", score: 6.0 }],
        currentlyBorrowedIds: [],
        readBookIds: [],
        wishlistBookIds: [],
        wishlistCategories: [],
      };

      const scored = scoreAndRankCandidates({
        candidates: [bookC, bookA], // Dune (Sci-Fi) vs Clean Code (Software Engineering)
        profile: profileWithBorrow,
        isColdStart: false,
      });

      assert(scored[0].book.title === "Clean Code", "Software Engineering book ranked #1 due to borrowing history");
      assert(scored[0].score > scored[1].score, "Clean Code scored higher than Dune");
      assert(scored[0].reasons.some((r) => r.includes("category")), "Includes category match reason");
    }

    // -------------------------------------------------------------
    // SCENARIO 6: Wishlist data affects candidate ranking
    // -------------------------------------------------------------
    console.log("\nScenario 6: Wishlist data affects candidate ranking");
    {
      // Book B is in the student's wishlist
      const profileWithWishlist = {
        hasHistory: true,
        topCategories: [],
        topAuthors: [],
        preferredCategories: [],
        currentlyBorrowedIds: [],
        readBookIds: [],
        wishlistBookIds: [bookB._id.toString()],
        wishlistCategories: ["Software Engineering"],
      };

      const scored = scoreAndRankCandidates({
        candidates: [bookA, bookB],
        profile: profileWithWishlist,
        isColdStart: false,
      });

      assert(scored[0].book.title === "The Pragmatic Programmer", "Wishlisted book ranked #1");
      assert(scored[0].reasons.includes("Saved in your wishlist"), "Reason lists 'Saved in your wishlist'");
    }

    // -------------------------------------------------------------
    // SCENARIO 7: Reviews affect recommendation ranking
    // -------------------------------------------------------------
    console.log("\nScenario 7: Reviews affect recommendation ranking");
    {
      Borrow.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Wishlist.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Review.find = () => ({
        populate: () => ({
          lean: () => Promise.resolve([
            {
              student: studentId1,
              book: { category: "Science Fiction", author: "Frank Herbert" },
              rating: 5,
            },
          ]),
        }),
      });

      const profile = await buildStudentReadingProfile(studentId1);
      assert(profile.topCategories.includes("Science Fiction"), "Science Fiction became top category from 5-star review");

      const scored = scoreAndRankCandidates({
        candidates: [bookA, bookC],
        profile,
        isColdStart: false,
      });

      assert(scored[0].book.title === "Dune", "5-star reviewed category ranked #1");
    }

    // -------------------------------------------------------------
    // SCENARIO 8: Currently borrowed books are excluded from candidates
    // -------------------------------------------------------------
    console.log("\nScenario 8: Currently borrowed books are excluded from candidates");
    {
      let capturedExcluded = null;
      Book.find = (filter) => {
        capturedExcluded = filter._id?.$nin || [];
        return {
          populate: () => ({
            sort: () => ({
              limit: () => Promise.resolve([bookA]),
            }),
          }),
        };
      };

      const profile = {
        hasHistory: true,
        currentlyBorrowedIds: [bookBorrowed._id.toString()],
        readBookIds: [bookReturned._id.toString()],
        topCategories: ["Software Engineering"],
        topAuthors: [],
      };

      await generateRecommendationCandidates({ profile, limit: 5 });

      assert(capturedExcluded.includes(bookBorrowed._id.toString()), "Currently borrowed book excluded via $nin");
      assert(capturedExcluded.includes(bookReturned._id.toString()), "Already returned book excluded via $nin");
    }

    // -------------------------------------------------------------
    // SCENARIO 9: Unavailable books are excluded from borrowable recommendations
    // -------------------------------------------------------------
    console.log("\nScenario 9: Unavailable books are excluded from borrowable recommendations");
    {
      let capturedFilter = null;
      Book.find = (filter) => {
        capturedFilter = filter;
        return {
          populate: () => ({
            sort: () => ({
              limit: () => Promise.resolve([]),
            }),
          }),
        };
      };

      await generateRecommendationCandidates({
        profile: { hasHistory: false },
        limit: 5,
      });

      assert(capturedFilter.availableCopies?.$gt === 0, "Filter requires availableCopies > 0");
      assert(capturedFilter.status === "available", "Filter requires status: 'available'");
    }

    // -------------------------------------------------------------
    // SCENARIO 10: Duplicate books are removed
    // -------------------------------------------------------------
    console.log("\nScenario 10: Duplicate books are removed");
    {
      // Mock returning duplicate instances of bookA
      Book.find = () => ({
        populate: () => ({
          sort: () => ({
            limit: () => Promise.resolve([bookA, bookA, bookB]),
          }),
        }),
      });

      const { candidates } = await generateRecommendationCandidates({
        profile: { hasHistory: false },
        limit: 5,
      });

      assert(candidates.length === 2, `Duplicate book removed, returned 2 unique books (got ${candidates.length})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 11: Library filtering works correctly
    // -------------------------------------------------------------
    console.log("\nScenario 11: Library filtering works correctly");
    {
      let capturedLibrary = null;
      Book.find = (filter) => {
        capturedLibrary = filter.library;
        return {
          populate: () => ({
            sort: () => ({
              limit: () => Promise.resolve([bookA]),
            }),
          }),
        };
      };

      await generateRecommendationCandidates({
        profile: { hasHistory: false },
        libraryId: libraryId1,
      });

      assert(capturedLibrary.toString() === libraryId1.toString(), "Candidate generation filtered by libraryId1");
    }

    // -------------------------------------------------------------
    // SCENARIO 12: Invalid library IDs are rejected (400)
    // -------------------------------------------------------------
    console.log("\nScenario 12: Invalid library IDs are rejected");
    {
      let caughtError = null;
      try {
        await getStudentRecommendations({
          studentId: studentId1,
          libraryId: "not-a-valid-object-id",
        });
      } catch (err) {
        caughtError = err;
      }

      assert(caughtError !== null, "Throws error for invalid libraryId");
      assert(caughtError?.statusCode === 400, `Returns 400 Bad Request (got ${caughtError?.statusCode})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 13: Invalid Gemini book IDs are discarded
    // -------------------------------------------------------------
    console.log("\nScenario 13: Invalid Gemini book IDs are discarded");
    {
      setAIGenerator(async () => ({
        data: {
          explanations: [
            { bookId: bookA._id.toString(), explanation: "Gemini explanation for Clean Code." },
            { bookId: "fictional_hallucinated_id_123", explanation: "Hallucinated explanation." },
          ],
        },
      }));

      const scored = [
        {
          book: bookA,
          score: 8.0,
          reasons: ["Test reason"],
          fallbackExplanation: "Baseline explanation for Clean Code",
          explanation: "Baseline explanation for Clean Code",
        },
      ];

      const { recommendations } = await enhanceRecommendationsWithAI({
        scoredCandidates: scored,
        profile: { hasHistory: false },
      });

      assert(recommendations[0].explanation === "Gemini explanation for Clean Code.", "Valid book explanation updated");
      assert(!recommendations.some((r) => r.book._id === "fictional_hallucinated_id_123"), "Hallucinated ID was not added to recommendations");
    }

    // -------------------------------------------------------------
    // SCENARIO 14: Gemini failure preserves deterministic recommendations
    // -------------------------------------------------------------
    console.log("\nScenario 14: Gemini failure preserves deterministic recommendations");
    {
      setAIGenerator(async () => {
        const timeoutErr = new Error("Gemini AI request timed out");
        timeoutErr.statusCode = 504;
        throw timeoutErr;
      });

      const scored = [
        {
          book: bookA,
          score: 8.0,
          reasons: ["Category match"],
          fallbackExplanation: "Deterministic fallback explanation",
          explanation: "Deterministic fallback explanation",
        },
      ];

      const { recommendations, aiEnhanced } = await enhanceRecommendationsWithAI({
        scoredCandidates: scored,
        profile: { hasHistory: false },
      });

      assert(recommendations.length === 1, "Preserved 1 recommendation despite AI timeout");
      assert(recommendations[0].explanation === "Deterministic fallback explanation", "Used deterministic fallback explanation");
      assert(aiEnhanced === false, "Reports aiEnhanced: false when AI timed out");
    }

    // -------------------------------------------------------------
    // SCENARIO 15: Missing Gemini configuration does not break recommendations
    // -------------------------------------------------------------
    console.log("\nScenario 15: Missing Gemini configuration does not break recommendations");
    {
      const originalKey = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;

      const scored = [
        {
          book: bookA,
          score: 8.0,
          reasons: ["Category match"],
          fallbackExplanation: "Deterministic fallback",
          explanation: "Deterministic fallback",
        },
      ];

      const { recommendations, aiEnhanced } = await enhanceRecommendationsWithAI({
        scoredCandidates: scored,
        profile: { hasHistory: false },
      });

      assert(recommendations.length === 1, "Recommendations returned without error when key is missing");
      assert(aiEnhanced === false, "aiEnhanced is false when unconfigured");

      process.env.GEMINI_API_KEY = originalKey;
    }

    // -------------------------------------------------------------
    // SCENARIO 16: Private user information is not sent to Gemini
    // -------------------------------------------------------------
    console.log("\nScenario 16: Private user information is not sent to Gemini");
    {
      let capturedPrompt = "";
      setAIGenerator(async ({ prompt }) => {
        capturedPrompt = prompt;
        return { data: { explanations: [] } };
      });

      const profile = {
        hasHistory: true,
        topCategories: ["Software Engineering"],
        topAuthors: ["Robert C. Martin"],
        wishlistCategories: ["DevOps"],
        studentId: studentId1.toString(),
      };

      const scored = [
        {
          book: bookA,
          score: 8.0,
          reasons: ["Category match"],
          fallbackExplanation: "Baseline explanation",
          explanation: "Baseline explanation",
        },
      ];

      await enhanceRecommendationsWithAI({ scoredCandidates: scored, profile });

      assert(!capturedPrompt.includes("password"), "Prompt does not contain password");
      assert(!capturedPrompt.includes("email"), "Prompt does not contain email");
      assert(!capturedPrompt.includes(studentId1.toString()), "Prompt does not contain raw student ObjectId");
      assert(capturedPrompt.includes("Software Engineering"), "Prompt contains public category interest");
    }

    // -------------------------------------------------------------
    // SCENARIO 17: Recommendation limit is validated and bounded
    // -------------------------------------------------------------
    console.log("\nScenario 17: Recommendation limit is validated and bounded");
    {
      Borrow.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Wishlist.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Review.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });

      let capturedLimit = 0;
      Book.find = () => ({
        populate: () => ({
          sort: () => ({
            limit: (l) => {
              capturedLimit = l;
              return Promise.resolve([bookA]);
            },
          }),
        }),
      });

      // Test limit clamped to 20 when given 500
      await getStudentRecommendations({ studentId: studentId1, limit: 500 });
      assert(capturedLimit <= 20, `Candidate limit bounded to <= 20 (got ${capturedLimit})`);

      // Test invalid non-number defaults to 6
      await getStudentRecommendations({ studentId: studentId1, limit: "invalid-number" });
      assert(capturedLimit === 12, `Default limit * 2 = 12 requested for candidate generation (got ${capturedLimit})`);
    }

    // -------------------------------------------------------------
    // SCENARIO 18: Recommendations use actual database records only
    // -------------------------------------------------------------
    console.log("\nScenario 18: Recommendations use actual database records only");
    {
      Borrow.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Wishlist.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });
      Review.find = () => ({ populate: () => ({ lean: () => Promise.resolve([]) }) });

      Book.find = () => ({
        populate: () => ({
          sort: () => ({
            limit: () => Promise.resolve([bookA]),
          }),
        }),
      });

      setAIGenerator(async () => ({
        data: {
          explanations: [
            { bookId: bookA._id.toString(), explanation: "A masterwork for software engineers." },
          ],
        },
      }));

      const req = {
        user: { _id: studentId1, role: "student" },
        query: { limit: 5 },
      };
      const res = createMockResponse();

      await getRecommendations(req, res, (err) => {
        if (err) res.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      assert(res.statusCode === 200, "Endpoint returns 200 OK");
      assert(res.body?.success === true, "Response reports success: true");
      const rec = res.body?.data?.recommendations?.[0];
      assert(rec?.book?._id.toString() === bookA._id.toString(), "Recommended book matches authentic DB ID");
      assert(rec?.book?.isbn === bookA.isbn, "Recommended book matches authentic DB ISBN");
      assert(rec?.book?.title === "Clean Code", "Recommended book matches authentic DB title");
    }

  } finally {
    Borrow.find = originalBorrowFind;
    Wishlist.find = originalWishlistFind;
    Review.find = originalReviewFind;
    Book.find = originalBookFind;
    resetAIGenerator();
    if (originalApiKey) {
      process.env.GEMINI_API_KEY = originalApiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  }

  console.log("\n========================================================");
  if (testFailures === 0) {
    console.log("🎉 ALL 18 PHASE 4C AI RECOMMENDATIONS TESTS PASSED!\n");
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
