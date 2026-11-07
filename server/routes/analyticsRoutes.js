import express from "express";
import {
  getLibrarianDashboard,
  getLibrarianInventory,
  getLibrarianActivity,
  getLibrarianPopularBooks,
} from "../controllers/analyticsController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

/**
 * All analytics routes require authentication and are restricted to librarians and admins.
 */
router.use(protect, authorize("librarian", "admin"));

// Consolidated Librarian Dashboard Analytics
router.get("/librarian/dashboard", getLibrarianDashboard);

// Granular inventory analytics (with aliases)
router.get("/librarian/inventory", getLibrarianInventory);
router.get("/inventory", getLibrarianInventory);

// Granular activity trends (with aliases)
router.get("/librarian/activity", getLibrarianActivity);
router.get("/activity", getLibrarianActivity);

// Most popular books and categories (with aliases)
router.get("/librarian/popular-books", getLibrarianPopularBooks);
router.get("/popular-books", getLibrarianPopularBooks);

export default router;

