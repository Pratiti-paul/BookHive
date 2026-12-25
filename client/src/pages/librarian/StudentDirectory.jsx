import { useState, useEffect, useCallback, useRef } from "react";
import {
  AlertTriangle,
  Armchair,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  IndianRupee,
  LibraryBig,
  Mail,
  RefreshCw,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import StatCard from "../../components/dashboard/StatCard";
import BookCover from "../../components/dashboard/BookCover";
import {
  EmptyState,
  ErrorState,
  SectionSkeleton,
} from "../../components/dashboard/DashboardState";
import useAuth from "../../hooks/useAuth";
import {
  getLibraryStudentDetails,
  getLibraryStudents,
} from "../../services/librarianStudentService";
import { getLibraries } from "../../services/booksService";

const BORROW_FILTERS = [
  { value: "all", label: "All Students" },
  { value: "active", label: "With Active Loans" },
  { value: "overdue", label: "With Overdue Loans" },
  { value: "pending", label: "With Pending Requests" },
  { value: "returned", label: "Has Borrow History" },
  { value: "none", label: "No Borrows Yet" },
];

const formatDate = (value) => {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(value));
  } catch {
    return "—";
  }
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "S";

function StudentAvatar({ student, size = "md" }) {
  const [imgError, setImgError] = useState(false);
  const dim = size === "lg" ? "h-14 w-14 text-lg" : "h-10 w-10 text-xs";

  if (student?.profileImage && !imgError) {
    return (
      <img
        src={student.profileImage}
        alt={student.name || "Student"}
        onError={() => setImgError(true)}
        className={`${dim} shrink-0 rounded-full object-cover border border-[#F3E8C8]`}
      />
    );
  }

  return (
    <span
      className={`${dim} flex shrink-0 items-center justify-center rounded-full bg-amber-100 font-bold text-amber-800`}
    >
      {student?.name ? getInitials(student.name) : <User size={16} />}
    </span>
  );
}

export default function StudentDirectory() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  // Directory state
  const [students, setStudents] = useState([]);
  const [summary, setSummary] = useState({
    totalStudents: 0,
    studentsWithActiveLoans: 0,
    studentsWithOverdue: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isUnassigned, setIsUnassigned] = useState(false);
  const hasLoadedRef = useRef(false);

  // Filters
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [borrowStatus, setBorrowStatus] = useState("all");
  const [page, setPage] = useState(1);

  // Admin library switcher
  const [libraries, setLibraries] = useState([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState("");

  // Student Detail Modal state
  const [detailData, setDetailData] = useState(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailTab, setDetailTab] = useState("current");
  const detailDialogRef = useRef(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load libraries for admin selector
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

  // Fetch directory data
  const loadStudents = useCallback(
    async (isBackground = false) => {
      if (isBackground) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage("");
      setIsUnassigned(false);

      try {
        const res = await getLibraryStudents({
          search: debouncedSearch || undefined,
          borrowStatus,
          page,
          limit: 12,
          // Never send a libraryId override for librarians — backend enforces req.user.library
          libraryId: isAdmin && selectedLibraryId ? selectedLibraryId : undefined,
        });

        if (res?.success && res?.data) {
          setStudents(Array.isArray(res.data.students) ? res.data.students : []);
          setSummary(
            res.data.summary || {
              totalStudents: 0,
              studentsWithActiveLoans: 0,
              studentsWithOverdue: 0,
            }
          );
          setPagination(
            res.data.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 }
          );
          hasLoadedRef.current = true;
        } else {
          setErrorMessage("Unable to load student directory.");
        }
      } catch (err) {
        const status = err.response?.status;
        const msg =
          err.response?.data?.message ||
          err.message ||
          "Failed to load student directory.";

        if (status === 403 && msg.toLowerCase().includes("no library assigned")) {
          setIsUnassigned(true);
        } else {
          setErrorMessage(msg);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [debouncedSearch, borrowStatus, page, isAdmin, selectedLibraryId]
  );

  useEffect(() => {
    loadStudents(hasLoadedRef.current);
  }, [loadStudents]);

  // Open Student Details dialog
  const handleOpenStudentDetails = async (student) => {
    setDetailData({ student, borrowingStats: student.borrowingStats });
    setDetailError("");
    setDetailTab("current");
    setIsDetailLoading(true);
    detailDialogRef.current?.showModal();

    try {
      const res = await getLibraryStudentDetails(student._id, {
        libraryId: isAdmin && selectedLibraryId ? selectedLibraryId : undefined,
      });
      if (res?.success && res?.data) {
        setDetailData(res.data);
      } else {
        setDetailError("Unable to load student borrowing details.");
      }
    } catch (err) {
      setDetailError(
        err.response?.data?.message || "Failed to load student details."
      );
    } finally {
      setIsDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    detailDialogRef.current?.close();
    setDetailData(null);
    setDetailError("");
  };

  const hasFilters = Boolean(searchInput.trim() || borrowStatus !== "all");

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setBorrowStatus("all");
    setPage(1);
  };

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header */}
        <section className="flex flex-col gap-5 border-b border-[#F3E8C8] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              <Building2 size={13} />
              {isAdmin ? "Admin Student Directory" : "Librarian Student Directory"}
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
              Library Student Directory
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              {isAdmin
                ? "View registered students across BookHive and inspect borrowing activity globally or per library."
                : "View students who have borrowed books or reserved study seats at your assigned library."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <div>
                <label htmlFor="students-admin-library" className="sr-only">
                  Filter by library
                </label>
                <select
                  id="students-admin-library"
                  value={selectedLibraryId}
                  onChange={(e) => {
                    setSelectedLibraryId(e.target.value);
                    setPage(1);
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
              onClick={() => loadStudents(true)}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-xs transition hover:bg-amber-50 disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin text-amber-600" : "text-gray-500"}
              />
              Refresh
            </button>
          </div>
        </section>

        {/* Unassigned Librarian State */}
        {isUnassigned && (
          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-center">
            <Building2 className="mx-auto text-amber-600" size={32} />
            <h2 className="mt-3 text-lg font-bold text-amber-900">
              No Library Assigned
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-amber-800">
              Your librarian account is not assigned to a library branch yet. Please contact a system administrator to access your library&apos;s student directory.
            </p>
          </div>
        )}

        {/* Error State */}
        {!isUnassigned && errorMessage && (
          <div className="mt-8">
            <ErrorState message={errorMessage} onRetry={() => loadStudents(false)} />
          </div>
        )}

        {!isUnassigned && !errorMessage && (
          <>
            {/* Summary Cards */}
            <section className="mt-6" aria-label="Directory summary">
              {isLoading ? (
                <SectionSkeleton count={3} className="sm:grid-cols-3" />
              ) : (
                <div className="grid gap-4 sm:grid-cols-3">
                  <StatCard
                    icon={Users}
                    label="Directory Students"
                    value={summary.totalStudents}
                    detail={
                      isAdmin && !selectedLibraryId
                        ? "Registered across BookHive"
                        : "Associated with this library"
                    }
                  />
                  <StatCard
                    icon={LibraryBig}
                    label="With Active Loans"
                    value={summary.studentsWithActiveLoans}
                    detail="Currently holding checked-out books"
                  />
                  <StatCard
                    icon={AlertTriangle}
                    label="With Overdue Books"
                    value={summary.studentsWithOverdue}
                    detail={
                      summary.studentsWithOverdue > 0
                        ? "Follow-up recommended"
                        : "All active loans on schedule"
                    }
                  />
                </div>
              )}
            </section>

            {/* Search & Filters */}
            <section className="mt-6 rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-2xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <label className="flex flex-1 items-center gap-2.5 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] px-3.5 py-2.5 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-100">
                  <Search size={16} className="text-amber-700" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search students by name or email..."
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#1F2937] outline-none placeholder:text-gray-400 sm:text-sm"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput("")}
                      className="text-gray-400 hover:text-gray-600"
                      aria-label="Clear search"
                    >
                      <X size={15} />
                    </button>
                  )}
                </label>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Filter by borrowing status"
                    value={borrowStatus}
                    onChange={(e) => {
                      setBorrowStatus(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-xl border border-[#F3E8C8] bg-white px-3 py-2.5 text-xs font-medium text-gray-700 outline-none focus:border-amber-400"
                  >
                    {BORROW_FILTERS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {hasFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="rounded-xl border border-[#F3E8C8] px-3 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Student Directory List */}
            <section className="mt-6">
              {isLoading ? (
                <SectionSkeleton count={6} className="sm:grid-cols-2 lg:grid-cols-3" />
              ) : students.length === 0 ? (
                <EmptyState
                  message={
                    hasFilters
                      ? "No students match your current search or borrowing filter."
                      : isAdmin && !selectedLibraryId
                      ? "No students are registered yet."
                      : "No students have borrowed books or booked seats at this library yet."
                  }
                />
              ) : (
                <>
                  <div className="overflow-hidden rounded-2xl border border-[#F3E8C8] bg-white shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-xs">
                        <thead className="border-b border-[#F3E8C8] bg-[#FFFDF7] text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                          <tr>
                            <th scope="col" className="px-4 py-3.5">Student</th>
                            <th scope="col" className="px-4 py-3.5">Loans</th>
                            <th scope="col" className="px-4 py-3.5">Status Flags</th>
                            <th scope="col" className="px-4 py-3.5">Fines & Seats</th>
                            <th scope="col" className="px-4 py-3.5">Last Activity</th>
                            <th scope="col" className="px-4 py-3.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {students.map((student) => {
                            const st = student.borrowingStats || {};
                            return (
                              <tr
                                key={student._id}
                                className="transition hover:bg-amber-50/30"
                              >
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-3">
                                    <StudentAvatar student={student} />
                                    <div className="min-w-0">
                                      <p className="truncate font-semibold text-[#1F2937]">
                                        {student.name}
                                      </p>
                                      <p className="truncate text-[11px] text-gray-500">
                                        {student.email}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-gray-700">
                                  <p className="font-semibold text-[#1F2937]">
                                    {st.totalBorrows ?? 0} total
                                  </p>
                                  <p className="text-[11px] text-gray-500">
                                    {st.returnedBooks ?? 0} returned
                                  </p>
                                </td>
                                <td className="px-4 py-3.5">
                                  <div className="flex flex-wrap gap-1.5">
                                    {st.activeLoans > 0 && (
                                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                        {st.activeLoans} active
                                      </span>
                                    )}
                                    {st.overdueLoans > 0 && (
                                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                        {st.overdueLoans} overdue
                                      </span>
                                    )}
                                    {st.pendingRequests > 0 && (
                                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                        {st.pendingRequests} pending
                                      </span>
                                    )}
                                    {!st.activeLoans &&
                                      !st.overdueLoans &&
                                      !st.pendingRequests && (
                                        <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-medium text-gray-500">
                                          No open loans
                                        </span>
                                      )}
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-gray-600">
                                  <p className="inline-flex items-center gap-1 font-medium">
                                    <IndianRupee size={12} className="text-amber-700" />
                                    {Number(st.totalFines || 0)}
                                  </p>
                                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500">
                                    <Armchair size={12} />
                                    {st.seatBookingsCount ?? 0} seat{" "}
                                    {st.seatBookingsCount === 1 ? "booking" : "bookings"}
                                  </p>
                                </td>
                                <td className="px-4 py-3.5 text-gray-600">
                                  {formatDate(st.lastActivityAt)}
                                </td>
                                <td className="px-4 py-3.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenStudentDetails(student)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3E8C8] bg-white px-3 py-1.5 font-semibold text-amber-800 transition hover:bg-amber-50"
                                  >
                                    <Eye size={13} />
                                    Details
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Pagination */}
                  {pagination.totalPages > 1 && (
                    <nav
                      className="mt-6 flex items-center justify-between text-xs text-gray-600"
                      aria-label="Student directory pagination"
                    >
                      <span>
                        Showing page <strong>{pagination.page}</strong> of{" "}
                        <strong>{pagination.totalPages}</strong> ({pagination.total}{" "}
                        {pagination.total === 1 ? "student" : "students"})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={pagination.page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-[#F3E8C8] bg-white p-2 hover:bg-amber-50 disabled:opacity-40"
                          aria-label="Previous page"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={pagination.page >= pagination.totalPages}
                          onClick={() =>
                            setPage((p) => Math.min(pagination.totalPages, p + 1))
                          }
                          className="rounded-lg border border-[#F3E8C8] bg-white p-2 hover:bg-amber-50 disabled:opacity-40"
                          aria-label="Next page"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </nav>
                  )}
                </>
              )}
            </section>
          </>
        )}

        {/* Student Details Dialog */}
        <dialog
          ref={detailDialogRef}
          aria-labelledby="student-detail-title"
          className="fixed inset-0 z-50 m-auto max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#F3E8C8] bg-white p-6 shadow-2xl backdrop:bg-gray-900/40"
        >
          {detailData?.student && (
            <div>
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
                <div className="flex items-center gap-3.5">
                  <StudentAvatar student={detailData.student} size="lg" />
                  <div>
                    <h2
                      id="student-detail-title"
                      className="text-lg font-bold text-[#1F2937]"
                    >
                      {detailData.student.name}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500">
                      <Mail size={13} className="text-amber-700" />
                      {detailData.student.email}
                    </p>
                    {detailData.student.createdAt && (
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        Member since {formatDate(detailData.student.createdAt)}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDetailModal}
                  className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  aria-label="Close dialog"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Scoped Stats Pills */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3 text-center">
                  <p className="text-lg font-bold text-[#1F2937]">
                    {detailData.borrowingStats?.totalBorrows ?? 0}
                  </p>
                  <p className="text-[11px] text-gray-500">Total Borrows</p>
                </div>
                <div className="rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3 text-center">
                  <p className="text-lg font-bold text-emerald-700">
                    {detailData.borrowingStats?.activeLoans ?? 0}
                  </p>
                  <p className="text-[11px] text-gray-500">Active Loans</p>
                </div>
                <div className="rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3 text-center">
                  <p className="text-lg font-bold text-rose-600">
                    {detailData.borrowingStats?.overdueLoans ?? 0}
                  </p>
                  <p className="text-[11px] text-gray-500">Overdue</p>
                </div>
                <div className="rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3 text-center">
                  <p className="text-lg font-bold text-amber-800">
                    {formatCurrency(detailData.borrowingStats?.totalFines ?? 0)}
                  </p>
                  <p className="text-[11px] text-gray-500">Recorded Fines</p>
                </div>
              </div>

              {isDetailLoading ? (
                <div className="mt-6">
                  <SectionSkeleton count={2} className="grid-cols-1" />
                </div>
              ) : detailError ? (
                <div className="mt-6">
                  <ErrorState
                    message={detailError}
                    onRetry={() => handleOpenStudentDetails(detailData.student)}
                  />
                </div>
              ) : (
                <div className="mt-5">
                  {/* Detail Tabs */}
                  <div className="flex flex-wrap gap-2 border-b border-gray-100 pb-3 text-xs font-semibold">
                    {[
                      ["current", `Current Loans (${detailData.currentLoans?.length || 0})`],
                      ["overdue", `Overdue (${detailData.overdueLoans?.length || 0})`],
                      ["pending", `Pending (${detailData.pendingRequests?.length || 0})`],
                      ["history", `History (${detailData.borrowingHistory?.length || 0})`],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDetailTab(key)}
                        className={`rounded-lg px-3 py-1.5 transition ${
                          detailTab === key
                            ? "bg-[#F4B400] text-[#1F2937]"
                            : "bg-gray-100 text-gray-600 hover:bg-amber-50"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Detail Records */}
                  <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto pr-1">
                    {(() => {
                      const listMap = {
                        current: detailData.currentLoans || [],
                        overdue: detailData.overdueLoans || [],
                        pending: detailData.pendingRequests || [],
                        history: detailData.borrowingHistory || [],
                      };
                      const rows = listMap[detailTab] || [];

                      if (rows.length === 0) {
                        return (
                          <div className="rounded-xl border border-dashed border-[#F3E8C8] p-6 text-center text-xs text-gray-500">
                            <BookOpen className="mx-auto mb-2 text-amber-600" size={20} />
                            No records in this section for this library scope.
                          </div>
                        );
                      }

                      return rows.map((borrow) => {
                        const isOverdue =
                          borrow.status === "overdue" ||
                          (borrow.status === "borrowed" &&
                            borrow.dueDate &&
                            new Date(borrow.dueDate) < new Date());
                        return (
                          <div
                            key={borrow._id}
                            className="flex items-center gap-3 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3 text-xs"
                          >
                            <div className="w-10 shrink-0">
                              <BookCover book={borrow.book} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-[#1F2937]">
                                {borrow.book?.title || "Book unavailable"}
                              </p>
                              <p className="truncate text-[11px] text-gray-500">
                                {borrow.book?.author || "Unknown author"}
                                {isAdmin && borrow.library?.name
                                  ? ` · ${borrow.library.name}`
                                  : ""}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                                {borrow.dueDate && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock3 size={11} />
                                    Due {formatDate(borrow.dueDate)}
                                  </span>
                                )}
                                {borrow.returnDate && (
                                  <span>Returned {formatDate(borrow.returnDate)}</span>
                                )}
                                {Number(borrow.fine) > 0 && (
                                  <strong className="text-rose-700">
                                    Fine: {formatCurrency(borrow.fine)}
                                  </strong>
                                )}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                                isOverdue
                                  ? "bg-rose-100 text-rose-700"
                                  : borrow.status === "returned"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : borrow.status === "pending"
                                  ? "bg-amber-100 text-amber-800"
                                  : borrow.status === "rejected"
                                  ? "bg-gray-100 text-gray-600"
                                  : "bg-sky-50 text-sky-700"
                              }`}
                            >
                              {isOverdue ? "overdue" : borrow.status}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}

              <div className="mt-5 flex justify-end border-t border-gray-100 pt-4">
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
      </PageContainer>
    </DashboardLayout>
  );
}
