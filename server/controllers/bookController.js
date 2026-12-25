import mongoose from "mongoose";
import Book from "../models/Book.js";
import Library from "../models/Library.js";
import Borrow from "../models/Borrow.js";
import Review from "../models/Review.js";
import Wishlist from "../models/Wishlist.js";

const ALLOWED_SORTS = new Set([
  "createdAt",
  "-createdAt",
  "title",
  "-title",
  "author",
  "-author",
  "availableCopies",
  "-availableCopies",
  "totalCopies",
  "-totalCopies",
  "publishedYear",
  "-publishedYear",
  "rating",
  "-rating",
]);

const ALLOWED_STATUSES = new Set(["available", "unavailable"]);

const MAX_LIMIT = 100;

const escapeRegex = (str = "") =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseInteger = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || !Number.isInteger(num)) return NaN;
  return num;
};

const isValidHttpUrl = (value) => {
  if (value === "" || value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const isValidYear = (value) => {
  const num = parseInteger(value);
  if (num === null) return { valid: true, value: undefined };
  const maxYear = new Date().getFullYear() + 1;
  if (Number.isNaN(num) || num < 1000 || num > maxYear) {
    return {
      valid: false,
      message: `Published year must be a valid integer between 1000 and ${maxYear}.`,
    };
  }
  return { valid: true, value: num };
};

// Create Book
export const createBook = async (req, res) => {
  try {
    const {
      title,
      author,
      isbn,
      description,
      category,
      publisher,
      language,
      publishedYear,
      coverImage,
      totalCopies,
      availableCopies,
      status,
      library: requestedLibrary,
      libraryId: requestedLibraryId,
    } = req.body;

    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanAuthor = typeof author === "string" ? author.trim() : "";
    const cleanIsbn = typeof isbn === "string" ? isbn.trim() : "";
    const cleanCategory = typeof category === "string" ? category.trim() : "";

    // Basic Validation
    if (
      !cleanTitle ||
      !cleanAuthor ||
      !cleanIsbn ||
      !cleanCategory ||
      totalCopies === undefined ||
      totalCopies === null ||
      totalCopies === ""
    ) {
      return res.status(400).json({
        success: false,
        message: "Please fill all required fields.",
      });
    }

    const parsedTotalCopies = parseInteger(totalCopies);
    if (
      parsedTotalCopies === null ||
      Number.isNaN(parsedTotalCopies) ||
      parsedTotalCopies < 1
    ) {
      return res.status(400).json({
        success: false,
        message: "Total copies must be an integer greater than or equal to 1.",
      });
    }

    let finalAvailableCopies = parsedTotalCopies;
    if (
      availableCopies !== undefined &&
      availableCopies !== null &&
      availableCopies !== ""
    ) {
      const parsedAvailableCopies = parseInteger(availableCopies);
      if (
        Number.isNaN(parsedAvailableCopies) ||
        parsedAvailableCopies < 0 ||
        parsedAvailableCopies > parsedTotalCopies
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Available copies must be an integer between 0 and total copies.",
        });
      }
      finalAvailableCopies = parsedAvailableCopies;
    }

    const yearCheck = isValidYear(publishedYear);
    if (!yearCheck.valid) {
      return res.status(400).json({
        success: false,
        message: yearCheck.message,
      });
    }

    const cleanCoverImage =
      typeof coverImage === "string" ? coverImage.trim() : "";
    if (!isValidHttpUrl(cleanCoverImage)) {
      return res.status(400).json({
        success: false,
        message: "Cover image must be a valid http or https URL.",
      });
    }

    if (status !== undefined && !ALLOWED_STATUSES.has(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be either 'available' or 'unavailable'.",
      });
    }

    // Derive status safely from inventory
    const derivedStatus =
      finalAvailableCopies === 0
        ? "unavailable"
        : status === "unavailable"
          ? "unavailable"
          : "available";

    // Determine target library based on role
    let targetLibraryId;

    if (req.user.role === "admin") {
      targetLibraryId = requestedLibrary || requestedLibraryId || req.user.library;

      if (!targetLibraryId) {
        return res.status(400).json({
          success: false,
          message: "Target library is required when adding a book as admin.",
        });
      }

      if (!mongoose.Types.ObjectId.isValid(targetLibraryId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid target library ID.",
        });
      }

      const targetLibrary = await Library.findById(targetLibraryId);
      if (!targetLibrary) {
        return res.status(404).json({
          success: false,
          message: "Specified library not found.",
        });
      }
    } else if (req.user.role === "librarian") {
      if (!req.user.library) {
        return res.status(403).json({
          success: false,
          message: "No library assigned to this librarian.",
        });
      }

      const requestedLib = requestedLibrary || requestedLibraryId;
      if (
        requestedLib &&
        requestedLib.toString() !== req.user.library.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: "You can only add books to your assigned library.",
        });
      }

      targetLibraryId = req.user.library;
    } else {
      return res.status(403).json({
        success: false,
        message: "You don't have permission to create books.",
      });
    }

    // Check duplicate ISBN within the target library
    const existingBook = await Book.findOne({
      isbn: cleanIsbn,
      library: targetLibraryId,
    });

    if (existingBook) {
      return res.status(400).json({
        success: false,
        message: "Book with this ISBN already exists in this library.",
      });
    }

    const bookPayload = {
      title: cleanTitle,
      author: cleanAuthor,
      isbn: cleanIsbn,
      description: typeof description === "string" ? description.trim() : "",
      category: cleanCategory,
      publisher: typeof publisher === "string" ? publisher.trim() : "",
      language:
        typeof language === "string" && language.trim()
          ? language.trim()
          : "English",
      coverImage: cleanCoverImage,
      totalCopies: parsedTotalCopies,
      availableCopies: finalAvailableCopies,
      status: derivedStatus,
      addedBy: req.user._id,
      library: targetLibraryId,
    };

    if (yearCheck.value !== undefined) {
      bookPayload.publishedYear = yearCheck.value;
    }

    const book = await Book.create(bookPayload);

    // Populate library details for response
    const populatedBook = await Book.findById(book._id)
      .populate("library", "name city address")
      .populate("addedBy", "name email");

    res.status(201).json({
      success: true,
      message: "Book added successfully.",
      book: populatedBook,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Book with this ISBN already exists in this library.",
      });
    }

    console.error(error);

    res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};

// Get All Books
export const getAllBooks = async (req, res) => {
  try {
    const {
      search,
      category,
      status,
      library,
      sort = "createdAt",
      page = 1,
      limit = 10,
    } = req.query;

    const query = {};

    // Search by title, author, or ISBN (regex-escaped)
    if (typeof search === "string" && search.trim()) {
      const safeSearch = escapeRegex(search.trim());
      query.$or = [
        { title: { $regex: safeSearch, $options: "i" } },
        { author: { $regex: safeSearch, $options: "i" } },
        { isbn: { $regex: safeSearch, $options: "i" } },
      ];
    }

    // Filter by category
    if (typeof category === "string" && category.trim()) {
      query.category = category.trim();
    }

    // Filter by status (allowlisted)
    if (typeof status === "string" && status.trim()) {
      if (ALLOWED_STATUSES.has(status.trim())) {
        query.status = status.trim();
      } else {
        return res.status(400).json({
          success: false,
          message: "Invalid status filter. Use 'available' or 'unavailable'.",
        });
      }
    }

    // Filter by library (multi-tenancy filter)
    if (library) {
      if (!mongoose.Types.ObjectId.isValid(library)) {
        return res.status(400).json({
          success: false,
          message: "Invalid library ID.",
        });
      }
      query.library = library;
    }

    const safeSort =
      typeof sort === "string" && ALLOWED_SORTS.has(sort) ? sort : "createdAt";
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(MAX_LIMIT, Math.max(1, parseInt(limit, 10) || 10));

    const books = await Book.find(query)
      .populate("addedBy", "name email")
      .populate("library", "name city address")
      .sort(safeSort)
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit);

    const totalBooks = await Book.countDocuments(query);

    res.status(200).json({
      success: true,
      totalBooks,
      currentPage: safePage,
      totalPages: Math.ceil(totalBooks / safeLimit),
      books,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};

// Get Single Book
export const getBookById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid book ID.",
      });
    }

    const book = await Book.findById(req.params.id)
      .populate("addedBy", "name email")
      .populate(
        "library",
        "name description address city state email phone openingHours"
      );

    if (!book) {
      return res.status(404).json({
        success: false,
        message: "Book not found.",
      });
    }

    res.status(200).json({
      success: true,
      book,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};

// Update Book
export const updateBook = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid book ID.",
      });
    }

    const book = await Book.findById(req.params.id);

    if (!book) {
      return res.status(404).json({
        success: false,
        message: "Book not found.",
      });
    }

    let targetLibraryId = book.library;

    // Multi-tenancy authorization check
    if (req.user.role === "librarian") {
      if (!req.user.library) {
        return res.status(403).json({
          success: false,
          message: "No library assigned to this librarian.",
        });
      }

      if (book.library.toString() !== req.user.library.toString()) {
        return res.status(403).json({
          success: false,
          message:
            "You don't have permission to update books from another library.",
        });
      }
    } else if (req.user.role === "admin") {
      const requestedLib = req.body.library || req.body.libraryId;
      if (requestedLib) {
        if (!mongoose.Types.ObjectId.isValid(requestedLib)) {
          return res.status(400).json({
            success: false,
            message: "Invalid target library ID.",
          });
        }
        const targetLibrary = await Library.findById(requestedLib);
        if (!targetLibrary) {
          return res.status(404).json({
            success: false,
            message: "Target library not found.",
          });
        }
        targetLibraryId = requestedLib;
      }
    } else {
      return res.status(403).json({
        success: false,
        message: "You don't have permission to update books.",
      });
    }

    // Build explicit field allowlist (prevents mass assignment of rating, totalReviews, addedBy, etc.)
    const updates = {};

    if (req.user.role === "admin" && targetLibraryId.toString() !== book.library.toString()) {
      updates.library = targetLibraryId;
    }

    if (req.body.title !== undefined) {
      const cleanTitle = typeof req.body.title === "string" ? req.body.title.trim() : "";
      if (!cleanTitle) {
        return res.status(400).json({
          success: false,
          message: "Title cannot be empty.",
        });
      }
      updates.title = cleanTitle;
    }

    if (req.body.author !== undefined) {
      const cleanAuthor = typeof req.body.author === "string" ? req.body.author.trim() : "";
      if (!cleanAuthor) {
        return res.status(400).json({
          success: false,
          message: "Author cannot be empty.",
        });
      }
      updates.author = cleanAuthor;
    }

    if (req.body.isbn !== undefined) {
      const cleanIsbn = typeof req.body.isbn === "string" ? req.body.isbn.trim() : "";
      if (!cleanIsbn) {
        return res.status(400).json({
          success: false,
          message: "ISBN cannot be empty.",
        });
      }
      updates.isbn = cleanIsbn;
    }

    if (req.body.category !== undefined) {
      const cleanCategory =
        typeof req.body.category === "string" ? req.body.category.trim() : "";
      if (!cleanCategory) {
        return res.status(400).json({
          success: false,
          message: "Category cannot be empty.",
        });
      }
      updates.category = cleanCategory;
    }

    if (req.body.description !== undefined) {
      updates.description =
        typeof req.body.description === "string" ? req.body.description.trim() : "";
    }

    if (req.body.publisher !== undefined) {
      updates.publisher =
        typeof req.body.publisher === "string" ? req.body.publisher.trim() : "";
    }

    if (req.body.language !== undefined) {
      updates.language =
        typeof req.body.language === "string" && req.body.language.trim()
          ? req.body.language.trim()
          : "English";
    }

    if (req.body.publishedYear !== undefined) {
      const yearCheck = isValidYear(req.body.publishedYear);
      if (!yearCheck.valid) {
        return res.status(400).json({
          success: false,
          message: yearCheck.message,
        });
      }
      updates.publishedYear = yearCheck.value ?? null;
    }

    if (req.body.coverImage !== undefined) {
      const cleanCoverImage =
        typeof req.body.coverImage === "string" ? req.body.coverImage.trim() : "";
      if (!isValidHttpUrl(cleanCoverImage)) {
        return res.status(400).json({
          success: false,
          message: "Cover image must be a valid http or https URL.",
        });
      }
      updates.coverImage = cleanCoverImage;
    }

    // Inventory validation & delta safety
    const hasTotal = req.body.totalCopies !== undefined;
    const hasAvailable = req.body.availableCopies !== undefined;
    const hasStatus = req.body.status !== undefined;

    if (hasStatus && !ALLOWED_STATUSES.has(req.body.status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be either 'available' or 'unavailable'.",
      });
    }

    if (hasTotal || hasAvailable) {
      const currentTotal = Number(book.totalCopies ?? 0);
      const currentAvailable = Number(book.availableCopies ?? currentTotal);
      const currentlyBorrowed = Math.max(0, currentTotal - currentAvailable);

      let nextTotal = currentTotal;
      if (hasTotal) {
        const parsedTotal = parseInteger(req.body.totalCopies);
        if (parsedTotal === null || Number.isNaN(parsedTotal) || parsedTotal < 1) {
          return res.status(400).json({
            success: false,
            message: "Total copies must be an integer greater than or equal to 1.",
          });
        }
        nextTotal = parsedTotal;
      }

      let nextAvailable = currentAvailable;
      if (hasAvailable) {
        const parsedAvailable = parseInteger(req.body.availableCopies);
        if (
          parsedAvailable === null ||
          Number.isNaN(parsedAvailable) ||
          parsedAvailable < 0
        ) {
          return res.status(400).json({
            success: false,
            message: "Available copies must be a non-negative integer.",
          });
        }
        nextAvailable = parsedAvailable;
      } else if (hasTotal) {
        // Safely adjust available copies by the total-copy delta
        nextAvailable = currentAvailable + (nextTotal - currentTotal);
        if (nextAvailable < 0) {
          return res.status(400).json({
            success: false,
            message: `Cannot reduce total copies below the number of copies currently borrowed (${currentlyBorrowed}).`,
          });
        }
      }

      if (nextAvailable > nextTotal) {
        return res.status(400).json({
          success: false,
          message: "Available copies cannot exceed total copies.",
        });
      }

      if (hasTotal) updates.totalCopies = nextTotal;
      updates.availableCopies = nextAvailable;

      if (nextAvailable === 0) {
        updates.status = "unavailable";
      } else if (hasStatus) {
        updates.status = req.body.status;
      } else if (book.status === "unavailable" && nextAvailable > 0) {
        updates.status = "available";
      }
    } else if (hasStatus) {
      if (req.body.status === "available" && Number(book.availableCopies) === 0) {
        return res.status(400).json({
          success: false,
          message: "Cannot mark a book as available when available copies is 0.",
        });
      }
      updates.status = req.body.status;
    }

    // Check ISBN uniqueness within target library if ISBN or library is being changed
    const nextIsbn = updates.isbn ?? book.isbn;
    const libraryChanged = targetLibraryId.toString() !== book.library.toString();
    const isbnChanged = updates.isbn !== undefined && updates.isbn !== book.isbn;

    if (isbnChanged || libraryChanged) {
      const duplicateBook = await Book.findOne({
        isbn: nextIsbn,
        library: targetLibraryId,
        _id: { $ne: book._id },
      });

      if (duplicateBook) {
        return res.status(400).json({
          success: false,
          message:
            "Another book with this ISBN already exists in this library.",
        });
      }
    }

    const updatedBook = await Book.findByIdAndUpdate(
      req.params.id,
      updates,
      {
        new: true,
        runValidators: true,
      }
    )
      .populate("library", "name city address")
      .populate("addedBy", "name email");

    res.status(200).json({
      success: true,
      message: "Book updated successfully.",
      book: updatedBook,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Another book with this ISBN already exists in this library.",
      });
    }

    console.error(error);

    res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};

// Delete Book
export const deleteBook = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid book ID.",
      });
    }

    const book = await Book.findById(req.params.id);

    if (!book) {
      return res.status(404).json({
        success: false,
        message: "Book not found.",
      });
    }

    // Multi-tenancy authorization check (must run before reference checks)
    if (req.user.role === "librarian") {
      if (!req.user.library) {
        return res.status(403).json({
          success: false,
          message: "No library assigned to this librarian.",
        });
      }

      if (book.library.toString() !== req.user.library.toString()) {
        return res.status(403).json({
          success: false,
          message:
            "You don't have permission to delete books from another library.",
        });
      }
    } else if (req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You don't have permission to delete books.",
      });
    }

    // Ensure no active, overdue, or pending borrows exist before deletion
    const activeBorrow = await Borrow.findOne({
      book: book._id,
      status: { $in: ["borrowed", "overdue", "pending"] },
    });

    if (activeBorrow) {
      return res.status(400).json({
        success: false,
        message:
          "Cannot delete book while copies are borrowed, overdue, or have pending requests. Mark the book as unavailable instead.",
      });
    }

    // Protect historical borrowing records from dangling references
    const historicalBorrow = await Borrow.findOne({
      book: book._id,
    });

    if (historicalBorrow) {
      return res.status(400).json({
        success: false,
        message:
          "Cannot delete book because historical borrowing records reference it. Mark the book as unavailable instead to preserve history.",
      });
    }

    // Protect student reviews from dangling book references
    const existingReview = await Review.findOne({
      book: book._id,
    });

    if (existingReview) {
      return res.status(400).json({
        success: false,
        message:
          "Cannot delete book because student reviews reference it. Mark the book as unavailable instead to preserve history.",
      });
    }

    // Remove wishlist pointers cleanly since the book has no borrow/review history
    await Wishlist.deleteMany({ book: book._id });

    await book.deleteOne();

    res.status(200).json({
      success: true,
      message: "Book deleted successfully.",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};

