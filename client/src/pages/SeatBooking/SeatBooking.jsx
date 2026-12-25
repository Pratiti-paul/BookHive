import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Armchair,
  Sun,
  Sparkles,
  Accessibility,
  CalendarDays,
  Clock,
  Building2,
  AlertCircle,
  RefreshCw,
  X,
  MapPin,
  CalendarCheck,
  Check,
  Lock,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import {
  getSeatAvailability,
  bookSeat,
  getMySeatBookings,
  cancelSeatBooking,
} from "../../services/seatService";
import { getLibraries } from "../../services/booksService";

const SEAT_TYPES = [
  { value: "regular", label: "Regular", icon: Armchair, color: "text-amber-800 bg-amber-50 border-[#F3E8C8]" },
  { value: "window", label: "Window", icon: Sun, color: "text-sky-800 bg-sky-50 border-sky-200" },
  { value: "premium", label: "Premium", icon: Sparkles, color: "text-purple-800 bg-purple-50 border-purple-200" },
  { value: "accessible", label: "Accessible", icon: Accessibility, color: "text-emerald-800 bg-emerald-50 border-emerald-200" },
];

const QUICK_INTERVALS = [
  { label: "09:00 – 11:00", start: "09:00", end: "11:00" },
  { label: "11:00 – 13:00", start: "11:00", end: "13:00" },
  { label: "13:00 – 15:00", start: "13:00", end: "15:00" },
  { label: "15:00 – 17:00", start: "15:00", end: "17:00" },
  { label: "17:00 – 19:00", start: "17:00", end: "19:00" },
];

function getSeatTypeMeta(type) {
  const normalized = (type || "").toLowerCase().trim();
  return SEAT_TYPES.find((t) => t.value === normalized) || SEAT_TYPES[0];
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getLocalTimeString(date = new Date()) {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function formatDateDisplay(dateInput) {
  if (!dateInput) return "";
  try {
    const d = new Date(dateInput);
    return d.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(dateInput);
  }
}

export default function SeatBooking() {
  const [searchParams] = useSearchParams();

  // Tab State: "reserve" | "my-reservations"
  const [activeTab, setActiveTab] = useState("reserve");

  // Library & Scheduling State
  const [libraries, setLibraries] = useState([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState("");
  const [bookingDate, setBookingDate] = useState(() => {
    // Default to today in local calendar YYYY-MM-DD (avoids UTC shift in IST)
    return getLocalDateString();
  });
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("12:00");

  // Grid Availability State
  const [availabilityData, setAvailabilityData] = useState(null);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [isAvailabilityLoading, setIsAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState(null);

  // Reservation Confirmation Modal & Submitting State
  const [isConfirming, setIsConfirming] = useState(false);
  const confirmDialogRef = useRef(null);

  // My Reservations State
  const [myBookings, setMyBookings] = useState([]);
  const [isBookingsLoading, setIsBookingsLoading] = useState(false);
  const [bookingsFilter, setBookingsFilter] = useState("all");

  // Cancellation Dialog State
  const [bookingToCancel, setBookingToCancel] = useState(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const cancelDialogRef = useRef(null);

  const todayStr = useMemo(() => getLocalDateString(), []);

  const isPastSlotToday = useMemo(() => {
    if (bookingDate !== todayStr) return false;
    return startTime <= getLocalTimeString();
  }, [bookingDate, todayStr, startTime]);

  // 1. Fetch available libraries on mount
  useEffect(() => {
    async function loadLibraries() {
      try {
        const res = await getLibraries();
        const list = res.libraries || [];
        setLibraries(list);

        const urlLib = searchParams.get("libraryId");
        if (urlLib && list.some((l) => l._id === urlLib)) {
          setSelectedLibraryId(urlLib);
        } else if (list.length > 0) {
          setSelectedLibraryId(list[0]._id);
        }
      } catch (err) {
        console.error("Failed to load libraries:", err);
        toast.error("Failed to load libraries list.");
      }
    }

    loadLibraries();
  }, [searchParams]);

  // 2. Fetch real-time seat availability
  const fetchAvailability = useCallback(async () => {
    if (!selectedLibraryId || !bookingDate || !startTime || !endTime) return;

    if (startTime >= endTime) {
      setAvailabilityError("Start time must be strictly earlier than end time.");
      setAvailabilityData(null);
      return;
    }

    if (bookingDate < getLocalDateString()) {
      setAvailabilityError("Cannot book a seat for a past date.");
      setAvailabilityData(null);
      return;
    }

    if (bookingDate === getLocalDateString() && startTime <= getLocalTimeString()) {
      setAvailabilityError("Selected start time has already passed today. Please choose a later time slot.");
      setAvailabilityData(null);
      return;
    }

    setIsAvailabilityLoading(true);
    setAvailabilityError(null);

    try {
      const data = await getSeatAvailability({
        libraryId: selectedLibraryId,
        date: bookingDate,
        startTime,
        endTime,
      });

      setAvailabilityData(data);

      // If a previously selected seat is no longer available in new interval, clear selection
      setSelectedSeat((current) => {
        if (!current) return null;
        const matching = data.seats?.find((s) => s._id === current._id);
        return matching && matching.isAvailable ? current : null;
      });
    } catch (err) {
      console.error("fetchAvailability error:", err);
      const msg = err.response?.data?.message || "Failed to load seat availability.";
      setAvailabilityError(msg);
      setAvailabilityData(null);
    } finally {
      setIsAvailabilityLoading(false);
    }
  }, [selectedLibraryId, bookingDate, startTime, endTime]);

  useEffect(() => {
    fetchAvailability();
  }, [fetchAvailability]);

  // 3. Fetch My Reservations
  const loadMyBookings = useCallback(async () => {
    setIsBookingsLoading(true);
    try {
      const res = await getMySeatBookings();
      setMyBookings(res.bookings || []);
    } catch (err) {
      console.error("loadMyBookings error:", err);
    } finally {
      setIsBookingsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMyBookings();
  }, [loadMyBookings]);

  // Derived current library
  const currentLibrary = useMemo(() => {
    return libraries.find((l) => l._id === selectedLibraryId) || null;
  }, [libraries, selectedLibraryId]);

  // Group availability seats by row
  const groupedSeats = useMemo(() => {
    if (!availabilityData?.seats) return {};
    const map = {};
    availabilityData.seats.forEach((seat) => {
      const r = seat.row || 1;
      if (!map[r]) map[r] = [];
      map[r].push(seat);
    });

    Object.keys(map).forEach((r) => {
      map[r].sort((a, b) => a.column - b.column);
    });

    return map;
  }, [availabilityData]);

  const rowNumbers = useMemo(() => {
    return Object.keys(groupedSeats)
      .map(Number)
      .sort((a, b) => a - b);
  }, [groupedSeats]);

  // Filtered reservations
  const activeBookingsCount = useMemo(() => {
    return myBookings.filter((b) => (b.status || "").toLowerCase() === "booked").length;
  }, [myBookings]);

  const filteredBookings = useMemo(() => {
    if (bookingsFilter === "active") {
      return myBookings.filter((b) => (b.status || "").toLowerCase() === "booked");
    }
    if (bookingsFilter === "completed") {
      return myBookings.filter((b) => (b.status || "").toLowerCase() === "completed");
    }
    if (bookingsFilter === "cancelled") {
      return myBookings.filter((b) => (b.status || "").toLowerCase() === "cancelled");
    }
    return myBookings;
  }, [myBookings, bookingsFilter]);

  // =========================================================================
  // Handlers
  // =========================================================================

  // Seat Selection
  const handleSelectSeat = (seat) => {
    if (!seat.isAvailable) return;
    if (selectedSeat?._id === seat._id) {
      setSelectedSeat(null);
    } else {
      setSelectedSeat(seat);
    }
  };

  // Open Confirmation Modal
  const handleOpenConfirmModal = () => {
    if (!selectedSeat) {
      toast.error("Please select an available seat from the grid first.");
      return;
    }
    if (isPastSlotToday) {
      toast.error("Cannot book a time slot that has already started.");
      return;
    }
    confirmDialogRef.current?.showModal();
  };

  const handleCloseConfirmModal = () => {
    confirmDialogRef.current?.close();
  };

  // Submit Reservation
  const handleConfirmReservation = async () => {
    if (!selectedSeat || !selectedLibraryId) return;

    setIsConfirming(true);
    try {
      const payload = {
        libraryId: selectedLibraryId,
        seatId: selectedSeat._id,
        date: bookingDate,
        startTime,
        endTime,
      };

      const res = await bookSeat(payload);
      toast.success(res.message || "Seat reserved successfully!");

      handleCloseConfirmModal();
      setSelectedSeat(null);

      // Refresh availability and my bookings
      await Promise.all([fetchAvailability(), loadMyBookings()]);
    } catch (err) {
      console.error("Booking error:", err);
      const status = err.response?.status;
      const msg = err.response?.data?.message || "Failed to reserve seat.";

      if (status === 409) {
        toast.error("This seat was just reserved by another student. Availability has been updated.");
        handleCloseConfirmModal();
        setSelectedSeat(null);
        await fetchAvailability();
      } else {
        toast.error(msg);
      }
    } finally {
      setIsConfirming(false);
    }
  };

  // Open Cancellation Modal
  const handleOpenCancelModal = (booking) => {
    setBookingToCancel(booking);
    cancelDialogRef.current?.showModal();
  };

  const handleCloseCancelModal = () => {
    cancelDialogRef.current?.close();
    setBookingToCancel(null);
  };

  // Submit Cancellation
  const handleConfirmCancel = async () => {
    if (!bookingToCancel) return;

    setIsCancelling(true);
    try {
      const res = await cancelSeatBooking(bookingToCancel._id);
      toast.success(res.message || "Reservation cancelled. Your seat has been released.");
      handleCloseCancelModal();

      await Promise.all([loadMyBookings(), fetchAvailability()]);
    } catch (err) {
      console.error("Cancel booking error:", err);
      toast.error(err.response?.data?.message || "Failed to cancel reservation.");
    } finally {
      setIsCancelling(false);
    }
  };

  // =========================================================================
  // Render
  // =========================================================================

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Page Header */}
        <section className="flex flex-col gap-4 border-b border-[#F3E8C8] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                <CalendarDays size={13} />
                Student Seat Reservations
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
              Study Seat Booking
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Select your favorite study spot in the library, check real-time availability, and reserve in seconds.
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="flex rounded-xl border border-[#F3E8C8] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab("reserve")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                activeTab === "reserve"
                  ? "bg-[#F4B400] text-[#1F2937] shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Armchair size={16} />
              Reserve a Seat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("my-reservations")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                activeTab === "my-reservations"
                  ? "bg-[#F4B400] text-[#1F2937] shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <CalendarCheck size={16} />
              My Reservations
              {activeBookingsCount > 0 && (
                <span className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-900 text-[11px] font-bold text-white">
                  {activeBookingsCount}
                </span>
              )}
            </button>
          </div>
        </section>

        {/* =================================================================== */}
        {/* TAB 1: Reserve a Seat                                               */}
        {/* =================================================================== */}
        {activeTab === "reserve" && (
          <div className="mt-6 space-y-6">
            {/* Scheduling Controls Bar */}
            <div className="rounded-2xl border border-[#F3E8C8] bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#1F2937]">Select Library & Reservation Interval</h2>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* 1. Library Selector */}
                <div>
                  <label htmlFor="student-library-select" className="block text-xs font-semibold text-gray-700">
                    Library
                  </label>
                  <select
                    id="student-library-select"
                    value={selectedLibraryId}
                    onChange={(e) => {
                      setSelectedLibraryId(e.target.value);
                      setSelectedSeat(null);
                    }}
                    className="mt-1.5 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] shadow-xs focus:border-[#F4B400] focus:outline-none"
                  >
                    {libraries.map((lib) => (
                      <option key={lib._id} value={lib._id}>
                        {lib.name} ({lib.city})
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Date Picker */}
                <div>
                  <label htmlFor="student-date-picker" className="block text-xs font-semibold text-gray-700">
                    Reservation Date
                  </label>
                  <input
                    id="student-date-picker"
                    type="date"
                    min={todayStr}
                    value={bookingDate}
                    onChange={(e) => {
                      setBookingDate(e.target.value);
                      setSelectedSeat(null);
                    }}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] shadow-xs focus:border-[#F4B400] focus:outline-none"
                  />
                </div>

                {/* 3. Start Time */}
                <div>
                  <label htmlFor="student-start-time" className="block text-xs font-semibold text-gray-700">
                    Start Time (24h)
                  </label>
                  <input
                    id="student-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      setSelectedSeat(null);
                    }}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] shadow-xs focus:border-[#F4B400] focus:outline-none"
                  />
                </div>

                {/* 4. End Time */}
                <div>
                  <label htmlFor="student-end-time" className="block text-xs font-semibold text-gray-700">
                    End Time (24h)
                  </label>
                  <input
                    id="student-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      setSelectedSeat(null);
                    }}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] shadow-xs focus:border-[#F4B400] focus:outline-none"
                  />
                </div>
              </div>

              {/* Quick Time Presets */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3 text-xs text-gray-500">
                <span className="font-semibold text-gray-600">Quick Slots:</span>
                {QUICK_INTERVALS.map((slot) => (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() => {
                      setStartTime(slot.start);
                      setEndTime(slot.end);
                      setSelectedSeat(null);
                    }}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      startTime === slot.start && endTime === slot.end
                        ? "bg-amber-100 text-amber-900 font-semibold"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Error or Invalid Interval Warning */}
            {availabilityError && (
              <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <AlertCircle size={18} className="shrink-0 text-red-600" />
                <span>{availabilityError}</span>
              </div>
            )}

            {/* Real-time Availability Metrics & Legend Bar */}
            {availabilityData && (
              <div className="flex flex-col gap-4 rounded-xl border border-[#F3E8C8] bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
                {/* Metrics */}
                <div className="flex items-center gap-4 text-sm">
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full bg-emerald-500" />
                    <span className="font-bold text-[#1F2937]">
                      {availabilityData.availableSeats}
                    </span>
                    <span className="text-gray-500">Available</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full bg-gray-400" />
                    <span className="font-bold text-gray-700">{availabilityData.bookedSeats}</span>
                    <span className="text-gray-500">Booked</span>
                  </div>
                  <div className="text-xs text-gray-400">
                    Total: {availabilityData.totalSeats} seats
                  </div>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 rounded border border-emerald-400 bg-white" /> Available
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 rounded border border-[#F4B400] bg-[#F4B400]" /> Selected
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 rounded border border-gray-300 bg-gray-200" /> Booked
                  </span>
                  <span className="flex items-center gap-1">
                    <Sun size={13} className="text-sky-600" /> Window
                  </span>
                  <span className="flex items-center gap-1">
                    <Sparkles size={13} className="text-purple-600" /> Premium
                  </span>
                  <span className="flex items-center gap-1">
                    <Accessibility size={13} className="text-emerald-600" /> Accessible
                  </span>
                </div>
              </div>
            )}

            {/* Loading Grid Skeleton */}
            {isAvailabilityLoading && (
              <div className="space-y-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="animate-pulse rounded-2xl border border-[#F3E8C8] bg-white p-5">
                    <div className="h-4 w-24 rounded bg-amber-100" />
                    <div className="mt-4 flex flex-wrap gap-3">
                      {Array.from({ length: 8 }).map((_, j) => (
                        <div key={j} className="h-20 w-24 rounded-xl bg-gray-100" />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty Layout State */}
            {!isAvailabilityLoading && availabilityData && availabilityData.seats.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[#F3E8C8] bg-white p-12 text-center shadow-sm">
                <Armchair size={48} className="mx-auto text-amber-500" />
                <h3 className="mt-3 text-lg font-bold text-[#1F2937]">No Seats Available in this Library</h3>
                <p className="mt-1 text-sm text-gray-500">
                  This library does not currently have any active study seats configured. Please try another library.
                </p>
              </div>
            )}

            {/* Seating Grid by Rows */}
            {!isAvailabilityLoading && availabilityData && availabilityData.seats.length > 0 && (
              <div className="space-y-5">
                {rowNumbers.map((rowNum) => {
                  const rowSeats = groupedSeats[rowNum] || [];
                  return (
                    <section
                      key={rowNum}
                      aria-labelledby={`student-row-${rowNum}`}
                      className="rounded-2xl border border-[#F3E8C8] bg-white p-5 shadow-sm"
                    >
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h3
                          id={`student-row-${rowNum}`}
                          className="flex items-center gap-2 text-sm font-bold text-[#1F2937]"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 text-xs text-amber-900">
                            {rowNum}
                          </span>
                          Row {rowNum}
                        </h3>
                        <span className="text-xs text-gray-400">
                          {rowSeats.length} {rowSeats.length === 1 ? "seat" : "seats"}
                        </span>
                      </div>

                      {/* Seat Tiles */}
                      <div className="mt-4 flex flex-wrap gap-3 overflow-x-auto pb-1">
                        {rowSeats.map((seat) => {
                          const meta = getSeatTypeMeta(seat.type);
                          const Icon = meta.icon;
                          const isSelected = selectedSeat?._id === seat._id;
                          const isBooked = !seat.isAvailable;

                          let stateClasses = "border-[#F3E8C8] bg-white text-[#1F2937] hover:border-[#F4B400] hover:-translate-y-1 hover:shadow-md cursor-pointer";
                          if (isSelected) {
                            stateClasses = "border-[#F4B400] bg-amber-50 text-[#1F2937] ring-2 ring-[#F4B400] shadow-md -translate-y-1";
                          } else if (isBooked) {
                            stateClasses = "border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed opacity-60";
                          }

                          return (
                            <button
                              key={seat._id}
                              type="button"
                              onClick={() => handleSelectSeat(seat)}
                              disabled={isBooked}
                              aria-label={`Seat ${seat.seatNumber}, Row ${seat.row}, Column ${seat.column}, ${meta.label} type, ${
                                isSelected ? "selected" : isBooked ? "booked and unavailable" : "available"
                              }`}
                              className={`group relative flex flex-col items-center justify-between rounded-xl border p-2.5 text-center transition-all duration-200 focus:outline-none ${stateClasses} h-20 w-24 shrink-0`}
                            >
                              <div className="flex w-full items-center justify-between">
                                <Icon size={14} className={isBooked ? "text-gray-400" : isSelected ? "text-amber-800" : meta.color.split(" ")[0]} />
                                {isSelected ? (
                                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#F4B400] text-[9px] font-bold text-[#1F2937]">
                                    <Check size={10} strokeWidth={3} />
                                  </span>
                                ) : isBooked ? (
                                  <Lock size={12} className="text-gray-400" />
                                ) : (
                                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                )}
                              </div>

                              <span className="text-xs font-bold tracking-tight text-[#1F2937]">
                                {seat.seatNumber}
                              </span>

                              <div className="flex w-full items-center justify-between text-[10px] text-gray-500">
                                <span>
                                  R{seat.row}C{seat.column}
                                </span>
                                <span className="capitalize">{meta.label}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}

            {/* Selected Seat Booking Summary & Action Bar */}
            {selectedSeat && (
              <div className="sticky bottom-6 z-30 rounded-2xl border-2 border-[#F4B400] bg-white p-5 shadow-xl sm:flex sm:items-center sm:justify-between">
                <div>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                    Selected Seat
                  </span>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <h3 className="text-xl font-bold text-[#1F2937]">
                      Seat {selectedSeat.seatNumber}
                    </h3>
                    <span className="text-sm font-medium text-gray-500">
                      ({getSeatTypeMeta(selectedSeat.type).label} • Row {selectedSeat.row}, Col {selectedSeat.column})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-600">
                    {currentLibrary?.name} • {formatDateDisplay(bookingDate)} • {startTime} – {endTime}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-3 sm:mt-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSeat(null)}
                    className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Deselect
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenConfirmModal}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#F4B400] px-5 py-2.5 text-sm font-semibold text-[#1F2937] shadow-sm transition hover:bg-[#F59E0B]"
                  >
                    <CalendarCheck size={16} />
                    Confirm Reservation
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: My Reservations                                              */}
        {/* =================================================================== */}
        {activeTab === "my-reservations" && (
          <div className="mt-6 space-y-6">
            {/* Filter buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex rounded-xl border border-[#F3E8C8] bg-white p-1 text-xs font-semibold shadow-xs">
                {["all", "active", "completed", "cancelled"].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setBookingsFilter(f)}
                    className={`rounded-lg px-3 py-1.5 capitalize transition ${
                      bookingsFilter === f
                        ? "bg-[#F4B400] text-[#1F2937]"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {f === "active" ? "Active / Upcoming" : f}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={loadMyBookings}
                disabled={isBookingsLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-[#F3E8C8] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-xs hover:bg-amber-50 disabled:opacity-50"
              >
                <RefreshCw size={13} className={isBookingsLoading ? "animate-spin" : ""} />
                Refresh
              </button>
            </div>

            {/* Loading */}
            {isBookingsLoading && (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="animate-pulse rounded-xl border border-[#F3E8C8] bg-white p-5">
                    <div className="h-4 w-1/3 rounded bg-amber-100" />
                    <div className="mt-2 h-3 w-1/2 rounded bg-gray-100" />
                  </div>
                ))}
              </div>
            )}

            {/* Empty list */}
            {!isBookingsLoading && filteredBookings.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[#F3E8C8] bg-white p-12 text-center shadow-sm">
                <CalendarDays size={40} className="mx-auto text-amber-500" />
                <h3 className="mt-3 text-lg font-bold text-[#1F2937]">No Reservations Found</h3>
                <p className="mt-1 text-sm text-gray-500">
                  {bookingsFilter === "active"
                    ? "You do not have any active upcoming seat reservations."
                    : "You haven't made any seat reservations matching this filter."}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("reserve")}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#F4B400] px-4 py-2.5 text-sm font-semibold text-[#1F2937] shadow-sm hover:bg-[#F59E0B]"
                >
                  <Armchair size={16} />
                  Book a Seat Now
                </button>
              </div>
            )}

            {/* Reservations Cards List */}
            {!isBookingsLoading && filteredBookings.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredBookings.map((booking) => {
                  const status = (booking.status || "Booked").toLowerCase();
                  const isActive = status === "booked";
                  const isCompleted = status === "completed";
                  const isCancelled = status === "cancelled";

                  let statusBadge = "bg-emerald-100 text-emerald-800";
                  let statusText = "Active / Booked";
                  if (isCompleted) {
                    statusBadge = "bg-blue-100 text-blue-800";
                    statusText = "Completed";
                  } else if (isCancelled) {
                    statusBadge = "bg-gray-100 text-gray-600";
                    statusText = "Cancelled";
                  }

                  // Handle legacy bookings without seat reference
                  const seatLabel = booking.seat?.seatNumber
                    ? `Seat ${booking.seat.seatNumber}`
                    : "General Study Slot";

                  const seatType = booking.seat?.type
                    ? getSeatTypeMeta(booking.seat.type).label
                    : null;

                  return (
                    <article
                      key={booking._id}
                      className="flex flex-col justify-between rounded-2xl border border-[#F3E8C8] bg-white p-5 shadow-sm transition hover:shadow-md"
                    >
                      <div>
                        {/* Header & Status */}
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                            <Building2 size={14} />
                            {booking.library?.name || "Library"}
                          </span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusBadge}`}>
                            {statusText}
                          </span>
                        </div>

                        {/* Seat Number */}
                        <div className="mt-3">
                          <h4 className="text-xl font-bold text-[#1F2937]">{seatLabel}</h4>
                          {seatType && (
                            <span className="mt-0.5 inline-block text-xs font-medium text-gray-500">
                              {seatType} Desk
                              {booking.seat?.row ? ` • Row ${booking.seat.row}, Col ${booking.seat.column}` : ""}
                            </span>
                          )}
                        </div>

                        {/* Date & Time details */}
                        <div className="mt-4 space-y-1.5 border-t border-gray-100 pt-3 text-xs text-gray-600">
                          <div className="flex items-center gap-2">
                            <CalendarDays size={14} className="text-amber-700" />
                            <span className="font-medium">{formatDateDisplay(booking.date)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Clock size={14} className="text-amber-700" />
                            <span>
                              {booking.startTime} – {booking.endTime}
                            </span>
                          </div>
                          {booking.library?.city && (
                            <div className="flex items-center gap-2 text-gray-400">
                              <MapPin size={14} />
                              <span>{booking.library.city}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="mt-5 border-t border-gray-100 pt-3">
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => handleOpenCancelModal(booking)}
                            className="w-full rounded-xl border border-red-200 bg-white py-2 text-xs font-semibold text-red-600 shadow-xs hover:bg-red-50"
                          >
                            Cancel Reservation
                          </button>
                        ) : (
                          <p className="text-center text-[11px] text-gray-400">
                            {isCompleted ? "Session completed" : "Reservation cancelled"}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* MODAL: Booking Confirmation Dialog                                  */}
        {/* =================================================================== */}
        <dialog
          ref={confirmDialogRef}
          aria-labelledby="confirm-booking-title"
          className="fixed inset-0 z-50 m-auto w-full max-w-md rounded-2xl border border-[#F3E8C8] bg-white p-6 shadow-2xl backdrop:bg-gray-900/40"
        >
          {selectedSeat && (
            <div>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h3 id="confirm-booking-title" className="text-lg font-bold text-[#1F2937]">
                  Confirm Reservation
                </h3>
                <button
                  type="button"
                  onClick={handleCloseConfirmModal}
                  className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  aria-label="Close dialog"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-4 space-y-3 rounded-xl border border-[#F3E8C8] bg-amber-50/40 p-4 text-xs text-gray-700">
                <div className="flex justify-between">
                  <span className="text-gray-500">Library:</span>
                  <span className="font-bold text-[#1F2937]">{currentLibrary?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Seat Number:</span>
                  <span className="font-bold text-[#1F2937]">
                    Seat {selectedSeat.seatNumber} ({getSeatTypeMeta(selectedSeat.type).label})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Position:</span>
                  <span className="font-medium">
                    Row {selectedSeat.row}, Column {selectedSeat.column}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Date:</span>
                  <span className="font-bold text-[#1F2937]">{formatDateDisplay(bookingDate)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Interval:</span>
                  <span className="font-bold text-[#1F2937]">
                    {startTime} – {endTime}
                  </span>
                </div>
              </div>

              <p className="mt-3 text-xs text-gray-500">
                Please confirm your booking. You will be able to cancel anytime before your session ends.
              </p>

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseConfirmModal}
                  disabled={isConfirming}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReservation}
                  disabled={isConfirming}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#F4B400] px-4 py-2 text-sm font-semibold text-[#1F2937] shadow-sm hover:bg-[#F59E0B] disabled:opacity-50"
                >
                  {isConfirming ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" /> Reserving...
                    </>
                  ) : (
                    "Reserve Now"
                  )}
                </button>
              </div>
            </div>
          )}
        </dialog>

        {/* =================================================================== */}
        {/* MODAL: Cancellation Confirmation Dialog                             */}
        {/* =================================================================== */}
        <dialog
          ref={cancelDialogRef}
          aria-labelledby="cancel-booking-title"
          className="fixed inset-0 z-50 m-auto w-full max-w-md rounded-2xl border border-[#F3E8C8] bg-white p-6 shadow-2xl backdrop:bg-gray-900/40"
        >
          {bookingToCancel && (
            <div>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h3 id="cancel-booking-title" className="text-lg font-bold text-red-600">
                  Cancel Reservation?
                </h3>
                <button
                  type="button"
                  onClick={handleCloseCancelModal}
                  className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  aria-label="Close dialog"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="mt-3 text-sm text-gray-600">
                Are you sure you want to cancel your seat reservation at{" "}
                <span className="font-semibold text-gray-900">
                  {bookingToCancel.library?.name || "the library"}
                </span>
                ?
              </p>

              <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
                <p>
                  <span className="font-semibold">Seat:</span>{" "}
                  {bookingToCancel.seat?.seatNumber ? `Seat ${bookingToCancel.seat.seatNumber}` : "General Seat"}
                </p>
                <p className="mt-1">
                  <span className="font-semibold">Time:</span> {formatDateDisplay(bookingToCancel.date)} (
                  {bookingToCancel.startTime} – {bookingToCancel.endTime})
                </p>
              </div>

              <p className="mt-3 text-xs text-amber-800">
                Cancelling will immediately release this seat for other students to reserve.
              </p>

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseCancelModal}
                  disabled={isCancelling}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Keep Reservation
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCancel}
                  disabled={isCancelling}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
                >
                  {isCancelling ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" /> Cancelling...
                    </>
                  ) : (
                    "Confirm Cancellation"
                  )}
                </button>
              </div>
            </div>
          )}
        </dialog>
      </PageContainer>
    </DashboardLayout>
  );
}
