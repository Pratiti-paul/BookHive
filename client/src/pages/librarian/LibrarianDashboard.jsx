import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Armchair,
  BookOpen,
  LibraryBig,
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  Layers,
  Sparkles,
  Building2,
  XCircle,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import StatCard from "../../components/dashboard/StatCard";
import {
  SectionSkeleton,
  ErrorState,
} from "../../components/dashboard/DashboardState";
import BookCover from "../../components/dashboard/BookCover";
import BorrowActivityChart from "../../components/dashboard/BorrowActivityChart";
import useAuth from "../../hooks/useAuth";
import { getLibrarianDashboardAnalytics } from "../../services/analyticsService";
import { getLibraries } from "../../services/booksService";

function LibrarianDashboard() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const firstName = user?.name ? user.name.split(" ")[0] : "Librarian";

  // State
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [isUnassigned, setIsUnassigned] = useState(false);
  const [period, setPeriod] = useState("30d");

  // Admin library switching
  const [libraries, setLibraries] = useState([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState("");
  const hasLoadedOnceRef = useRef(false);

  // Load libraries for admin
  useEffect(() => {
    if (isAdmin) {
      getLibraries()
        .then((res) => {
          if (res?.libraries && Array.isArray(res.libraries)) {
            setLibraries(res.libraries);
          }
        })
        .catch((err) => {
          console.error("Failed to load libraries list for admin:", err);
        });
    }
  }, [isAdmin]);

  // Fetch dashboard analytics
  const fetchDashboardData = useCallback(
    async (targetPeriod, targetLibraryId, isBackground = false) => {
      if (isBackground) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);
      setIsUnassigned(false);

      try {
        const response = await getLibrarianDashboardAnalytics({
          period: targetPeriod,
          libraryId: targetLibraryId || undefined,
        });

        if (response?.success && response?.data) {
          setData(response.data);
          hasLoadedOnceRef.current = true;
        } else {
          setErrorMessage("Failed to load analytics data.");
        }
      } catch (err) {
        const msg = err.response?.data?.message || err.message || "Failed to load dashboard.";
        if (err.response?.status === 403 && msg.includes("not assigned")) {
          setIsUnassigned(true);
        } else {
          setErrorMessage(msg);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    // Use background refresh when switching period/library after initial load
    fetchDashboardData(period, selectedLibraryId, hasLoadedOnceRef.current);
  }, [fetchDashboardData, period, selectedLibraryId]);

  const handlePeriodChange = (newPeriod) => {
    setPeriod(newPeriod);
  };

  const handleLibraryChange = (e) => {
    setSelectedLibraryId(e.target.value);
  };

  const handleRefresh = () => {
    fetchDashboardData(period, selectedLibraryId, true);
  };

  // Derived metrics
  const overview = data?.overview || {};
  const borrowing = data?.borrowing || {};
  const inventory = data?.inventory || {};
  const seats = data?.seats || {};
  const activity = data?.activity || {};
  const libraryInfo = data?.library;

  const stockOverview = inventory?.stockOverview || {
    totalCopies: 0,
    availableCopies: 0,
    borrowedCopies: 0,
    stockUtilizationRate: 0,
  };

  const utilizationRate = Math.min(
    100,
    Math.max(0, Number(stockOverview.stockUtilizationRate) || 0)
  );

  const lowStockBooks = inventory?.lowStockBooks || [];
  const outOfStockBooks = inventory?.outOfStockBooks || [];
  const categoryDistribution = inventory?.categoryDistribution || [];
  const mostReservedSeats = seats?.mostReservedSeats || [];
  const mostBorrowedBooks = activity?.mostBorrowedBooks || [];
  const popularCategories = activity?.popularCategories || [];

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header & Controls */}
        <section className="flex flex-col gap-5 border-b border-[#F3E8C8] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                <Building2 size={13} />
                {isAdmin ? "Admin Portal" : "Librarian Portal"}
              </span>

              {libraryInfo?.name && (
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
                  {libraryInfo.name}
                  {libraryInfo.city ? ` · ${libraryInfo.city}` : ""}
                </span>
              )}
            </div>

            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              {isAdmin
                ? "Platform analytics, circulation trends, and branch operations."
                : "Manage your assigned library's collection, student borrowings, and study seats."}
            </p>
          </div>

          {/* Quick Actions & Admin Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="admin-library-select" className="sr-only">
                  Select Library
                </label>
                <select
                  id="admin-library-select"
                  value={selectedLibraryId}
                  onChange={handleLibraryChange}
                  className="rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-[#1F2937] shadow-xs focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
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
              onClick={handleRefresh}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-xs transition hover:bg-amber-50 disabled:opacity-50"
              title="Refresh Analytics"
              aria-label="Refresh Analytics"
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin text-amber-600" : "text-gray-500"}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <Link
              to="/borrow-requests"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 shadow-xs transition hover:bg-amber-50"
            >
              <LibraryBig size={15} />
              Requests
            </Link>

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
              Your librarian profile has not been assigned to a library branch yet. Please contact a platform administrator to assign you to a library so you can manage inventory, seats, and borrow requests.
            </p>
          </div>
        )}

        {/* Error State */}
        {!isUnassigned && errorMessage && (
          <div className="mt-8">
            <ErrorState message={errorMessage} onRetry={() => fetchDashboardData(period, selectedLibraryId, false)} />
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoading && !isUnassigned && !errorMessage && (
          <div className="mt-8 space-y-6">
            <SectionSkeleton count={4} className="sm:grid-cols-2 lg:grid-cols-4" />
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="h-72 rounded-2xl border border-[#F3E8C8] bg-white p-6 animate-pulse lg:col-span-2" />
              <div className="h-72 rounded-2xl border border-[#F3E8C8] bg-white p-6 animate-pulse" />
            </div>
          </div>
        )}

        {/* Main Dashboard Content */}
        {!isLoading && !errorMessage && !isUnassigned && data && (
          <div className="mt-8 space-y-8">
            {/* 1. OVERVIEW METRICS GRID */}
            <section aria-labelledby="overview-metrics-heading">
              <h2 id="overview-metrics-heading" className="sr-only">
                Overview Key Metrics
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  icon={BookOpen}
                  label="Total Books"
                  value={overview.totalBooks ?? 0}
                  detail={`${overview.totalActiveBooks ?? 0} active titles in catalog`}
                />
                <StatCard
                  icon={Layers}
                  label="Total Copies"
                  value={overview.totalCopies ?? 0}
                  detail={`${overview.availableCopies ?? 0} copies ready to borrow`}
                />
                <StatCard
                  icon={CheckCircle2}
                  label="Available Copies"
                  value={overview.availableCopies ?? 0}
                  detail={`${Math.round(100 - utilizationRate)}% available capacity`}
                />
                <StatCard
                  icon={TrendingUp}
                  label="Active Loans"
                  value={borrowing.totalActiveBorrowings ?? overview.borrowedCopies ?? 0}
                  detail={`${borrowing.onTimeBorrowed ?? borrowing.currentlyBorrowed ?? 0} on-time · ${borrowing.overdueBorrowings ?? 0} overdue`}
                />
                <StatCard
                  icon={AlertTriangle}
                  label="Overdue Loans"
                  value={borrowing.overdueBorrowings ?? 0}
                  detail={
                    borrowing.overdueBorrowings > 0
                      ? "Action required: loans past due date"
                      : "No overdue borrowings"
                  }
                />
                <StatCard
                  icon={Clock}
                  label="Pending Borrow Requests"
                  value={borrowing.pendingBorrowRequests ?? 0}
                  detail={
                    borrowing.pendingBorrowRequests > 0
                      ? "Awaiting librarian review"
                      : "All requests resolved"
                  }
                />
                <StatCard
                  icon={RefreshCw}
                  label="Pending Renewals"
                  value={borrowing.pendingRenewalRequests ?? 0}
                  detail={
                    borrowing.pendingRenewalRequests > 0
                      ? "Extension requests awaiting review"
                      : "No pending renewals"
                  }
                />
                <StatCard
                  icon={Armchair}
                  label="Active Study Seats"
                  value={seats.activeSeats ?? overview.totalActiveSeats ?? 0}
                  detail={`Out of ${seats.totalSeats ?? 0} total configured seats`}
                />
              </div>
            </section>

            {/* 2. ACTION HUB: BORROW REQUESTS SUMMARY */}
            <section
              aria-labelledby="action-hub-heading"
              className="rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 via-[#FFFDF7] to-amber-50/40 p-5 sm:p-6 shadow-xs"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-amber-200/60 pb-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-200/80 text-amber-900">
                    <Clock size={18} />
                  </span>
                  <div>
                    <h2
                      id="action-hub-heading"
                      className="text-base font-bold text-[#1F2937]"
                    >
                      Borrowing Requests & Urgent Actions
                    </h2>
                    <p className="text-xs text-gray-600">
                      High-priority student requests and overdue loans requiring librarian action
                    </p>
                  </div>
                </div>

                <Link
                  to="/borrow-requests"
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:text-amber-900 hover:underline"
                >
                  Go to Borrow Requests Hub <ChevronRight size={14} />
                </Link>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {/* Pending Borrow Requests Card */}
                <div className="flex flex-col justify-between rounded-xl border border-amber-200/70 bg-white p-4 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Borrow Requests
                      </p>
                      <p className="mt-1.5 text-2xl font-bold text-[#1F2937]">
                        {borrowing.pendingBorrowRequests ?? 0}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        (borrowing.pendingBorrowRequests || 0) > 0
                          ? "bg-amber-100 text-amber-800"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {(borrowing.pendingBorrowRequests || 0) > 0 ? "Pending" : "Clear"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    New book checkout requests submitted by students.
                  </p>
                  <Link
                    to="/borrow-requests"
                    className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
                  >
                    Review borrow requests <ChevronRight size={14} />
                  </Link>
                </div>

                {/* Pending Renewal Requests Card */}
                <div className="flex flex-col justify-between rounded-xl border border-amber-200/70 bg-white p-4 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Renewal Requests
                      </p>
                      <p className="mt-1.5 text-2xl font-bold text-[#1F2937]">
                        {borrowing.pendingRenewalRequests ?? 0}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        (borrowing.pendingRenewalRequests || 0) > 0
                          ? "bg-amber-100 text-amber-800"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {(borrowing.pendingRenewalRequests || 0) > 0 ? "Pending" : "Clear"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    Loan extension requests from active borrowers.
                  </p>
                  <Link
                    to="/borrow-requests"
                    className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
                  >
                    Review renewals <ChevronRight size={14} />
                  </Link>
                </div>

                {/* Overdue Loans Card */}
                <div className="flex flex-col justify-between rounded-xl border border-rose-200/80 bg-white p-4 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Overdue Loans
                      </p>
                      <p className="mt-1.5 text-2xl font-bold text-rose-600">
                        {borrowing.overdueBorrowings ?? 0}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        (borrowing.overdueBorrowings || 0) > 0
                          ? "bg-rose-100 text-rose-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {(borrowing.overdueBorrowings || 0) > 0 ? "Urgent" : "Good"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    Loans that passed due date without being returned.
                  </p>
                  <Link
                    to="/borrow-requests"
                    className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-800"
                  >
                    View overdue books <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            </section>

            {/* 3. BORROWING ACTIVITY CHART & INVENTORY HEALTH (GRID) */}
            <div className="grid gap-8 lg:grid-cols-3">
              {/* Left 2 Cols: Borrowing Activity Chart & Inventory Health */}
              <div className="space-y-8 lg:col-span-2">
                {/* Activity Trends Bar Chart */}
                <BorrowActivityChart
                  trends={activity.borrowingTrends || []}
                  period={period}
                  onPeriodChange={handlePeriodChange}
                  isLoading={isRefreshing}
                  totalBorrowedInPeriod={activity.borrowedInPeriod || 0}
                />

                {/* Inventory Health & Stock Monitoring */}
                <article className="rounded-2xl border border-[#F3E8C8] bg-white p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-gray-100 pb-4">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                        <Layers size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-[#1F2937]">
                          Inventory Health & Stock Monitoring
                        </h2>
                        <p className="text-xs text-gray-500">
                          Copy utilization, low-stock alerts, and category spread
                        </p>
                      </div>
                    </div>

                    <Link
                      to="/books"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
                    >
                      Manage Catalog <ChevronRight size={14} />
                    </Link>
                  </div>

                  {/* Stock Utilization Overview */}
                  <div className="mt-6 rounded-xl bg-amber-50/50 p-4 border border-[#F3E8C8]">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-4">
                        {/* Conic Gradient Ring */}
                        <div
                          className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full shadow-inner"
                          style={{
                            background: `conic-gradient(#F4B400 0% ${utilizationRate}%, #E5E7EB ${utilizationRate}% 100%)`,
                          }}
                          role="img"
                          aria-label={`Stock utilization rate: ${utilizationRate}%`}
                        >
                          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-xs font-bold text-[#1F2937]">
                            {utilizationRate}%
                          </div>
                        </div>

                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                            Copy Utilization Rate
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-[#1F2937]">
                            {stockOverview.borrowedCopies} of {stockOverview.totalCopies} copies in circulation
                          </p>
                          <p className="text-xs text-gray-500">
                            {stockOverview.availableCopies} copies currently sitting on shelves
                          </p>
                        </div>
                      </div>

                      {/* Utilization Stat Pills */}
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="rounded-lg bg-white p-2 border border-gray-100">
                          <span className="block font-bold text-[#1F2937]">
                            {stockOverview.totalCopies}
                          </span>
                          <span className="text-gray-500">Total</span>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-gray-100">
                          <span className="block font-bold text-emerald-600">
                            {stockOverview.availableCopies}
                          </span>
                          <span className="text-gray-500">Available</span>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-gray-100">
                          <span className="block font-bold text-amber-600">
                            {stockOverview.borrowedCopies}
                          </span>
                          <span className="text-gray-500">Borrowed</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Stock Alerts (Low Stock & Out of Stock) */}
                  <div className="mt-6 grid gap-6 md:grid-cols-2">
                    {/* Low Stock List */}
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                          <AlertTriangle size={14} className="text-amber-600" />
                          Low Stock Titles ({inventory.lowStockCount ?? 0})
                        </h3>
                        <span className="text-[11px] text-gray-400">
                          Threshold: ≤{inventory.lowStockThreshold ?? 2}
                        </span>
                      </div>

                      <div className="mt-3 space-y-2">
                        {lowStockBooks.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-gray-200 p-4 text-center text-xs text-gray-500">
                            All catalog titles are sufficiently stocked.
                          </div>
                        ) : (
                          lowStockBooks.slice(0, 5).map((book) => (
                            <Link
                              key={book._id}
                              to={`/books/${book._id}`}
                              className="flex items-center justify-between rounded-lg border border-amber-100 bg-amber-50/30 p-2.5 transition hover:bg-amber-50"
                            >
                              <div className="min-w-0 pr-2">
                                <p className="truncate text-xs font-semibold text-[#1F2937]">
                                  {book.title}
                                </p>
                                <p className="truncate text-[11px] text-gray-500">
                                  {book.author}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                {book.availableCopies} left
                              </span>
                            </Link>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Out of Stock List */}
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-rose-800 flex items-center gap-1.5">
                          <XCircle size={14} className="text-rose-600" />
                          Out of Stock ({inventory.outOfStockCount ?? 0})
                        </h3>
                        <span className="text-[11px] text-gray-400">0 copies available</span>
                      </div>

                      <div className="mt-3 space-y-2">
                        {outOfStockBooks.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-gray-200 p-4 text-center text-xs text-gray-500">
                            No titles are completely out of stock.
                          </div>
                        ) : (
                          outOfStockBooks.slice(0, 5).map((book) => (
                            <Link
                              key={book._id}
                              to={`/books/${book._id}`}
                              className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50/30 p-2.5 transition hover:bg-rose-50"
                            >
                              <div className="min-w-0 pr-2">
                                <p className="truncate text-xs font-semibold text-[#1F2937]">
                                  {book.title}
                                </p>
                                <p className="truncate text-[11px] text-gray-500">
                                  {book.author}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                                Out of Stock
                              </span>
                            </Link>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Category Distribution */}
                  {categoryDistribution.length > 0 && (
                    <div className="mt-6 border-t border-gray-100 pt-5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-3">
                        Category Inventory Distribution
                      </h3>
                      <div className="space-y-3">
                        {categoryDistribution.slice(0, 5).map((cat) => {
                          const pct =
                            stockOverview.totalCopies > 0
                              ? Math.round((cat.totalCopies / stockOverview.totalCopies) * 100)
                              : 0;
                          return (
                            <div key={cat.category} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-medium text-[#1F2937]">
                                  {cat.category || "Uncategorized"}
                                </span>
                                <span className="text-gray-500">
                                  {cat.totalCopies} copies ({pct}%)
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                                <div
                                  className="h-full rounded-full bg-amber-400"
                                  style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              </div>

              {/* Right Col: Seat Reservations & Popular Books */}
              <div className="space-y-8">
                {/* 4. SEAT RESERVATION OVERVIEW */}
                <article className="rounded-2xl border border-[#F3E8C8] bg-white p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                        <Armchair size={18} />
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-[#1F2937]">
                          Seat Reservations
                        </h2>
                        <p className="text-xs text-gray-500">
                          Occupancy & reservation trends
                        </p>
                      </div>
                    </div>

                    <Link
                      to="/librarian/seating"
                      className="text-xs font-semibold text-amber-700 hover:text-amber-800"
                    >
                      Layout <ChevronRight size={14} className="inline" />
                    </Link>
                  </div>

                  {/* Seat Stats Grid */}
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-gray-100 bg-stone-50/60 p-3">
                      <span className="text-xs text-gray-500">Active Seats</span>
                      <p className="mt-1 text-xl font-bold text-[#1F2937]">
                        {seats.activeSeats ?? 0}
                      </p>
                      <span className="text-[11px] text-gray-400">
                        of {seats.totalSeats ?? 0} total
                      </span>
                    </div>

                    <div className="rounded-xl border border-gray-100 bg-stone-50/60 p-3">
                      <span className="text-xs text-gray-500">Inactive Seats</span>
                      <p className="mt-1 text-xl font-bold text-gray-500">
                        {seats.inactiveSeats ?? 0}
                      </p>
                      <span className="text-[11px] text-gray-400">maintenance/hidden</span>
                    </div>

                    <div className="rounded-xl border border-gray-100 bg-stone-50/60 p-3">
                      <span className="text-xs text-gray-500">In Progress</span>
                      <p className="mt-1 text-xl font-bold text-amber-600">
                        {seats.activeReservations ?? 0}
                      </p>
                      <span className="text-[11px] text-gray-400">active right now</span>
                    </div>

                    <div className="rounded-xl border border-gray-100 bg-stone-50/60 p-3">
                      <span className="text-xs text-gray-500">Upcoming</span>
                      <p className="mt-1 text-xl font-bold text-sky-600">
                        {seats.upcomingReservations ?? 0}
                      </p>
                      <span className="text-[11px] text-gray-400">future sessions</span>
                    </div>

                    <div className="rounded-xl border border-gray-100 bg-stone-50/60 p-3">
                      <span className="text-xs text-gray-500">Completed</span>
                      <p className="mt-1 text-xl font-bold text-emerald-600">
                        {seats.completedReservations ?? 0}
                      </p>
                      <span className="text-[11px] text-gray-400">past sessions</span>
                    </div>

                    <div className="rounded-xl border border-gray-100 bg-stone-50/60 p-3">
                      <span className="text-xs text-gray-500">Cancelled</span>
                      <p className="mt-1 text-xl font-bold text-rose-600">
                        {seats.cancelledReservations ?? 0}
                      </p>
                      <span className="text-[11px] text-gray-400">
                        of {seats.totalReservations ?? 0} total bookings
                      </span>
                    </div>
                  </div>

                  {/* Top Reserved Seats */}
                  <div className="mt-5 border-t border-gray-100 pt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-2.5">
                      Most Reserved Study Seats
                    </h3>

                    {mostReservedSeats.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-gray-200 p-3 text-center text-xs text-gray-500">
                        No seat reservations recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {mostReservedSeats.map((seat) => (
                          <div
                            key={seat._id}
                            className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50/50 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 font-bold text-amber-900 text-[11px]">
                                {seat.seatNumber}
                              </span>
                              <div>
                                <span className="font-semibold text-[#1F2937]">
                                  Seat {seat.seatNumber}
                                </span>
                                <span className="ml-1.5 text-[11px] text-gray-400 capitalize">
                                  ({seat.type || "regular"})
                                </span>
                              </div>
                            </div>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              {seat.reservationCount} {seat.reservationCount === 1 ? "booking" : "bookings"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </article>

                {/* 5. POPULAR BOOKS & CATEGORIES */}
                <article className="rounded-2xl border border-[#F3E8C8] bg-white p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-gray-100 pb-4">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                      <Sparkles size={18} />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-[#1F2937]">
                        Circulation Highlights
                      </h2>
                      <p className="text-xs text-gray-500">
                        Most borrowed books and top genres
                      </p>
                    </div>
                  </div>

                  {/* Most Borrowed Books */}
                  <div className="mt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-3">
                      Most Borrowed Books
                    </h3>

                    {mostBorrowedBooks.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-gray-200 p-3 text-center text-xs text-gray-500">
                        No circulation history yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {mostBorrowedBooks.slice(0, 4).map((book) => (
                          <Link
                            key={book._id}
                            to={`/books/${book._id}`}
                            className="flex items-center gap-3 rounded-xl border border-gray-100 p-2 transition hover:border-[#F3E8C8] hover:bg-amber-50/40"
                          >
                            <div className="w-10 shrink-0">
                              <BookCover book={book} className="aspect-[3/4] rounded-md shadow-2xs" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-[#1F2937]">
                                {book.title}
                              </p>
                              <p className="truncate text-[11px] text-gray-500">
                                {book.author}
                              </p>
                              <span className="inline-block mt-0.5 text-[10px] font-semibold text-amber-800">
                                {book.borrowCount} {book.borrowCount === 1 ? "borrow" : "borrows"}
                              </span>
                            </div>
                            <ChevronRight size={14} className="text-gray-400" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Popular Categories */}
                  {popularCategories.length > 0 && (
                    <div className="mt-6 border-t border-gray-100 pt-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-2.5">
                        Top Borrowed Categories
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {popularCategories.map((cat) => (
                          <span
                            key={cat.category}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-100 bg-amber-50/70 px-2.5 py-1 text-xs font-medium text-amber-900"
                          >
                            <span>{cat.category || "General"}</span>
                            <span className="rounded-md bg-amber-200/80 px-1 text-[10px] font-bold text-amber-900">
                              {cat.borrowCount}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              </div>
            </div>
          </div>
        )}
      </PageContainer>
    </DashboardLayout>
  );
}

export default LibrarianDashboard;