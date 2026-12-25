import express from "express";
import {
  getLibraryStudents,
  getLibraryStudentDetails,
} from "../controllers/librarianStudentController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

// All librarian student directory routes require authentication and librarian/admin role
router.use(protect, authorize("librarian", "admin"));

router.get("/students", getLibraryStudents);
router.get("/students/:studentId", getLibraryStudentDetails);

export default router;
