import axios from "axios";
import { API_BASE_URL } from "../constants/api";

const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// =========================================================================
// Librarian & Admin Seat Management APIs
// =========================================================================

/**
 * Retrieve seating arrangement for a specific library.
 * GET /api/seats/library/:libraryId
 */
export async function getLibrarySeats(libraryId, params = {}) {
  const response = await api.get(`/seats/library/${libraryId}`, { params });
  return response.data;
}

/**
 * Create a single seat or batch of seats.
 * POST /api/seats
 */
export async function createSeat(seatData) {
  const response = await api.post("/seats", seatData);
  return response.data;
}

/**
 * Update an existing seat.
 * PUT /api/seats/:id
 */
export async function updateSeat(seatId, updateData) {
  const response = await api.put(`/seats/${seatId}`, updateData);
  return response.data;
}

/**
 * Delete a seat.
 * If the seat has historical bookings, the backend will safely deactivate it instead of deleting.
 * DELETE /api/seats/:id
 */
export async function deleteSeat(seatId) {
  const response = await api.delete(`/seats/${seatId}`);
  return response.data;
}

/**
 * Configure a bulk seating grid layout for a library.
 * POST /api/seats/layout
 */
export async function configureBulkLayout(layoutData) {
  const response = await api.post("/seats/layout", layoutData);
  return response.data;
}

// =========================================================================
// Student Seat Reservation & Booking APIs
// =========================================================================

/**
 * Check real-time seat availability for a specific library, date, and time window.
 * GET /api/seat-bookings/availability?libraryId=...&date=...&startTime=...&endTime=...
 *
 * @param {Object} params - { libraryId, date, startTime, endTime }
 */
export async function getSeatAvailability(params) {
  const response = await api.get("/seat-bookings/availability", { params });
  return response.data;
}

/**
 * Student reserves a seat.
 * POST /api/seat-bookings
 *
 * @param {Object} bookingData - { libraryId, seatId, date, startTime, endTime }
 */
export async function bookSeat(bookingData) {
  const response = await api.post("/seat-bookings", bookingData);
  return response.data;
}

/**
 * Student retrieves their personal seat bookings.
 * GET /api/seat-bookings/my-bookings
 *
 * @param {Object} [params] - Optional query filters like status
 */
export async function getMySeatBookings(params = {}) {
  const response = await api.get("/seat-bookings/my-bookings", { params });
  return response.data;
}

/**
 * Student cancels their own seat booking (assigned librarian or admin can also cancel).
 * PATCH /api/seat-bookings/:id/cancel
 *
 * @param {string} bookingId
 */
export async function cancelSeatBooking(bookingId) {
  const response = await api.patch(`/seat-bookings/${bookingId}/cancel`);
  return response.data;
}

// =========================================================================
// Librarian & Admin Seat Booking Management APIs
// =========================================================================

/**
 * Librarian retrieves bookings for their assigned library.
 * GET /api/seat-bookings/library
 *
 * @param {Object} [params] - Optional query filters: { status, seatId }
 */
export async function getLibrarySeatBookings(params = {}) {
  const response = await api.get("/seat-bookings/library", { params });
  return response.data;
}

/**
 * Admin retrieves bookings across libraries with filters and pagination.
 * GET /api/seat-bookings
 *
 * @param {Object} [params] - Optional { library, status, date, page, limit }
 */
export async function getAllSeatBookings(params = {}) {
  const response = await api.get("/seat-bookings", { params });
  return response.data;
}

/**
 * Assigned librarian or admin marks a seat booking as completed.
 * (Note: backend /check-in is an alias to /complete.)
 * PATCH /api/seat-bookings/:id/complete
 *
 * @param {string} bookingId
 */
export async function completeSeatBooking(bookingId) {
  const response = await api.patch(`/seat-bookings/${bookingId}/complete`);
  return response.data;
}

export default {
  getLibrarySeats,
  createSeat,
  updateSeat,
  deleteSeat,
  configureBulkLayout,
  getSeatAvailability,
  bookSeat,
  getMySeatBookings,
  cancelSeatBooking,
  getLibrarySeatBookings,
  getAllSeatBookings,
  completeSeatBooking,
};
