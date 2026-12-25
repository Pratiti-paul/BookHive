import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  BookCheck,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock3,
  IndianRupee,
  LibraryBig,
  PlusCircle,
  RefreshCw,
  RotateCw,
  Search,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import BookCover from "../../components/dashboard/BookCover";
import {
  EmptyState,
  ErrorState,
  SectionSkeleton,
} from "../../components/dashboard/DashboardState";
import useAuth from "../../hooks/useAuth";
import {
  approveBorrowRequest,
  approveRenewalRequest,
  getAllBorrowRecords,
  getBorrowRequests,
  getOverdueBooks,
  issueBook,
  rejectBorrowRequest,
  rejectRenewalRequest,
  returnBook,
  searchStudentsForIssue,
} from "../../services/borrowService";
import { getBooks, getLibraries } from "../../services/booksService";
import { getUserProfile } from "../../services/authService";

const formatDate = (value) => {
  if (!value) return "Not set";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(value));
  } catch {
    return "Invalid date";
  }
};

const getOverdueDays = (dueDate) => {
  if (!dueDate) return 0;
  const diffMs = Date.now() - new Date(dueDate).getTime();
  if (diffMs <= 0) return 0;
  return Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const TABS = [
  { key: "pending", label: "Pending Requests", icon: Clock3 },
  { key: "renewals", label: "Renewal Requests", icon: RotateCw },
  { key: "active", label: "Active Loans", icon: LibraryBig },
  { key: "overdue", label: "Overdue Loans", icon: AlertTriangle },
  { key: "issue", label: "Walk-in Issue", icon: PlusCircle },
];

export default function BorrowRequests() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  // Active tab
  const [activeTab, setActiveTab] = useState("pending");

  // Library context (librarians are strictly locked to their assigned library by backend)
  const [librarianLibraryId, setLibrarianLibraryId] = useState(() => {
    if (user?.role !== "librarian") return null;
    const raw = user?.library;
    return typeof raw === "object" ? raw?._id || null : raw || null;
  });
  const [libraries, setLibraries] = useState([]);
  const [selectedAdminLibraryId, setSelectedAdminLibraryId] = useState("");

  // Data state
  const [pendingRequests, setPendingRequests] = useState([]);
  const [allBorrows, setAllBorrows] = useState([]);
  const [overdueBorrows, setOverdueBorrows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isUnassigned, setIsUnassigned] = useState(false);
  const hasLoadedRef = useRef(false);

  // List search filter
  const [searchTerm, setSearchTerm] = useState("");

  // Action modal state
  // actionModal: { type: "approve-borrow" | "reject-borrow" | "approve-renewal" | "reject-renewal" | "return-book", borrow: Object }
  const [actionModal, setActionModal] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const actionDialogRef = useRef(null);

  // Walk-in issue state
  const [studentQuery, setStudentQuery] = useState("");
  const [studentResults, setStudentResults] = useState([]);
  const [isSearchingStudents, setIsSearchingStudents] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);

  const [bookQuery, setBookQuery] = useState("");
  const [bookResults, setBookResults] = useState([]);
  const [isSearchingBooks, setIsSearchingBooks] = useState(false);
  const [selectedBook, setSelectedBook] = useState(null);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issueError, setIssueError] = useState("");

  // Resolve assigned library for librarian if missing from cached user object
  useEffect(() => {
    if (user?.role === "librarian" && !librarianLibraryId) {
      getUserProfile()
        .then((res) => {
          const lib = res?.user?.library;
          const id = typeof lib === "object" ? lib?._id : lib;
          if (id) setLibrarianLibraryId(String(id));
        })
        .catch(() => {
          // Handled cleanly by backend 403 unassigned check
        });
    }
  }, [user, librarianLibraryId]);

  // Load libraries dropdown for admin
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

  // Fetch all borrowing views from actual backend endpoints
  const loadBorrowData = useCallback(
    async (isBackground = false) => {
      if (isBackground) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage("");
      setIsUnassigned(false);

      // Never pass a library override for librarians — backend enforces req.user.library
      const scopeParams =
        isAdmin && selectedAdminLibraryId
          ? { library: selectedAdminLibraryId }
          : {};

      try {
        const [reqRes, allRes, overdueRes] = await Promise.all([
          getBorrowRequests({ status: "pending", ...scopeParams }),
          getAllBorrowRecords(scopeParams),
          getOverdueBooks(scopeParams),
        ]);

        setPendingRequests(Array.isArray(reqRes?.requests) ? reqRes.requests : []);
        setAllBorrows(Array.isArray(allRes?.borrows) ? allRes.borrows : []);
        setOverdueBorrows(Array.isArray(overdueRes?.borrows) ? overdueRes.borrows : []);
        hasLoadedRef.current = true;
      } catch (err) {
        const status = err.response?.status;
        const msg =
          err.response?.data?.message ||
          err.message ||
          "Unable to load borrowing records.";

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
    [isAdmin, selectedAdminLibraryId]
  );

  useEffect(() => {
    loadBorrowData(hasLoadedRef.current);
  }, [loadBorrowData]);

  // Derive Renewal Requests, Active Loans, and deduped Overdue Loans from backend payloads
  const renewalRequests = useMemo(
    () =>
      allBorrows.filter(
        (b) => b.status === "borrowed" && b.renewalStatus === "pending"
      ),
    [allBorrows]
  );

  const activeLoans = useMemo(
    () =>
      allBorrows.filter(
        (b) => b.status === "borrowed" || b.status === "overdue"
      ),
    [allBorrows]
  );

  const mergedOverdueLoans = useMemo(() => {
    const map = new Map();
    overdueBorrows.forEach((b) => map.set(b._id, b));
    // Also include any loans explicitly persisted with status "overdue"
    allBorrows.forEach((b) => {
      if (
        b.status === "overdue" ||
        (b.status === "borrowed" && b.dueDate && new Date(b.dueDate) < new Date())
      ) {
        if (!map.has(b._id)) map.set(b._id, b);
      }
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.dueDate || 0) - new Date(b.dueDate || 0)
    );
  }, [overdueBorrows, allBorrows]);

  // Filter rows by local search term
  const matchesSearch = useCallback(
    (borrow) => {
      const q = searchTerm.trim().toLowerCase();
      if (!q) return true;
      return [
        borrow.student?.name,
        borrow.student?.email,
        borrow.book?.title,
        borrow.book?.author,
        borrow.book?.isbn,
        borrow.library?.name,
      ].some((field) => field?.toLowerCase().includes(q));
    },
    [searchTerm]
  );

  const filteredPending = useMemo(
    () => pendingRequests.filter(matchesSearch),
    [pendingRequests, matchesSearch]
  );
  const filteredRenewals = useMemo(
    () => renewalRequests.filter(matchesSearch),
    [renewalRequests, matchesSearch]
  );
  const filteredActive = useMemo(
    () => activeLoans.filter(matchesSearch),
    [activeLoans, matchesSearch]
  );
  const filteredOverdue = useMemo(
    () => mergedOverdueLoans.filter(matchesSearch),
    [mergedOverdueLoans, matchesSearch]
  );

  const tabCounts = {
    pending: pendingRequests.length,
    renewals: renewalRequests.length,
    active: activeLoans.length,
    overdue: mergedOverdueLoans.length,
  };

  // =========================================================================
  // Action Confirmation Dialog Handlers
  // =========================================================================
  const openActionModal = (type, borrow) => {
    setActionModal({ type, borrow });
    setRejectReason("");
    actionDialogRef.current?.showModal();
  };

  const closeActionModal = () => {
    actionDialogRef.current?.close();
    setActionModal(null);
    setRejectReason("");
  };

  const handleConfirmAction = async (e) => {
    e?.preventDefault();
    if (!actionModal?.borrow) return;

    const { type, borrow } = actionModal;
    setIsSubmittingAction(true);

    try {
      if (type === "approve-borrow") {
        const res = await approveBorrowRequest(borrow._id);
        const dueText = res?.borrow?.dueDate
          ? ` Due ${formatDate(res.borrow.dueDate)}.`
          : "";
        toast.success((res?.message || "Borrow request approved.") + dueText);
      } else if (type === "reject-borrow") {
        const res = await rejectBorrowRequest(
          borrow._id,
          rejectReason.trim() || undefined
        );
        toast.success(res?.message || "Borrow request rejected.");
      } else if (type === "approve-renewal") {
        const res = await approveRenewalRequest(borrow._id);
        const newDue = res?.borrow?.dueDate
          ? ` New due date: ${formatDate(res.borrow.dueDate)}.`
          : "";
        toast.success((res?.message || "Renewal approved.") + newDue);
      } else if (type === "reject-renewal") {
        const res = await rejectRenewalRequest(
          borrow._id,
          rejectReason.trim() || undefined
        );
        toast.success(res?.message || "Renewal request rejected.");
      } else if (type === "return-book") {
        const res = await returnBook(borrow._id);
        const fineMsg =
          Number(res?.fine) > 0
            ? ` Overdue fine recorded: ${formatCurrency(res.fine)}.`
            : " Returned on time.";
        toast.success((res?.message || "Book returned successfully.") + fineMsg);
      }

      closeActionModal();
      await loadBorrowData(true);
    } catch (err) {
      const status = err.response?.status;
      const msg =
        err.response?.data?.message || "Action failed. Please try again.";

      if (status === 409) {
        toast.error(
          `${msg} The list has been refreshed to reflect the latest status.`
        );
        closeActionModal();
        await loadBorrowData(true);
      } else {
        toast.error(msg);
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // =========================================================================
  // Walk-in Book Issuance Search & Submit
  // =========================================================================
  const issueLibraryId = isAdmin
    ? selectedAdminLibraryId || undefined
    : librarianLibraryId || undefined;

  const fetchStudents = useCallback(async (query) => {
    setIsSearchingStudents(true);
    try {
      const res = await searchStudentsForIssue({
        search: query.trim() || undefined,
        limit: 15,
      });
      setStudentResults(Array.isArray(res?.students) ? res.students : []);
    } catch (err) {
      toast.error(
        err.response?.data?.message || "Unable to search students right now."
      );
      setStudentResults([]);
    } finally {
      setIsSearchingStudents(false);
    }
  }, []);

  const fetchAvailableBooks = useCallback(
    async (query) => {
      // For librarians, wait until assigned library ID is resolved so list is scoped to their branch
      if (!isAdmin && !issueLibraryId) {
        setBookResults([]);
        return;
      }

      setIsSearchingBooks(true);
      try {
        const res = await getBooks({
          search: query.trim() || undefined,
          status: "available",
          library: issueLibraryId,
          limit: 20,
          sort: "title",
        });
        setBookResults(
          Array.isArray(res?.books)
            ? res.books.filter((b) => b.availableCopies > 0)
            : []
        );
      } catch (err) {
        toast.error(
          err.response?.data?.message || "Unable to search available books."
        );
        setBookResults([]);
      } finally {
        setIsSearchingBooks(false);
      }
    },
    [isAdmin, issueLibraryId]
  );

  // Load initial student & book suggestions when switching to Walk-in Issue tab
  useEffect(() => {
    if (activeTab === "issue" && !isUnassigned) {
      const studentTimer = setTimeout(() => fetchStudents(studentQuery), 250);
      return () => clearTimeout(studentTimer);
    }
  }, [activeTab, isUnassigned, studentQuery, fetchStudents]);

  useEffect(() => {
    if (activeTab === "issue" && !isUnassigned) {
      const bookTimer = setTimeout(() => fetchAvailableBooks(bookQuery), 250);
      return () => clearTimeout(bookTimer);
    }
  }, [activeTab, isUnassigned, bookQuery, fetchAvailableBooks]);

  // Clear selected book when admin switches library
  useEffect(() => {
    if (isAdmin) {
      setSelectedBook(null);
    }
  }, [isAdmin, selectedAdminLibraryId]);

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    setIssueError("");

    if (!selectedStudent) {
      setIssueError("Please select a student before issuing a book.");
      return;
    }
    if (!selectedBook) {
      setIssueError("Please select an available book to issue.");
      return;
    }

    setIsIssuing(true);
    try {
      const payload = {
        studentId: selectedStudent._id,
        bookId: selectedBook._id,
      };
      if (isAdmin && selectedAdminLibraryId) {
        payload.library = selectedAdminLibraryId;
      }

      const res = await issueBook(payload);
      const dueText = res?.borrow?.dueDate
        ? ` Due ${formatDate(res.borrow.dueDate)}.`
        : "";
      toast.success(
        (res?.message || "Book issued successfully.") + dueText
      );

      setSelectedStudent(null);
      setSelectedBook(null);
      setStudentQuery("");
      setBookQuery("");

      await Promise.all([loadBorrowData(true), fetchAvailableBooks("")]);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        "Unable to issue book. Please verify stock and borrowing eligibility.";
      setIssueError(msg);
      toast.error(msg);
    } finally {
      setIsIssuing(false);
    }
  };

  // =========================================================================
  // Dialog Copy Helpers
  // =========================================================================
  const getDialogMeta = () => {
    if (!actionModal) return {};
    switch (actionModal.type) {
      case "approve-borrow":
        return {
          title: "Approve Borrow Request",
          description:
            "Approving this request will reserve one available copy and start a 14-day loan period.",
          confirmLabel: "Approve Request",
          confirmClass: "bg-[#F4B400] hover:bg-[#F59E0B] text-[#1F2937]",
          showReason: false,
        };
      case "reject-borrow":
        return {
          title: "Reject Borrow Request",
          description:
            "Declining this request will notify the student without changing book inventory.",
          confirmLabel: "Reject Request",
          confirmClass: "bg-red-600 hover:bg-red-700 text-white",
          showReason: true,
          reasonLabel: "Rejection Reason (Recommended)",
          reasonPlaceholder: "e.g., Reserved for course syllabus, damaged copy...",
        };
      case "approve-renewal":
        return {
          title: "Approve Loan Renewal",
          description:
            "Approving this renewal extends the current due date by 14 days and uses the loan's one allowed renewal.",
          confirmLabel: "Approve Renewal",
          confirmClass: "bg-[#F4B400] hover:bg-[#F59E0B] text-[#1F2937]",
          showReason: false,
        };
      case "reject-renewal":
        return {
          title: "Reject Renewal Request",
          description:
            "The student will keep their current due date and receive your decision.",
          confirmLabel: "Reject Renewal",
          confirmClass: "bg-red-600 hover:bg-red-700 text-white",
          showReason: true,
          reasonLabel: "Rejection Reason (Optional)",
          reasonPlaceholder: "e.g., Another student has requested this title...",
        };
      case "return-book":
        return {
          title: "Confirm Book Return",
          description:
            "Marking this loan as returned restores one available copy to the catalog. Any overdue fine is calculated automatically by the server upon return.",
          confirmLabel: "Mark as Returned",
          confirmClass: "bg-emerald-600 hover:bg-emerald-700 text-white",
          showReason: false,
        };
      default:
        return {};
    }
  };

  const dialogMeta = getDialogMeta();

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header */}
        <section className="flex flex-col gap-5 border-b border-[#F3E8C8] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                <Building2 size={13} />
                {isAdmin ? "Admin Circulation Hub" : "Librarian Circulation Desk"}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
              Borrow Requests & Circulation
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Review borrow and renewal requests, process book returns, track overdue loans, and issue walk-in checkouts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <div>
                <label htmlFor="borrow-admin-library" className="sr-only">
                  Filter by library
                </label>
                <select
                  id="borrow-admin-library"
                  value={selectedAdminLibraryId}
                  onChange={(e) => setSelectedAdminLibraryId(e.target.value)}
                  className="rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-[#1F2937] shadow-xs focus:border-amber-500 focus:outline-none"
                >
                  <option value="">All Libraries</option>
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
              onClick={() => loadBorrowData(true)}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-xs transition hover:bg-amber-50 disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin text-amber-600" : "text-gray-500"}
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("issue")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-3.5 py-2 text-xs font-semibold text-[#1F2937] shadow-xs transition hover:bg-[#F59E0B]"
            >
              <PlusCircle size={15} />
              Walk-in Issue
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
              Your librarian account is not assigned to any library branch yet. Please contact a system administrator before managing borrow requests or issuing books.
            </p>
          </div>
        )}

        {/* Error State */}
        {!isUnassigned && errorMessage && (
          <div className="mt-8">
            <ErrorState
              message={errorMessage}
              onRetry={() => loadBorrowData(false)}
            />
          </div>
        )}

        {!isUnassigned && !errorMessage && (
          <>
            {/* Tabs Navigation */}
            <nav
              className="mt-6 flex gap-2 overflow-x-auto pb-1"
              aria-label="Borrowing management sections"
            >
              {TABS.map(({ key, label, icon: Icon }) => {
                const isActive = activeTab === key;
                const count = tabCounts[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                      isActive
                        ? "border-[#F4B400] bg-[#F4B400] text-[#1F2937] shadow-xs"
                        : "border-[#F3E8C8] bg-white text-gray-600 hover:bg-amber-50 hover:text-[#1F2937]"
                    }`}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                    {typeof count === "number" && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          isActive
                            ? "bg-[#1F2937]/10 text-[#1F2937]"
                            : key === "overdue" && count > 0
                            ? "bg-rose-100 text-rose-700"
                            : count > 0
                            ? "bg-amber-100 text-amber-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Search Filter Bar for List Tabs */}
            {activeTab !== "issue" && (
              <div className="mt-5">
                <label className="flex max-w-md items-center gap-2.5 rounded-xl border border-[#F3E8C8] bg-white px-3.5 py-2.5 shadow-2xs focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-100">
                  <Search size={16} className="text-amber-700" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter by student, email, book title, author or ISBN..."
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#1F2937] outline-none placeholder:text-gray-400 sm:text-sm"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm("")}
                      className="text-gray-400 hover:text-gray-600"
                      aria-label="Clear filter"
                    >
                      <X size={15} />
                    </button>
                  )}
                </label>
              </div>
            )}

            {/* Loading State */}
            {isLoading && activeTab !== "issue" && (
              <div className="mt-6">
                <SectionSkeleton count={3} className="grid-cols-1" />
              </div>
            )}

            {/* ============================================================= */}
            {/* TAB 1: Pending Borrow Requests                                */}
            {/* ============================================================= */}
            {!isLoading && activeTab === "pending" && (
              <section className="mt-6">
                {filteredPending.length === 0 ? (
                  <EmptyState
                    message={
                      searchTerm
                        ? "No pending borrow requests match your filter."
                        : "You're all caught up — no pending borrow requests right now."
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredPending.map((borrow) => {
                      const avail = borrow.book?.availableCopies ?? 0;
                      const total = borrow.book?.totalCopies ?? 0;
                      const inStock = avail > 0;
                      return (
                        <article
                          key={borrow._id}
                          className="flex flex-col gap-4 rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between"
                        >
                          <div className="flex min-w-0 gap-4">
                            <div className="w-14 shrink-0">
                              <BookCover book={borrow.book} />
                            </div>
                            <div className="min-w-0">
                              <h2 className="truncate text-base font-bold text-[#1F2937]">
                                {borrow.book?.title || "Book unavailable"}
                              </h2>
                              <p className="truncate text-xs text-gray-500">
                                {borrow.book?.author || "Unknown author"}
                                {borrow.book?.isbn ? ` · ISBN ${borrow.book.isbn}` : ""}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
                                <span className="font-semibold text-[#1F2937]">
                                  {borrow.student?.name || "Student"}
                                </span>
                                {borrow.student?.email && (
                                  <span className="text-gray-400">
                                    {borrow.student.email}
                                  </span>
                                )}
                                {isAdmin && borrow.library?.name && (
                                  <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                    {borrow.library.name}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                                <span className="text-gray-500">
                                  Requested {formatDate(borrow.requestDate || borrow.createdAt)}
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    inStock
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-rose-50 text-rose-700"
                                  }`}
                                >
                                  {avail}/{total} copies available
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap gap-2 lg:flex-nowrap">
                            <button
                              type="button"
                              onClick={() => openActionModal("reject-borrow", borrow)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                            >
                              <XCircle size={15} />
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={!inStock}
                              title={
                                !inStock
                                  ? "Cannot approve because no copies are currently available."
                                  : "Approve borrow request"
                              }
                              onClick={() => openActionModal("approve-borrow", borrow)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-semibold text-[#1F2937] shadow-xs transition hover:bg-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <CheckCircle2 size={15} />
                              Approve
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ============================================================= */}
            {/* TAB 2: Pending Renewal Requests                               */}
            {/* ============================================================= */}
            {!isLoading && activeTab === "renewals" && (
              <section className="mt-6">
                {filteredRenewals.length === 0 ? (
                  <EmptyState
                    message={
                      searchTerm
                        ? "No pending renewal requests match your filter."
                        : "No loan renewal requests awaiting review."
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredRenewals.map((borrow) => {
                      const canRenew = (borrow.renewCount || 0) < 1;
                      const isPastDue =
                        borrow.dueDate && new Date(borrow.dueDate) < new Date();
                      return (
                        <article
                          key={borrow._id}
                          className="flex flex-col gap-4 rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between"
                        >
                          <div className="flex min-w-0 gap-4">
                            <div className="w-14 shrink-0">
                              <BookCover book={borrow.book} />
                            </div>
                            <div className="min-w-0">
                              <h2 className="truncate text-base font-bold text-[#1F2937]">
                                {borrow.book?.title || "Book unavailable"}
                              </h2>
                              <p className="truncate text-xs text-gray-500">
                                {borrow.book?.author || "Unknown author"}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
                                <span className="font-semibold text-[#1F2937]">
                                  {borrow.student?.name || "Student"}
                                </span>
                                {borrow.student?.email && (
                                  <span className="text-gray-400">
                                    {borrow.student.email}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                                  Current due: {formatDate(borrow.dueDate)}
                                </span>
                                <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-gray-600">
                                  Renewals used: {borrow.renewCount || 0}/1
                                </span>
                                {isPastDue && (
                                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
                                    Past due date
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap gap-2 lg:flex-nowrap">
                            <button
                              type="button"
                              onClick={() => openActionModal("reject-renewal", borrow)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                            >
                              <XCircle size={15} />
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={!canRenew}
                              title={
                                !canRenew
                                  ? "Maximum renewal limit (1) reached."
                                  : "Extend loan by 14 days"
                              }
                              onClick={() => openActionModal("approve-renewal", borrow)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-semibold text-[#1F2937] shadow-xs transition hover:bg-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <RotateCw size={15} />
                              Approve (+14 days)
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ============================================================= */}
            {/* TAB 3: Active Loans & Returns                                 */}
            {/* ============================================================= */}
            {!isLoading && activeTab === "active" && (
              <section className="mt-6">
                {filteredActive.length === 0 ? (
                  <EmptyState
                    message={
                      searchTerm
                        ? "No active loans match your filter."
                        : "There are no active book loans right now."
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredActive.map((borrow) => {
                      const overdueDays = getOverdueDays(borrow.dueDate);
                      const isOverdue =
                        borrow.status === "overdue" || overdueDays > 0;
                      return (
                        <article
                          key={borrow._id}
                          className={`flex flex-col gap-4 rounded-2xl border bg-white p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between ${
                            isOverdue ? "border-rose-200" : "border-[#F3E8C8]"
                          }`}
                        >
                          <div className="flex min-w-0 gap-4">
                            <div className="w-14 shrink-0">
                              <BookCover book={borrow.book} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="truncate text-base font-bold text-[#1F2937]">
                                  {borrow.book?.title || "Book unavailable"}
                                </h2>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    isOverdue
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-emerald-50 text-emerald-700"
                                  }`}
                                >
                                  {isOverdue
                                    ? `Overdue (${overdueDays}d)`
                                    : "Active Loan"}
                                </span>
                                {borrow.renewalStatus === "pending" && (
                                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                    Renewal Pending
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-xs text-gray-500">
                                {borrow.book?.author || "Unknown author"}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
                                <span className="font-semibold text-[#1F2937]">
                                  {borrow.student?.name || "Student"}
                                </span>
                                {borrow.student?.email && (
                                  <span className="text-gray-400">
                                    {borrow.student.email}
                                  </span>
                                )}
                                {isAdmin && borrow.library?.name && (
                                  <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                    {borrow.library.name}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                                <span>Issued: {formatDate(borrow.issueDate)}</span>
                                <span>Due: {formatDate(borrow.dueDate)}</span>
                                <span className="inline-flex items-center gap-0.5">
                                  Fine:{" "}
                                  {Number(borrow.fine) > 0 ? (
                                    <strong className="text-rose-700">
                                      {formatCurrency(borrow.fine)}
                                    </strong>
                                  ) : isOverdue ? (
                                    <span className="text-amber-700">
                                      Calculated on return
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center">
                                      <IndianRupee size={11} />0
                                    </span>
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openActionModal("return-book", borrow)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                            >
                              <BookCheck size={15} />
                              Return Book
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ============================================================= */}
            {/* TAB 4: Overdue Loans                                          */}
            {/* ============================================================= */}
            {!isLoading && activeTab === "overdue" && (
              <section className="mt-6">
                {filteredOverdue.length === 0 ? (
                  <EmptyState
                    message={
                      searchTerm
                        ? "No overdue loans match your filter."
                        : "Great news — there are currently no overdue books."
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredOverdue.map((borrow) => {
                      const overdueDays = getOverdueDays(borrow.dueDate);
                      return (
                        <article
                          key={borrow._id}
                          className="flex flex-col gap-4 rounded-2xl border border-rose-200 bg-rose-50/20 p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between"
                        >
                          <div className="flex min-w-0 gap-4">
                            <div className="w-14 shrink-0">
                              <BookCover book={borrow.book} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="truncate text-base font-bold text-[#1F2937]">
                                  {borrow.book?.title || "Book unavailable"}
                                </h2>
                                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                  {overdueDays} {overdueDays === 1 ? "day" : "days"} overdue
                                </span>
                              </div>
                              <p className="truncate text-xs text-gray-500">
                                {borrow.book?.author || "Unknown author"}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
                                <span className="font-semibold text-[#1F2937]">
                                  {borrow.student?.name || "Student"}
                                </span>
                                {borrow.student?.email && (
                                  <span className="text-gray-500">
                                    {borrow.student.email}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-600">
                                <span>Due date: <strong>{formatDate(borrow.dueDate)}</strong></span>
                                <span>
                                  Fine:{" "}
                                  {Number(borrow.fine) > 0 ? (
                                    <strong className="text-rose-700">
                                      {formatCurrency(borrow.fine)}
                                    </strong>
                                  ) : (
                                    <span className="text-amber-800">
                                      Calculated automatically on return
                                    </span>
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => openActionModal("return-book", borrow)}
                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                          >
                            <BookCheck size={15} />
                            Process Return
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ============================================================= */}
            {/* TAB 5: Walk-in Book Issuance                                  */}
            {/* ============================================================= */}
            {activeTab === "issue" && (
              <section className="mt-6">
                <form
                  onSubmit={handleIssueSubmit}
                  className="rounded-2xl border border-[#F3E8C8] bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="border-b border-gray-100 pb-4">
                    <h2 className="text-lg font-bold text-[#1F2937]">
                      Walk-in Book Issuance
                    </h2>
                    <p className="mt-1 text-xs text-gray-500">
                      Issue an available book from your assigned library directly to a registered student. A 14-day loan period starts immediately.
                    </p>
                  </div>

                  {issueError && (
                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                      <AlertTriangle size={16} className="shrink-0 text-red-600" />
                      <span>{issueError}</span>
                    </div>
                  )}

                  <div className="mt-6 grid gap-6 lg:grid-cols-2">
                    {/* Step 1: Select Student */}
                    <div className="space-y-3">
                      <label className="flex items-center gap-2 text-sm font-bold text-[#1F2937]">
                        <UserCheck size={17} className="text-amber-700" />
                        1. Select Student
                      </label>

                      <div className="flex items-center gap-2 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] px-3 py-2">
                        <Search size={15} className="text-amber-700" />
                        <input
                          type="search"
                          value={studentQuery}
                          onChange={(e) => setStudentQuery(e.target.value)}
                          placeholder="Search student by name or email..."
                          className="min-w-0 flex-1 bg-transparent text-xs text-[#1F2937] outline-none placeholder:text-gray-400 sm:text-sm"
                        />
                      </div>

                      {selectedStudent && (
                        <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs">
                          <div>
                            <p className="font-bold text-[#1F2937]">
                              {selectedStudent.name}
                            </p>
                            <p className="text-gray-600">{selectedStudent.email}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedStudent(null)}
                            className="rounded-lg p-1 text-gray-500 hover:bg-amber-100"
                            aria-label="Clear selected student"
                          >
                            <X size={15} />
                          </button>
                        </div>
                      )}

                      <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-gray-100 p-2">
                        {isSearchingStudents ? (
                          <p className="py-6 text-center text-xs text-gray-500">
                            Searching students…
                          </p>
                        ) : studentResults.length === 0 ? (
                          <p className="py-6 text-center text-xs text-gray-500">
                            No matching students found.
                          </p>
                        ) : (
                          studentResults.map((student) => {
                            const isSelected = selectedStudent?._id === student._id;
                            return (
                              <button
                                key={student._id}
                                type="button"
                                onClick={() => {
                                  setSelectedStudent(student);
                                  setIssueError("");
                                }}
                                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                                  isSelected
                                    ? "border-[#F4B400] bg-amber-50"
                                    : "border-transparent hover:border-[#F3E8C8] hover:bg-amber-50/40"
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#1F2937]">
                                    {student.name}
                                  </p>
                                  <p className="truncate text-gray-500">
                                    {student.email}
                                  </p>
                                </div>
                                {isSelected && (
                                  <CheckCircle2 size={16} className="shrink-0 text-amber-700" />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Step 2: Select Available Book */}
                    <div className="space-y-3">
                      <label className="flex items-center gap-2 text-sm font-bold text-[#1F2937]">
                        <BookOpen size={17} className="text-amber-700" />
                        2. Select Available Book
                      </label>

                      <div className="flex items-center gap-2 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] px-3 py-2">
                        <Search size={15} className="text-amber-700" />
                        <input
                          type="search"
                          value={bookQuery}
                          onChange={(e) => setBookQuery(e.target.value)}
                          placeholder="Search available books by title or author..."
                          className="min-w-0 flex-1 bg-transparent text-xs text-[#1F2937] outline-none placeholder:text-gray-400 sm:text-sm"
                        />
                      </div>

                      {selectedBook && (
                        <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#1F2937]">
                              {selectedBook.title}
                            </p>
                            <p className="truncate text-gray-600">
                              {selectedBook.author} · {selectedBook.availableCopies}/
                              {selectedBook.totalCopies} available
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedBook(null)}
                            className="rounded-lg p-1 text-gray-500 hover:bg-amber-100"
                            aria-label="Clear selected book"
                          >
                            <X size={15} />
                          </button>
                        </div>
                      )}

                      <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-gray-100 p-2">
                        {isSearchingBooks ? (
                          <p className="py-6 text-center text-xs text-gray-500">
                            Searching available books…
                          </p>
                        ) : bookResults.length === 0 ? (
                          <p className="py-6 text-center text-xs text-gray-500">
                            No available books found in this library.
                          </p>
                        ) : (
                          bookResults.map((book) => {
                            const isSelected = selectedBook?._id === book._id;
                            return (
                              <button
                                key={book._id}
                                type="button"
                                onClick={() => {
                                  setSelectedBook(book);
                                  setIssueError("");
                                }}
                                className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition ${
                                  isSelected
                                    ? "border-[#F4B400] bg-amber-50"
                                    : "border-transparent hover:border-[#F3E8C8] hover:bg-amber-50/40"
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#1F2937]">
                                    {book.title}
                                  </p>
                                  <p className="truncate text-gray-500">
                                    {book.author}
                                    {isAdmin && book.library?.name
                                      ? ` · ${book.library.name}`
                                      : ""}
                                  </p>
                                </div>
                                <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                  {book.availableCopies} avail
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Submit Bar */}
                  <div className="mt-6 flex flex-col gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-gray-500">
                      {selectedStudent && selectedBook
                        ? `Ready to issue "${selectedBook.title}" to ${selectedStudent.name}.`
                        : "Select both a student and an available book to issue."}
                    </p>
                    <button
                      type="submit"
                      disabled={isIssuing || !selectedStudent || !selectedBook}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F4B400] px-5 py-2.5 text-sm font-semibold text-[#1F2937] shadow-sm transition hover:bg-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isIssuing ? (
                        <>
                          <RefreshCw size={15} className="animate-spin" />
                          Issuing…
                        </>
                      ) : (
                        <>
                          <BookCheck size={16} />
                          Issue Book
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </>
        )}

        {/* Confirmation / Reason Dialog */}
        <dialog
          ref={actionDialogRef}
          aria-labelledby="borrow-action-dialog-title"
          className="fixed inset-0 z-50 m-auto w-full max-w-md rounded-2xl border border-[#F3E8C8] bg-white p-6 shadow-2xl backdrop:bg-gray-900/40"
        >
          {actionModal && (
            <form onSubmit={handleConfirmAction}>
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h2
                  id="borrow-action-dialog-title"
                  className="text-lg font-bold text-[#1F2937]"
                >
                  {dialogMeta.title}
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
                {dialogMeta.description}
              </p>

              <div className="mt-4 space-y-1.5 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3.5 text-xs text-gray-700">
                <p>
                  <span className="text-gray-500">Book:</span>{" "}
                  <strong>{actionModal.borrow.book?.title || "Book"}</strong>
                </p>
                <p>
                  <span className="text-gray-500">Student:</span>{" "}
                  <strong>{actionModal.borrow.student?.name || "Student"}</strong>
                </p>
                {actionModal.borrow.dueDate && (
                  <p>
                    <span className="text-gray-500">Current Due Date:</span>{" "}
                    <strong>{formatDate(actionModal.borrow.dueDate)}</strong>
                  </p>
                )}
              </div>

              {dialogMeta.showReason && (
                <div className="mt-4">
                  <label
                    htmlFor="action-reject-reason"
                    className="block text-xs font-semibold text-gray-700"
                  >
                    {dialogMeta.reasonLabel}
                  </label>
                  <textarea
                    id="action-reject-reason"
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder={dialogMeta.reasonPlaceholder}
                    className="mt-1.5 w-full rounded-xl border border-[#F3E8C8] bg-white p-3 text-xs text-[#1F2937] outline-none placeholder:text-gray-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  />
                </div>
              )}

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeActionModal}
                  disabled={isSubmittingAction}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAction}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition disabled:opacity-50 ${dialogMeta.confirmClass}`}
                >
                  {isSubmittingAction && (
                    <RefreshCw size={14} className="animate-spin" />
                  )}
                  {dialogMeta.confirmLabel}
                </button>
              </div>
            </form>
          )}
        </dialog>
      </PageContainer>
    </DashboardLayout>
  );
}
