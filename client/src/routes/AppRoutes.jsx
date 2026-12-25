import { Routes, Route } from "react-router-dom";

import Home from "../pages/Home/Home.jsx";
import Login from "../pages/Login/Login.jsx";
import Register from "../pages/Register/Register.jsx";
import Unauthorized from "../pages/Unauthorized.jsx";
import RoleRoute from "./RoleRoute";
import StudentDashboard from "../pages/student/StudentDashboard.jsx";
import Books from "../pages/Books/Books.jsx";
import BookDetails from "../pages/BookDetails/BookDetails.jsx";
import MyBorrowedBooks from "../pages/BorrowedBooks/MyBorrowedBooks.jsx";
import Wishlist from "../pages/Wishlist/Wishlist.jsx";
import SeatBooking from "../pages/SeatBooking/SeatBooking.jsx";
import AIAssistant from "../pages/AIAssistant/AIAssistant.jsx";
import Recommendations from "../pages/Recommendations/Recommendations.jsx";
import LibrarianDashboard from "../pages/librarian/LibrarianDashboard.jsx";
import LibrarianSeatingLayout from "../pages/librarian/LibrarianSeatingLayout.jsx";
import BorrowRequests from "../pages/librarian/BorrowRequests.jsx";
import SeatBookingsManagement from "../pages/librarian/SeatBookingsManagement.jsx";
import StudentDirectory from "../pages/librarian/StudentDirectory.jsx";
import BookCatalogManagement from "../pages/librarian/BookCatalogManagement.jsx";
import AdminDashboard from "../pages/Admin/AdminDashboard.jsx";
import Profile from "../pages/Profile/Profile.jsx";

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route path="/" element={<Home />} />

      {/* Protected */}

      <Route
        path="/books"
        element={
          <RoleRoute allowedRoles={["student", "librarian", "admin"]}>
            <Books />
          </RoleRoute>
        }
      />

      <Route
        path="/books/:id"
        element={
          <RoleRoute allowedRoles={["student", "librarian", "admin"]}>
            <BookDetails />
          </RoleRoute>
        }
      />

      <Route
        path="/my-books"
        element={
          <RoleRoute allowedRoles={["student"]}>
            <MyBorrowedBooks />
          </RoleRoute>
        }
      />

      <Route
        path="/wishlist"
        element={
          <RoleRoute allowedRoles={["student"]}>
            <Wishlist />
          </RoleRoute>
        }
      />

      <Route
        path="/seat-booking"
        element={
          <RoleRoute allowedRoles={["student"]}>
            <SeatBooking />
          </RoleRoute>
        }
      />

      <Route
        path="/ai-assistant"
        element={
          <RoleRoute allowedRoles={["student"]}>
            <AIAssistant />
          </RoleRoute>
        }
      />

      <Route
        path="/assistant"
        element={
          <RoleRoute allowedRoles={["student"]}>
            <AIAssistant />
          </RoleRoute>
        }
      />

      <Route
        path="/recommendations"
        element={
          <RoleRoute allowedRoles={["student"]}>
            <Recommendations />
          </RoleRoute>
        }
      />

        <Route
      path="/student/dashboard"
      element={
        <RoleRoute allowedRoles={["student"]}>
          <StudentDashboard />
        </RoleRoute>
      }
    />

    <Route
      path="/librarian/dashboard"
      element={
        <RoleRoute allowedRoles={["librarian", "admin"]}>
          <LibrarianDashboard />
        </RoleRoute>
      }
    />

    <Route
      path="/librarian/seating"
      element={
        <RoleRoute allowedRoles={["librarian", "admin"]}>
          <LibrarianSeatingLayout />
        </RoleRoute>
      }
    />

    <Route
      path="/librarian/seat-bookings"
      element={
        <RoleRoute allowedRoles={["librarian", "admin"]}>
          <SeatBookingsManagement />
        </RoleRoute>
      }
    />

    <Route
      path="/librarian/students"
      element={
        <RoleRoute allowedRoles={["librarian", "admin"]}>
          <StudentDirectory />
        </RoleRoute>
      }
    />

    <Route
      path="/librarian/books"
      element={
        <RoleRoute allowedRoles={["librarian", "admin"]}>
          <BookCatalogManagement />
        </RoleRoute>
      }
    />

    <Route
      path="/borrow-requests"
      element={
        <RoleRoute allowedRoles={["librarian", "admin"]}>
          <BorrowRequests />
        </RoleRoute>
      }
    />

    <Route
      path="/admin/dashboard"
      element={
        <RoleRoute allowedRoles={["admin"]}>
          <AdminDashboard />
        </RoleRoute>
      }
    />

    <Route
      path="/profile"
      element={
        <RoleRoute allowedRoles={["student", "librarian", "admin"]}>
          <Profile />
        </RoleRoute>
      }
    />

      <Route
        path="/unauthorized"
        element={<Unauthorized />}
      />
    </Routes>
  );
}

export default AppRoutes;
