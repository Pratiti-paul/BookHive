import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Accessibility,
  AlertCircle,
  Armchair,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  LayoutGrid,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  X,
  XCircle,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import StatCard from "../../components/dashboard/StatCard";
import {
  EmptyState,
  ErrorState,
  SectionSkeleton,
} from "../../components/dashboard/DashboardState";
import useAuth from "../../hooks/useAuth";
import {
  cancelSeatBooking,
  completeSeatBooking,
  getAllSeatBookings,
  getLibrarySeatBookings,
  getLibrarySeats,
  getSeatAvailability,
} from "../../services/seatService";
import { getLibrarianDashboardAnalytics } from "../../services/analyticsService";
import { getLibraries } from "../../services/booksService";
import { getUserProfile } from "../../services/authService";

const SEAT_TYPE_META = {
  regular: { label: "Regular", icon: Armchair },
  window: { label: "Window", icon: Sun },
  premium: { label: "Premium", icon: Sparkles },
  accessible: { label: "Accessible", icon: Accessibility },
};

const getLocalDateString = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getLocalTimeString = (date = new Date()) => {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
};

const normalizeBookingDate = (dateInput) => {
  if (!dateInput) return "";
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    return dateInput.slice(0, 10);
  }
  const d = new Date(dateInput);
  return isNaN(d.getTime()) ? "" : getLocalDateString(d);
};

const formatDateDisplay = (dateInput) => {
  if (!dateInput) return "—";
  try {
    const str = normalizeBookingDate(dateInput);
    if (str) {
      const [y, m, d] = str.split("-").map(Number);
      return new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(y, m - 1, d));
    }
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(dateInput));
  } catch {
    return String(dateInput);
  }
};

const classifyBooking = (booking, todayStr, nowTimeStr) => {
  const raw = (booking?.status || "").toLowerCase();
  if (raw === "cancelled") {
    return { key: "cancelled", label: "Cancelled", badge: "bg-gray-100 text-gray-600" };
  }
  if (raw === "completed") {
    return { key: "completed", label: "Completed", badge: "bg-emerald-50 text-emerald-700" };
  }
  const dateStr = normalizeBookingDate(booking?.date);
  if (dateStr === todayStr && booking.startTime <= nowTimeStr && booking.endTime > nowTimeStr) {
    return { key: "active", label: "Active Now", badge: "bg-amber-100 text-amber-900" };
  }
  if (dateStr > todayStr || (dateStr === todayStr && booking.startTime > nowTimeStr)) {
    return { key: "upcoming", label: "Upcoming", badge: "bg-sky-50 text-sky-700" };
  }
  return { key: "past-booked", label: "Booked (Past Slot)", badge: "bg-orange-50 text-orange-700" };
};

export default function SeatBookingsManagement() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  // Active view tab
  const [activeTab, setActiveTab] = useState("reservations");

  // Library context
  const [librarianLibraryId, setLibrarianLibraryId] = useState(() => {
    if (user?.role !== "librarian") return null;
    const raw = user?.library;
    return typeof raw === "object" ? raw?._id || null : raw || null;
  });
  const [libraries, setLibraries] = useState([]);
  const [selectedAdminLibraryId, setSelectedAdminLibraryId] = useState("");
  const [librarySeats, setLibrarySeats] = useState([]);

  // Bookings & analytics metrics state
  const [bookings, setBookings] = useState([]);
  const [seatMetrics, setSeatMetrics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isUnassigned, setIsUnassigned] = useState(false);
  const hasLoadedRef = useRef(false);

  // Admin pagination state
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // all | booked | active | upcoming | completed | cancelled
  const [dateFilter, setDateFilter] = useState("");
  const [seatFilter, setSeatFilter] = useState("");

  // Modals
  const [detailBooking, setDetailBooking] = useState(null);
  const detailDialogRef = useRef(null);
  const [actionModal, setActionModal] = useState(null); // { type: "complete" | "cancel", booking }
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const actionDialogRef = useRef(null);

  // Availability inspector state
  const [availDate, setAvailDate] = useState(() => getLocalDateString());
  const [availStart, setAvailStart] = useState("10:00");
  const [availEnd, setAvailEnd] = useState("12:00");
  const [availabilityData, setAvailabilityData] = useState(null);
  const [isAvailLoading, setIsAvailLoading] = useState(false);
  const [availError, setAvailError] = useState("");

  const todayStr = getLocalDateString();
  const nowTimeStr = getLocalTimeString();

  // Resolve librarian's assigned library if missing from cached auth object
  useEffect(() => {
    if (user?.role === "librarian" && !librarianLibraryId) {
      getUserProfile()
        .then((res) => {
          const lib = res?.user?.library;
          const id = typeof lib === "object" ? lib?._id : lib;
          if (id) setLibrarianLibraryId(String(id));
        })
        .catch(() => {
          // Handled cleanly by backend 400/403 check
        });
    }
  }, [user, librarianLibraryId]);

  // Load libraries list for admin dropdown
  useEffect(() => {
    if (isAdmin) {
      getLibraries()
        .then((res) => {
          if (Array.isArray(res?.libraries)) {
            setLibraries(res.libraries);
          }
        })
        .catch((err) => {
          console.error("Failed to load libraries:", err);
        });
    }
  }, [isAdmin]);

  const effectiveLibraryId = isAdmin
    ? selectedAdminLibraryId || null
    : librarianLibraryId || null;

  // Load seats list for seat filter dropdown when a single library is scoped
  useEffect(() => {
    if (!effectiveLibraryId) {
      setLibrarySeats([]);
      return;
    }
    getLibrarySeats(effectiveLibraryId)
      .then((res) => {
        setLibrarySeats(Array.isArray(res?.seats) ? res.seats : []);
      })
      .catch(() => {
        setLibrarySeats([]);
      });
  }, [effectiveLibraryId]);

  // Fetch reservations + backend aggregate metrics
  const loadData = useCallback(
    async (isBackground = false) => {
      if (isBackground) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage("");
      setIsUnassigned(false);

      try {
        // Backend status parameter supports exact status values ("booked", "completed", "cancelled")
        const apiStatus =
          statusFilter === "booked" ||
          statusFilter === "completed" ||
          statusFilter === "cancelled"
            ? statusFilter
            : undefined;

        const analyticsParams = isAdmin && selectedAdminLibraryId
          ? { libraryId: selectedAdminLibraryId }
          : {};

        if (isAdmin) {
          const [bookingsRes, analyticsRes] = await Promise.all([
            getAllSeatBookings({
              library: selectedAdminLibraryId || undefined,
              status: apiStatus,
              date: dateFilter || undefined,
              page,
              limit: 25,
            }),
            getLibrarianDashboardAnalytics(analyticsParams).catch(() => null),
          ]);

          setBookings(Array.isArray(bookingsRes?.bookings) ? bookingsRes.bookings : []);
          setTotalRecords(bookingsRes?.total || 0);
          setTotalPages(bookingsRes?.pages || 1);
          setSeatMetrics(analyticsRes?.data?.seats || null);
        } else {
          // Librarians NEVER pass a library ID override — backend strictly uses req.user.library
          const [bookingsRes, analyticsRes] = await Promise.all([
            getLibrarySeatBookings({
              status: apiStatus,
              seatId: seatFilter || undefined,
            }),
            getLibrarianDashboardAnalytics().catch(() => null),
          ]);

          const list = Array.isArray(bookingsRes?.bookings) ? bookingsRes.bookings : [];
          setBookings(list);
          setTotalRecords(list.length);
          setTotalPages(1);
          setSeatMetrics(analyticsRes?.data?.seats || null);
        }
        hasLoadedRef.current = true;
      } catch (err) {
        const status = err.response?.status;
        const msg =
          err.response?.data?.message ||
          err.message ||
          "Failed to load seat reservations.";

        if (
          (status === 400 || status === 403) &&
          msg.toLowerCase().includes("no library assigned")
        ) {
          setIsUnassigned(true);
        } else {
          setErrorMessage(msg);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAdmin, selectedAdminLibraryId, statusFilter, dateFilter, seatFilter, page]
  );

  useEffect(() => {
    loadData(hasLoadedRef.current);
  }, [loadData]);

  // Reset admin page when changing filters
  useEffect(() => {
    setPage(1);
  }, [selectedAdminLibraryId, statusFilter, dateFilter, seatFilter]);

  // Load live seat availability for selected library/date/time (uses backend endpoint only)
  const loadAvailability = useCallback(async () => {
    if (!effectiveLibraryId) {
      setAvailabilityData(null);
      setAvailError(
        isAdmin
          ? "Select a specific library above to inspect its seat availability grid."
          : "No library is assigned to your account."
      );
      return;
    }

    if (!availDate || !availStart || !availEnd) return;

    if (availStart >= availEnd) {
      setAvailError("Start time must be strictly earlier than end time.");
      setAvailabilityData(null);
      return;
    }

    setIsAvailLoading(true);
    setAvailError("");
    try {
      const res = await getSeatAvailability({
        libraryId: effectiveLibraryId,
        date: availDate,
        startTime: availStart,
        endTime: availEnd,
      });
      setAvailabilityData(res);
    } catch (err) {
      setAvailError(
        err.response?.data?.message || "Unable to load seat availability."
      );
      setAvailabilityData(null);
    } finally {
      setIsAvailLoading(false);
    }
  }, [effectiveLibraryId, isAdmin, availDate, availStart, availEnd]);

  useEffect(() => {
    if (activeTab === "availability") {
      loadAvailability();
    }
  }, [activeTab, loadAvailability]);

  // Overview metrics — prefers server aggregates when available; never conflates upcoming with active
  const overviewStats = useMemo(() => {
    const todayCount = bookings.filter(
      (b) => normalizeBookingDate(b.date) === todayStr
    ).length;

    if (seatMetrics) {
      return {
        total: seatMetrics.totalReservations ?? 0,
        active: seatMetrics.activeReservations ?? 0,
        upcoming: seatMetrics.upcomingReservations ?? 0,
        completed: seatMetrics.completedReservations ?? 0,
        cancelled: seatMetrics.cancelledReservations ?? 0,
        today: todayCount,
        todayIsPageScoped: isAdmin && totalPages > 1,
      };
    }

    let active = 0;
    let upcoming = 0;
    let completed = 0;
    let cancelled = 0;

    bookings.forEach((b) => {
      const state = classifyBooking(b, todayStr, nowTimeStr);
      if (state.key === "active") active++;
      else if (state.key === "upcoming") upcoming++;
      else if (state.key === "completed") completed++;
      else if (state.key === "cancelled") cancelled++;
    });

    return {
      total: isAdmin ? totalRecords : bookings.length,
      active,
      upcoming,
      completed,
      cancelled,
      today: todayCount,
      todayIsPageScoped: isAdmin && totalPages > 1,
    };
  }, [seatMetrics, bookings, todayStr, nowTimeStr, isAdmin, totalRecords, totalPages]);

  // Client-side filter refinements (search term, date/seat for librarian, active/upcoming sub-states)
  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return bookings.filter((booking) => {
      const state = classifyBooking(booking, todayStr, nowTimeStr);

      if (statusFilter === "active" && state.key !== "active") return false;
      if (statusFilter === "upcoming" && state.key !== "upcoming") return false;
      if (
        dateFilter &&
        normalizeBookingDate(booking.date) !== dateFilter
      ) {
        return false;
      }
      if (seatFilter && (booking.seat?._id || booking.seat) !== seatFilter) {
        return false;
      }
      if (q) {
        return [
          booking.student?.name,
          booking.student?.email,
          booking.seat?.seatNumber,
          booking.seat?.type,
          booking.library?.name,
        ].some((val) => val?.toLowerCase().includes(q));
      }
      return true;
    });
  }, [bookings, searchTerm, statusFilter, dateFilter, seatFilter, todayStr, nowTimeStr]);

  // Group availability seats by row
  const availabilityRows = useMemo(() => {
    if (!availabilityData?.seats) return [];
    const map = new Map();
    availabilityData.seats.forEach((s) => {
      const r = s.row || 1;
      if (!map.has(r)) map.set(r, []);
      map.get(r).push(s);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([row, seats]) => ({
        row,
        seats: seats.sort((a, b) => a.column - b.column),
      }));
  }, [availabilityData]);

  // =========================================================================
  // Modal & Action Handlers
  // =========================================================================
  const openDetailModal = (booking) => {
    setDetailBooking(booking);
    detailDialogRef.current?.showModal();
  };

  const closeDetailModal = () => {
    detailDialogRef.current?.close();
    setDetailBooking(null);
  };

  const openActionModal = (type, booking) => {
    setActionModal({ type, booking });
    actionDialogRef.current?.showModal();
  };

  const closeActionModal = () => {
    actionDialogRef.current?.close();
    setActionModal(null);
  };

  const handleConfirmAction = async () => {
    if (!actionModal?.booking) return;
    const { type, booking } = actionModal;
    setIsSubmittingAction(true);
    try {
      if (type === "complete") {
        const res = await completeSeatBooking(booking._id);
        toast.success(res?.message || "Reservation marked as completed.");
      } else {
        const res = await cancelSeatBooking(booking._id);
        toast.success(res?.message || "Reservation cancelled and seat released.");
      }
      closeActionModal();
      const tasks = [loadData(true)];
      if (activeTab === "availability") tasks.push(loadAvailability());
      await Promise.all(tasks);
    } catch (err) {
      toast.error(
        err.response?.data?.message || "Unable to update reservation status."
      );
      if (err.response?.status === 400 || err.response?.status === 404) {
        closeActionModal();
        await loadData(true);
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const hasFilters = Boolean(
    searchTerm || statusFilter !== "all" || dateFilter || seatFilter
  );

  const clearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
    setDateFilter("");
    setSeatFilter("");
  };

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header */}
        <section className="flex flex-col gap-5 border-b border-[#F3E8C8] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                <Building2 size={13} />
                {isAdmin ? "Admin Seat Operations" : "Librarian Seat Operations"}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
              Seat Reservations Management
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Monitor upcoming and active study seat sessions, complete or cancel reservations, and inspect real-time seat availability.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <div>
                <label htmlFor="seat-bookings-admin-lib" className="sr-only">
                  Select library
                </label>
                <select
                  id="seat-bookings-admin-lib"
                  value={selectedAdminLibraryId}
                  onChange={(e) => {
                    setSelectedAdminLibraryId(e.target.value);
                    setSeatFilter("");
                  }}
                  className="rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-[#1F2937] shadow-xs focus:border-amber-500 focus:outline-none"
                >
                  <option value="">All Libraries (Global)</option>
                  {libraries.map((lib) => (
                    <option key={lib._id} value={lib._id}>
                      {lib.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                loadData(true);
                if (activeTab === "availability") loadAvailability();
              }}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-xs transition hover:bg-amber-50 disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin text-amber-600" : "text-gray-500"}
              />
              Refresh
            </button>

            <Link
              to="/librarian/seating"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-3.5 py-2 text-xs font-semibold text-[#1F2937] shadow-xs transition hover:bg-[#F59E0B]"
            >
              <Armchair size={15} />
              Seating Layout
            </Link>
          </div>
        </section>

        {/* Unassigned Librarian Banner */}
        {isUnassigned && (
          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-center">
            <Building2 className="mx-auto text-amber-600" size={32} />
            <h2 className="mt-3 text-lg font-bold text-amber-900">
              No Library Assigned
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-amber-800">
              Your librarian profile has not been assigned to a library branch yet. Please contact a system administrator to manage seat reservations.
            </p>
          </div>
        )}

        {/* Error State */}
        {!isUnassigned && errorMessage && (
          <div className="mt-8">
            <ErrorState message={errorMessage} onRetry={() => loadData(false)} />
          </div>
        )}

        {!isUnassigned && !errorMessage && (
          <>
            {/* Overview Metric Cards */}
            <section className="mt-6" aria-label="Seat reservation summary">
              {isLoading ? (
                <SectionSkeleton
                  count={6}
                  className="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <StatCard
                    icon={CalendarDays}
                    label="Total"
                    value={overviewStats.total}
                    detail="All reservations"
                  />
                  <StatCard
                    icon={Clock}
                    label="Active Now"
                    value={overviewStats.active}
                    detail="In progress right now"
                  />
                  <StatCard
                    icon={CalendarCheck}
                    label="Upcoming"
                    value={overviewStats.upcoming}
                    detail="Scheduled future slots"
                  />
                  <StatCard
                    icon={CheckCircle2}
                    label="Completed"
                    value={overviewStats.completed}
                    detail="Finished sessions"
                  />
                  <StatCard
                    icon={XCircle}
                    label="Cancelled"
                    value={overviewStats.cancelled}
                    detail="Released slots"
                  />
                  <StatCard
                    icon={Armchair}
                    label="Today"
                    value={overviewStats.today}
                    detail={
                      overviewStats.todayIsPageScoped
                        ? "On current page"
                        : "Scheduled for today"
                    }
                  />
                </div>
              )}
            </section>

            {/* View Tabs */}
            <div className="mt-8 flex gap-2 border-b border-[#F3E8C8] pb-3">
              <button
                type="button"
                onClick={() => setActiveTab("reservations")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "reservations"
                    ? "bg-[#F4B400] text-[#1F2937] shadow-xs"
                    : "border border-[#F3E8C8] bg-white text-gray-600 hover:bg-amber-50"
                }`}
              >
                <CalendarDays size={15} />
                Reservations List
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("availability")}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "availability"
                    ? "bg-[#F4B400] text-[#1F2937] shadow-xs"
                    : "border border-[#F3E8C8] bg-white text-gray-600 hover:bg-amber-50"
                }`}
              >
                <LayoutGrid size={15} />
                Inspect Seat Availability
              </button>
            </div>

            {/* ============================================================= */}
            {/* TAB 1: Reservations List                                      */}
            {/* ============================================================= */}
            {activeTab === "reservations" && (
              <section className="mt-5 space-y-5">
                {/* Filter Bar */}
                <div className="rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-2xs">
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                    <label className="flex items-center gap-2 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] px-3 py-2 focus-within:border-amber-400">
                      <Search size={15} className="text-amber-700" />
                      <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search student, email, seat..."
                        className="min-w-0 flex-1 bg-transparent text-xs text-[#1F2937] outline-none placeholder:text-gray-400"
                      />
                    </label>

                    <select
                      aria-label="Filter by reservation status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-medium text-gray-700 outline-none focus:border-amber-400"
                    >
                      <option value="all">All Statuses</option>
                      <option value="booked">All Booked (Active + Upcoming)</option>
                      <option value="active">Active Now</option>
                      <option value="upcoming">Upcoming</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>

                    <input
                      type="date"
                      aria-label="Filter by booking date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      className="rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-medium text-gray-700 outline-none focus:border-amber-400"
                    />

                    <div className="flex gap-2">
                      <select
                        aria-label="Filter by seat"
                        value={seatFilter}
                        onChange={(e) => setSeatFilter(e.target.value)}
                        disabled={librarySeats.length === 0}
                        className="min-w-0 flex-1 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-medium text-gray-700 outline-none focus:border-amber-400 disabled:bg-gray-50 disabled:text-gray-400"
                      >
                        <option value="">
                          {librarySeats.length === 0
                            ? "Select library for seat filter"
                            : "All Seats"}
                        </option>
                        {librarySeats.map((s) => (
                          <option key={s._id} value={s._id}>
                            Seat {s.seatNumber} (R{s.row}C{s.column})
                          </option>
                        ))}
                      </select>

                      {hasFilters && (
                        <button
                          type="button"
                          onClick={clearFilters}
                          className="rounded-xl border border-[#F3E8C8] px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                          title="Clear all filters"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* List Content */}
                {isLoading ? (
                  <SectionSkeleton count={4} className="grid-cols-1" />
                ) : filteredBookings.length === 0 ? (
                  <EmptyState
                    message={
                      hasFilters
                        ? "No seat reservations match your selected filters."
                        : "No seat reservations have been made yet."
                    }
                  />
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-[#F3E8C8] bg-white shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[780px] text-left text-xs">
                        <thead className="border-b border-[#F3E8C8] bg-[#FFFDF7] text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                          <tr>
                            <th scope="col" className="px-4 py-3.5">Student</th>
                            <th scope="col" className="px-4 py-3.5">Seat</th>
                            <th scope="col" className="px-4 py-3.5">Library</th>
                            <th scope="col" className="px-4 py-3.5">Date & Interval</th>
                            <th scope="col" className="px-4 py-3.5">Status</th>
                            <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredBookings.map((booking) => {
                            const state = classifyBooking(booking, todayStr, nowTimeStr);
                            const isBooked = (booking.status || "").toLowerCase() === "booked";
                            const seatTypeKey = (booking.seat?.type || "").toLowerCase();
                            const seatTypeLabel = booking.seat
                              ? SEAT_TYPE_META[seatTypeKey]?.label || "Regular"
                              : "Legacy Slot";

                            return (
                              <tr
                                key={booking._id}
                                className="transition hover:bg-amber-50/30"
                              >
                                <td className="px-4 py-3.5">
                                  <p className="font-semibold text-[#1F2937]">
                                    {booking.student?.name || "Unknown student"}
                                  </p>
                                  <p className="text-[11px] text-gray-500">
                                    {booking.student?.email || "—"}
                                  </p>
                                </td>
                                <td className="px-4 py-3.5">
                                  <p className="font-semibold text-[#1F2937]">
                                    {booking.seat?.seatNumber
                                      ? `Seat ${booking.seat.seatNumber}`
                                      : "General Study Slot"}
                                  </p>
                                  <p className="text-[11px] text-gray-500">
                                    {seatTypeLabel}
                                    {booking.seat?.row
                                      ? ` · R${booking.seat.row}C${booking.seat.column}`
                                      : ""}
                                  </p>
                                </td>
                                <td className="px-4 py-3.5 text-gray-700">
                                  <p className="font-medium">
                                    {booking.library?.name || "—"}
                                  </p>
                                  {booking.library?.city && (
                                    <p className="text-[11px] text-gray-400">
                                      {booking.library.city}
                                    </p>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 text-gray-700">
                                  <p className="font-medium">
                                    {formatDateDisplay(booking.date)}
                                  </p>
                                  <p className="text-[11px] text-gray-500">
                                    {booking.startTime} – {booking.endTime}
                                  </p>
                                </td>
                                <td className="px-4 py-3.5">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${state.badge}`}
                                  >
                                    {state.label}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openDetailModal(booking)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#F3E8C8] bg-white px-2.5 py-1.5 font-semibold text-gray-700 hover:bg-amber-50"
                                      title="View reservation details"
                                    >
                                      <Eye size={13} />
                                      Details
                                    </button>
                                    {isBooked && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => openActionModal("complete", booking)}
                                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                                          title="Mark session as completed"
                                        >
                                          <CheckCircle2 size={13} />
                                          Complete
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => openActionModal("cancel", booking)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 font-semibold text-red-600 hover:bg-red-50"
                                          title="Cancel reservation"
                                        >
                                          <XCircle size={13} />
                                          Cancel
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination for Admin global/filtered query */}
                    {isAdmin && totalPages > 1 && (
                      <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3 text-xs text-gray-600">
                        <span>
                          Page {page} of {totalPages} ({totalRecords} total)
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            className="rounded-lg border border-[#F3E8C8] p-1.5 hover:bg-amber-50 disabled:opacity-40"
                            aria-label="Previous page"
                          >
                            <ChevronLeft size={15} />
                          </button>
                          <button
                            type="button"
                            disabled={page >= totalPages}
                            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                            className="rounded-lg border border-[#F3E8C8] p-1.5 hover:bg-amber-50 disabled:opacity-40"
                            aria-label="Next page"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* ============================================================= */}
            {/* TAB 2: Live Seat Availability Inspector                       */}
            {/* ============================================================= */}
            {activeTab === "availability" && (
              <section className="mt-5 space-y-5">
                <div className="rounded-2xl border border-[#F3E8C8] bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-bold text-[#1F2937]">
                    Check Seat Availability for Date & Time Window
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Powered directly by the BookHive availability endpoint. Student identities are never exposed in the availability grid.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="avail-date" className="block text-xs font-semibold text-gray-700">
                        Date
                      </label>
                      <input
                        id="avail-date"
                        type="date"
                        value={availDate}
                        onChange={(e) => setAvailDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs text-[#1F2937] focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="avail-start" className="block text-xs font-semibold text-gray-700">
                        Start Time
                      </label>
                      <input
                        id="avail-start"
                        type="time"
                        value={availStart}
                        onChange={(e) => setAvailStart(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs text-[#1F2937] focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="avail-end" className="block text-xs font-semibold text-gray-700">
                        End Time
                      </label>
                      <input
                        id="avail-end"
                        type="time"
                        value={availEnd}
                        onChange={(e) => setAvailEnd(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs text-[#1F2937] focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {availError && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                    <AlertCircle size={16} className="shrink-0 text-amber-700" />
                    <span>{availError}</span>
                  </div>
                )}

                {isAvailLoading && (
                  <SectionSkeleton count={4} className="sm:grid-cols-2 lg:grid-cols-4" />
                )}

                {!isAvailLoading && !availError && availabilityData && (
                  <div className="rounded-2xl border border-[#F3E8C8] bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4 text-xs">
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                          <strong>{availabilityData.availableSeats}</strong> Available
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                          <strong>{availabilityData.bookedSeats}</strong> Reserved
                        </span>
                        <span className="text-gray-500">
                          {availabilityData.totalSeats} active seats total
                        </span>
                      </div>
                      <span className="text-gray-500">
                        {formatDateDisplay(availabilityData.date)} · {availStart} – {availEnd}
                      </span>
                    </div>

                    {availabilityRows.length === 0 ? (
                      <div className="mt-4">
                        <EmptyState message="No active seats are configured for this library." />
                      </div>
                    ) : (
                      <div className="mt-5 space-y-4">
                        {availabilityRows.map(({ row, seats }) => (
                          <div key={row}>
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                              Row {row}
                            </p>
                            <div className="flex flex-wrap gap-2.5">
                              {seats.map((seat) => {
                                const meta =
                                  SEAT_TYPE_META[(seat.type || "regular").toLowerCase()] ||
                                  SEAT_TYPE_META.regular;
                                const Icon = meta.icon;
                                return (
                                  <div
                                    key={seat._id}
                                    className={`flex min-w-[96px] flex-col rounded-xl border p-2.5 text-xs ${
                                      seat.isAvailable
                                        ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                                        : "border-rose-200 bg-rose-50/60 text-rose-800"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-bold">{seat.seatNumber}</span>
                                      <Icon size={13} />
                                    </div>
                                    <span className="mt-1 text-[10px] font-medium">
                                      {meta.label} · C{seat.column}
                                    </span>
                                    <span className="mt-1 text-[10px] font-bold uppercase">
                                      {seat.isAvailable ? "Available" : "Reserved"}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* Details Modal */}
        <dialog
          ref={detailDialogRef}
          aria-labelledby="seat-detail-dialog-title"
          className="fixed inset-0 z-50 m-auto w-full max-w-md rounded-2xl border border-[#F3E8C8] bg-white p-6 shadow-2xl backdrop:bg-gray-900/40"
        >
          {detailBooking && (
            <div>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h2
                  id="seat-detail-dialog-title"
                  className="text-lg font-bold text-[#1F2937]"
                >
                  Reservation Details
                </h2>
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  aria-label="Close dialog"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-4 space-y-2.5 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-4 text-xs text-gray-700">
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Student:</span>
                  <span className="text-right font-semibold text-[#1F2937]">
                    {detailBooking.student?.name || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Email:</span>
                  <span className="text-right">{detailBooking.student?.email || "—"}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Library:</span>
                  <span className="text-right font-medium">
                    {detailBooking.library?.name || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Seat:</span>
                  <span className="text-right font-semibold">
                    {detailBooking.seat?.seatNumber
                      ? `Seat ${detailBooking.seat.seatNumber} (${
                          SEAT_TYPE_META[(detailBooking.seat.type || "regular").toLowerCase()]
                            ?.label || "Regular"
                        })`
                      : "Legacy General Study Slot"}
                  </span>
                </div>
                {detailBooking.seat?.row && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500">Position:</span>
                    <span>
                      Row {detailBooking.seat.row}, Col {detailBooking.seat.column}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Date:</span>
                  <span className="font-medium">{formatDateDisplay(detailBooking.date)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Time Interval:</span>
                  <span className="font-medium">
                    {detailBooking.startTime} – {detailBooking.endTime}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500">Status:</span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      classifyBooking(detailBooking, todayStr, nowTimeStr).badge
                    }`}
                  >
                    {classifyBooking(detailBooking, todayStr, nowTimeStr).label}
                  </span>
                </div>
                {detailBooking.createdAt && (
                  <div className="flex justify-between gap-4">
                    <span className="text-gray-500">Booked On:</span>
                    <span>{formatDateDisplay(detailBooking.createdAt)}</span>
                  </div>
                )}
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </dialog>

        {/* Action Confirmation Dialog */}
        <dialog
          ref={actionDialogRef}
          aria-labelledby="seat-action-dialog-title"
          className="fixed inset-0 z-50 m-auto w-full max-w-md rounded-2xl border border-[#F3E8C8] bg-white p-6 shadow-2xl backdrop:bg-gray-900/40"
        >
          {actionModal && (
            <div>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h2
                  id="seat-action-dialog-title"
                  className={`text-lg font-bold ${
                    actionModal.type === "cancel" ? "text-red-600" : "text-[#1F2937]"
                  }`}
                >
                  {actionModal.type === "complete"
                    ? "Complete Seat Reservation"
                    : "Cancel Seat Reservation"}
                </h2>
                <button
                  type="button"
                  onClick={closeActionModal}
                  className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  aria-label="Close dialog"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-gray-600">
                {actionModal.type === "complete"
                  ? "Marking this reservation as completed finalizes the study session and notifies the student."
                  : "Cancelling this reservation immediately releases the seat for this interval and notifies the student."}
              </p>

              <div className="mt-4 space-y-1.5 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3.5 text-xs text-gray-700">
                <p>
                  <span className="text-gray-500">Student:</span>{" "}
                  <strong>{actionModal.booking.student?.name || "—"}</strong>
                </p>
                <p>
                  <span className="text-gray-500">Seat:</span>{" "}
                  <strong>
                    {actionModal.booking.seat?.seatNumber
                      ? `Seat ${actionModal.booking.seat.seatNumber}`
                      : "General Study Slot"}
                  </strong>
                </p>
                <p>
                  <span className="text-gray-500">Schedule:</span>{" "}
                  <strong>
                    {formatDateDisplay(actionModal.booking.date)} ·{" "}
                    {actionModal.booking.startTime} – {actionModal.booking.endTime}
                  </strong>
                </p>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeActionModal}
                  disabled={isSubmittingAction}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Keep As Is
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAction}
                  disabled={isSubmittingAction}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50 ${
                    actionModal.type === "complete"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {isSubmittingAction && (
                    <RefreshCw size={14} className="animate-spin" />
                  )}
                  {actionModal.type === "complete"
                    ? "Confirm Completion"
                    : "Confirm Cancellation"}
                </button>
              </div>
            </div>
          )}
        </dialog>
      </PageContainer>
    </DashboardLayout>
  );
}
