import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  BookCheck,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageIcon,
  Layers,
  LibraryBig,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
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
import { getUserProfile } from "../../services/authService";
import { getLibrarianDashboardAnalytics } from "../../services/analyticsService";
import {
  createBook,
  deleteBook,
  getBooks,
  getLibraries,
  updateBook,
} from "../../services/booksService";

const PAGE_LIMIT = 12;

const SORT_OPTIONS = [
  { value: "-createdAt", label: "Newest Added" },
  { value: "createdAt", label: "Oldest Added" },
  { value: "title", label: "Title A–Z" },
  { value: "-title", label: "Title Z–A" },
  { value: "author", label: "Author A–Z" },
  { value: "-availableCopies", label: "Most Available" },
  { value: "availableCopies", label: "Least Available" },
  { value: "-totalCopies", label: "Most Total Copies" },
];

const AVAILABILITY_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "available", label: "Available" },
  { value: "unavailable", label: "Unavailable / Out of Stock" },
];

const EMPTY_FORM = {
  title: "",
  author: "",
  isbn: "",
  category: "",
  description: "",
  publisher: "",
  language: "English",
  publishedYear: "",
  coverImage: "",
  totalCopies: "1",
  availableCopies: "",
  status: "available",
  library: "",
};

const extractLibraryId = (lib) => {
  if (!lib) return "";
  if (typeof lib === "string") return lib;
  return lib._id || lib.id || "";
};

const isValidHttpUrl = (value) => {
  if (!value || !value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

function CoverPreview({ url, title }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || !url.trim() || !isValidHttpUrl(url) || failed) {
    return (
      <div className="flex h-24 w-16 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[#F3E8C8] bg-[#FFFDF7] text-gray-400">
        <ImageIcon size={18} />
        <span className="mt-1 text-[10px] font-medium">
          {failed ? "Invalid" : "Preview"}
        </span>
      </div>
    );
  }

  return (
    <img
      src={url.trim()}
      alt={title ? `Preview for ${title}` : "Cover preview"}
      onError={() => setFailed(true)}
      className="h-24 w-16 shrink-0 rounded-lg border border-[#F3E8C8] object-cover"
    />
  );
}

function StatusBadge({ book }) {
  const available = Number(book?.availableCopies ?? 0);
  if (available === 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
        Out of stock
      </span>
    );
  }
  if (book?.status === "unavailable") {
    return (
      <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700 ring-1 ring-gray-200">
        Unavailable
      </span>
    );
  }
  if (available <= 2) {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
        Low stock
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
      Available
    </span>
  );
}

function BookFormFields({
  form,
  onChange,
  errors,
  categories,
  isAdmin,
  libraries,
  isEdit,
  originalBorrowed,
}) {
  const currentMaxYear = new Date().getFullYear() + 1;
  const availablePreview =
    form.availableCopies === "" ? form.totalCopies : form.availableCopies;

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-library`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Library <span className="text-rose-600">*</span>
          </label>
          <select
            id={`${isEdit ? "edit" : "create"}-book-library`}
            value={form.library}
            onChange={(e) => onChange("library", e.target.value)}
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] focus:border-amber-500 focus:outline-none"
          >
            <option value="">Select a library...</option>
            {libraries.map((lib) => (
              <option key={lib._id} value={lib._id}>
                {lib.name} {lib.city ? `— ${lib.city}` : ""}
              </option>
            ))}
          </select>
          {errors.library && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.library}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-title`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Title <span className="text-rose-600">*</span>
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-title`}
            type="text"
            value={form.title}
            onChange={(e) => onChange("title", e.target.value)}
            placeholder="e.g., Clean Code"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
          {errors.title && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.title}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-author`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Author <span className="text-rose-600">*</span>
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-author`}
            type="text"
            value={form.author}
            onChange={(e) => onChange("author", e.target.value)}
            placeholder="e.g., Robert C. Martin"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
          {errors.author && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.author}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-isbn`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            ISBN <span className="text-rose-600">*</span>
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-isbn`}
            type="text"
            value={form.isbn}
            onChange={(e) => onChange("isbn", e.target.value)}
            placeholder="e.g., 978-0132350884"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
          {errors.isbn && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.isbn}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-category`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Category <span className="text-rose-600">*</span>
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-category`}
            type="text"
            list={`${isEdit ? "edit" : "create"}-category-options`}
            value={form.category}
            onChange={(e) => onChange("category", e.target.value)}
            placeholder="e.g., Computer Science"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
          <datalist id={`${isEdit ? "edit" : "create"}-category-options`}>
            {categories.map((cat) => (
              <option key={cat} value={cat} />
            ))}
          </datalist>
          {errors.category && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.category}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-publisher`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Publisher
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-publisher`}
            type="text"
            value={form.publisher}
            onChange={(e) => onChange("publisher", e.target.value)}
            placeholder="e.g., Prentice Hall"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-language`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Language
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-language`}
            type="text"
            value={form.language}
            onChange={(e) => onChange("language", e.target.value)}
            placeholder="English"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-year`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Published Year
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-year`}
            type="number"
            min="1000"
            max={currentMaxYear}
            value={form.publishedYear}
            onChange={(e) => onChange("publishedYear", e.target.value)}
            placeholder="e.g., 2008"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
          {errors.publishedYear && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.publishedYear}
            </p>
          )}
        </div>
      </div>

      {/* Inventory Section */}
      <div className="rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
            Inventory & Status
          </p>
          {isEdit && originalBorrowed > 0 && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
              {originalBorrowed} {originalBorrowed === 1 ? "copy" : "copies"} currently borrowed
            </span>
          )}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor={`${isEdit ? "edit" : "create"}-book-total`}
              className="mb-1 block text-xs font-semibold text-gray-700"
            >
              Total Copies <span className="text-rose-600">*</span>
            </label>
            <input
              id={`${isEdit ? "edit" : "create"}-book-total`}
              type="number"
              min="1"
              step="1"
              value={form.totalCopies}
              onChange={(e) => onChange("totalCopies", e.target.value)}
              className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] focus:border-amber-500 focus:outline-none"
            />
            {errors.totalCopies && (
              <p className="mt-1 text-xs font-medium text-rose-600">
                {errors.totalCopies}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${isEdit ? "edit" : "create"}-book-available`}
              className="mb-1 block text-xs font-semibold text-gray-700"
            >
              Available Copies
            </label>
            <input
              id={`${isEdit ? "edit" : "create"}-book-available`}
              type="number"
              min="0"
              step="1"
              value={form.availableCopies}
              onChange={(e) => onChange("availableCopies", e.target.value)}
              placeholder={
                isEdit ? "" : `Defaults to ${form.totalCopies || 1}`
              }
              className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
            />
            {errors.availableCopies && (
              <p className="mt-1 text-xs font-medium text-rose-600">
                {errors.availableCopies}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${isEdit ? "edit" : "create"}-book-status`}
              className="mb-1 block text-xs font-semibold text-gray-700"
            >
              Status
            </label>
            <select
              id={`${isEdit ? "edit" : "create"}-book-status`}
              value={
                Number(availablePreview) === 0 ? "unavailable" : form.status
              }
              disabled={Number(availablePreview) === 0}
              onChange={(e) => onChange("status", e.target.value)}
              className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] focus:border-amber-500 focus:outline-none disabled:bg-gray-100 disabled:text-gray-500"
            >
              <option value="available">Available</option>
              <option value="unavailable">Unavailable</option>
            </select>
            {Number(availablePreview) === 0 && (
              <p className="mt-1 text-[11px] text-gray-500">
                Auto-set to unavailable at 0 copies.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Cover Image URL */}
      <div className="flex items-start gap-3">
        <CoverPreview url={form.coverImage} title={form.title} />
        <div className="min-w-0 flex-1">
          <label
            htmlFor={`${isEdit ? "edit" : "create"}-book-cover`}
            className="mb-1 block text-xs font-semibold text-gray-700"
          >
            Cover Image URL
          </label>
          <input
            id={`${isEdit ? "edit" : "create"}-book-cover`}
            type="url"
            value={form.coverImage}
            onChange={(e) => onChange("coverImage", e.target.value)}
            placeholder="https://example.com/cover.jpg"
            className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-gray-500">
            Optional direct http/https image URL. Leave blank to show the default cover.
          </p>
          {errors.coverImage && (
            <p className="mt-1 text-xs font-medium text-rose-600">
              {errors.coverImage}
            </p>
          )}
        </div>
      </div>

      {/* Description */}
      <div>
        <label
          htmlFor={`${isEdit ? "edit" : "create"}-book-description`}
          className="mb-1 block text-xs font-semibold text-gray-700"
        >
          Description
        </label>
        <textarea
          id={`${isEdit ? "edit" : "create"}-book-description`}
          rows={3}
          value={form.description}
          onChange={(e) => onChange("description", e.target.value)}
          placeholder="Brief summary of the book..."
          className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:outline-none"
        />
      </div>
    </div>
  );
}

export default function BookCatalogManagement() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  // Library context
  const [librarianLibraryId, setLibrarianLibraryId] = useState(
    isAdmin ? "" : extractLibraryId(user?.library)
  );
  const [librarianLibraryName, setLibrarianLibraryName] = useState(
    typeof user?.library === "object" ? user.library?.name || "" : ""
  );
  const [isResolvingLibrary, setIsResolvingLibrary] = useState(!isAdmin);
  const [isUnassigned, setIsUnassigned] = useState(false);

  // Admin library selector
  const [libraries, setLibraries] = useState([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState("");

  // Catalog list state
  const [books, setBooks] = useState([]);
  const [totalBooks, setTotalBooks] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const hasLoadedRef = useRef(false);

  // Overview stats from real analytics endpoint
  const [overview, setOverview] = useState({
    totalBooks: 0,
    totalCopies: 0,
    availableCopies: 0,
    borrowedCopies: 0,
    outOfStockCount: 0,
  });
  const [analyticsCategories, setAnalyticsCategories] = useState([]);
  const [isOverviewLoading, setIsOverviewLoading] = useState(true);

  // Filters
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState("-createdAt");
  const [page, setPage] = useState(1);

  // Create modal
  const createDialogRef = useRef(null);
  const [createForm, setCreateForm] = useState(EMPTY_FORM);
  const [createErrors, setCreateErrors] = useState({});
  const [createServerError, setCreateServerError] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // Edit modal
  const editDialogRef = useRef(null);
  const [editingBook, setEditingBook] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [editErrors, setEditErrors] = useState({});
  const [editServerError, setEditServerError] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete modal
  const deleteDialogRef = useRef(null);
  const [deletingBook, setDeletingBook] = useState(null);
  const [deleteServerError, setDeleteServerError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Resolve librarian's assigned library from backend profile
  useEffect(() => {
    if (isAdmin) {
      setIsResolvingLibrary(false);
      getLibraries()
        .then((res) => {
          if (Array.isArray(res?.libraries)) {
            setLibraries(res.libraries);
          }
        })
        .catch((err) => {
          console.error("Failed to load libraries:", err);
        });
      return;
    }

    let cancelled = false;
    setIsResolvingLibrary(true);
    getUserProfile()
      .then((res) => {
        if (cancelled) return;
        const profileUser = res?.user || res?.data?.user || res;
        const libObj = profileUser?.library;
        const libId = extractLibraryId(libObj);
        if (!libId) {
          setIsUnassigned(true);
          setLibrarianLibraryId("");
        } else {
          setIsUnassigned(false);
          setLibrarianLibraryId(libId);
          if (typeof libObj === "object" && libObj?.name) {
            setLibrarianLibraryName(libObj.name);
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        const fallbackId = extractLibraryId(user?.library);
        if (fallbackId) {
          setLibrarianLibraryId(fallbackId);
          setIsUnassigned(false);
        } else {
          setIsUnassigned(true);
        }
      })
      .finally(() => {
        if (!cancelled) setIsResolvingLibrary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin, user?.library]);

  // Load real overview stats & full category list via analytics API
  const loadOverview = useCallback(async () => {
    if (!isAdmin && (isResolvingLibrary || isUnassigned || !librarianLibraryId)) {
      setIsOverviewLoading(false);
      return;
    }

    setIsOverviewLoading(true);
    try {
      // Never pass libraryId for librarians — backend enforces req.user.library
      const params =
        isAdmin && selectedLibraryId
          ? { period: "30d", libraryId: selectedLibraryId }
          : { period: "30d" };
      const res = await getLibrarianDashboardAnalytics(params);
      const data = res?.data || {};
      const ov = data.overview || {};
      const inv = data.inventory || {};

      setOverview({
        totalBooks: ov.totalBooks ?? 0,
        totalCopies: ov.totalCopies ?? 0,
        availableCopies: ov.availableCopies ?? 0,
        borrowedCopies: ov.borrowedCopies ?? 0,
        outOfStockCount: inv.outOfStockCount ?? 0,
      });

      if (Array.isArray(inv.categoryDistribution)) {
        setAnalyticsCategories(
          inv.categoryDistribution
            .map((item) => item.category)
            .filter(Boolean)
        );
      }
      if (!isAdmin && data.library?.name) {
        setLibrarianLibraryName(data.library.name);
      }
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.message || "";
      if (status === 403 && msg.toLowerCase().includes("no library assigned")) {
        setIsUnassigned(true);
      }
    } finally {
      setIsOverviewLoading(false);
    }
  }, [isAdmin, isResolvingLibrary, isUnassigned, librarianLibraryId, selectedLibraryId]);

  // Load catalog books
  const loadBooks = useCallback(
    async (isBackground = false) => {
      if (!isAdmin && (isResolvingLibrary || isUnassigned || !librarianLibraryId)) {
        if (!isResolvingLibrary) setIsLoading(false);
        return;
      }

      if (isBackground) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage("");

      try {
        const params = {
          page,
          limit: PAGE_LIMIT,
          sort,
        };
        if (debouncedSearch) params.search = debouncedSearch;
        if (categoryFilter) params.category = categoryFilter;
        if (statusFilter) params.status = statusFilter;

        // Librarians are strictly scoped to their assigned library
        if (isAdmin) {
          if (selectedLibraryId) params.library = selectedLibraryId;
        } else if (librarianLibraryId) {
          params.library = librarianLibraryId;
        }

        const res = await getBooks(params);
        if (res?.success) {
          setBooks(Array.isArray(res.books) ? res.books : []);
          setTotalBooks(res.totalBooks ?? 0);
          setTotalPages(Math.max(1, res.totalPages || 1));
          hasLoadedRef.current = true;
        } else {
          setErrorMessage("Unable to load book catalog.");
        }
      } catch (err) {
        setErrorMessage(
          err.response?.data?.message ||
            err.message ||
            "Failed to load book catalog."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      isAdmin,
      isResolvingLibrary,
      isUnassigned,
      librarianLibraryId,
      selectedLibraryId,
      page,
      sort,
      debouncedSearch,
      categoryFilter,
      statusFilter,
    ]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadBooks(hasLoadedRef.current);
  }, [loadBooks]);

  const handleRefreshAll = () => {
    loadOverview();
    loadBooks(true);
  };

  // Merge analytics categories with currently loaded books for dropdown & datalist
  const categoryOptions = useMemo(() => {
    const set = new Set(analyticsCategories);
    books.forEach((b) => {
      if (b.category) set.add(b.category);
    });
    if (categoryFilter) set.add(categoryFilter);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [analyticsCategories, books, categoryFilter]);

  const validateBookForm = (form, isEdit = false) => {
    const errs = {};
    if (isAdmin && !form.library) {
      errs.library = "Please select a library.";
    }
    if (!form.title.trim()) errs.title = "Title is required.";
    if (!form.author.trim()) errs.author = "Author is required.";
    if (!form.isbn.trim()) errs.isbn = "ISBN is required.";
    if (!form.category.trim()) errs.category = "Category is required.";

    const totalNum = Number(form.totalCopies);
    if (
      form.totalCopies === "" ||
      !Number.isFinite(totalNum) ||
      !Number.isInteger(totalNum) ||
      totalNum < 1
    ) {
      errs.totalCopies = "Total copies must be an integer >= 1.";
    }

    if (form.availableCopies !== "") {
      const availNum = Number(form.availableCopies);
      if (
        !Number.isFinite(availNum) ||
        !Number.isInteger(availNum) ||
        availNum < 0
      ) {
        errs.availableCopies = "Available copies must be an integer >= 0.";
      } else if (Number.isInteger(totalNum) && availNum > totalNum) {
        errs.availableCopies = "Available copies cannot exceed total copies.";
      }
    } else if (isEdit) {
      errs.availableCopies = "Available copies is required when editing.";
    }

    if (form.publishedYear !== "") {
      const yearNum = Number(form.publishedYear);
      const maxYear = new Date().getFullYear() + 1;
      if (
        !Number.isFinite(yearNum) ||
        !Number.isInteger(yearNum) ||
        yearNum < 1000 ||
        yearNum > maxYear
      ) {
        errs.publishedYear = `Enter a valid year between 1000 and ${maxYear}.`;
      }
    }

    if (form.coverImage.trim() && !isValidHttpUrl(form.coverImage)) {
      errs.coverImage = "Cover image must be a valid http or https URL.";
    }

    return errs;
  };

  // Create handlers
  const openCreateModal = () => {
    setCreateForm({
      ...EMPTY_FORM,
      library: isAdmin ? selectedLibraryId || "" : "",
    });
    setCreateErrors({});
    setCreateServerError("");
    createDialogRef.current?.showModal();
  };

  const closeCreateModal = () => {
    createDialogRef.current?.close();
    setCreateErrors({});
    setCreateServerError("");
  };

  const handleCreateFieldChange = (key, value) => {
    setCreateForm((prev) => ({ ...prev, [key]: value }));
    if (createErrors[key]) {
      setCreateErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    if (createServerError) setCreateServerError("");
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    const errs = validateBookForm(createForm, false);
    if (Object.keys(errs).length > 0) {
      setCreateErrors(errs);
      return;
    }

    setIsCreating(true);
    setCreateServerError("");
    try {
      const totalCopies = Number(createForm.totalCopies);
      const availableCopies =
        createForm.availableCopies === ""
          ? totalCopies
          : Number(createForm.availableCopies);

      const payload = {
        title: createForm.title.trim(),
        author: createForm.author.trim(),
        isbn: createForm.isbn.trim(),
        category: createForm.category.trim(),
        description: createForm.description.trim(),
        publisher: createForm.publisher.trim(),
        language: createForm.language.trim() || "English",
        coverImage: createForm.coverImage.trim(),
        totalCopies,
        availableCopies,
        status: availableCopies === 0 ? "unavailable" : createForm.status,
      };
      if (createForm.publishedYear !== "") {
        payload.publishedYear = Number(createForm.publishedYear);
      }
      // Only send library when admin explicitly chose one
      if (isAdmin && createForm.library) {
        payload.library = createForm.library;
      }

      const res = await createBook(payload);
      toast.success(res?.message || "Book added successfully.");
      closeCreateModal();
      setPage(1);
      handleRefreshAll();
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Failed to add book.";
      setCreateServerError(msg);
      toast.error(msg);
    } finally {
      setIsCreating(false);
    }
  };

  // Edit handlers
  const openEditModal = (book) => {
    setEditingBook(book);
    setEditForm({
      title: book.title || "",
      author: book.author || "",
      isbn: book.isbn || "",
      category: book.category || "",
      description: book.description || "",
      publisher: book.publisher || "",
      language: book.language || "English",
      publishedYear:
        book.publishedYear !== undefined && book.publishedYear !== null
          ? String(book.publishedYear)
          : "",
      coverImage: book.coverImage || "",
      totalCopies: String(book.totalCopies ?? 1),
      availableCopies: String(book.availableCopies ?? 0),
      status: book.status || "available",
      library: extractLibraryId(book.library),
    });
    setEditErrors({});
    setEditServerError("");
    editDialogRef.current?.showModal();
  };

  const closeEditModal = () => {
    editDialogRef.current?.close();
    setEditingBook(null);
    setEditErrors({});
    setEditServerError("");
  };

  const handleEditFieldChange = (key, value) => {
    setEditForm((prev) => ({ ...prev, [key]: value }));
    if (editErrors[key]) {
      setEditErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    if (editServerError) setEditServerError("");
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingBook) return;
    const errs = validateBookForm(editForm, true);
    if (Object.keys(errs).length > 0) {
      setEditErrors(errs);
      return;
    }

    setIsSavingEdit(true);
    setEditServerError("");
    try {
      const totalCopies = Number(editForm.totalCopies);
      const availableCopies = Number(editForm.availableCopies);

      const payload = {
        title: editForm.title.trim(),
        author: editForm.author.trim(),
        isbn: editForm.isbn.trim(),
        category: editForm.category.trim(),
        description: editForm.description.trim(),
        publisher: editForm.publisher.trim(),
        language: editForm.language.trim() || "English",
        publishedYear:
          editForm.publishedYear === ""
            ? null
            : Number(editForm.publishedYear),
        coverImage: editForm.coverImage.trim(),
        totalCopies,
        availableCopies,
        status: availableCopies === 0 ? "unavailable" : editForm.status,
      };
      if (isAdmin && editForm.library) {
        payload.library = editForm.library;
      }

      const res = await updateBook(editingBook._id, payload);
      toast.success(res?.message || "Book updated successfully.");
      closeEditModal();
      handleRefreshAll();
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Failed to update book.";
      setEditServerError(msg);
      toast.error(msg);
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Delete handlers
  const openDeleteModal = (book) => {
    setDeletingBook(book);
    setDeleteServerError("");
    deleteDialogRef.current?.showModal();
  };

  const closeDeleteModal = () => {
    deleteDialogRef.current?.close();
    setDeletingBook(null);
    setDeleteServerError("");
  };

  const handleDeleteConfirm = async () => {
    if (!deletingBook) return;
    setIsDeleting(true);
    setDeleteServerError("");
    try {
      const res = await deleteBook(deletingBook._id);
      toast.success(res?.message || "Book deleted successfully.");
      closeDeleteModal();
      if (books.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
      handleRefreshAll();
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        "Unable to delete book.";
      setDeleteServerError(msg);
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMarkUnavailableFromDelete = () => {
    if (!deletingBook) return;
    const target = deletingBook;
    closeDeleteModal();
    openEditModal({ ...target, status: "unavailable" });
  };

  const hasFilters = Boolean(
    searchInput.trim() || categoryFilter || statusFilter
  );

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setCategoryFilter("");
    setStatusFilter("");
    setSort("-createdAt");
    setPage(1);
  };

  const originalBorrowed = editingBook
    ? Math.max(
        0,
        Number(editingBook.totalCopies ?? 0) -
          Number(editingBook.availableCopies ?? 0)
      )
    : 0;

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header */}
        <section className="flex flex-col gap-5 border-b border-[#F3E8C8] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              <Building2 size={13} />
              {isAdmin
                ? "Admin Book Catalog"
                : librarianLibraryName
                  ? `${librarianLibraryName} Catalog`
                  : "Librarian Book Catalog"}
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
              Book Catalog Management
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              {isAdmin
                ? "Manage titles, inventory counts, and library-scoped ISBNs across all BookHive libraries."
                : "Add, edit, monitor inventory, and manage catalog records for your assigned library."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <div>
                <label htmlFor="catalog-admin-library" className="sr-only">
                  Filter by library
                </label>
                <select
                  id="catalog-admin-library"
                  value={selectedLibraryId}
                  onChange={(e) => {
                    setSelectedLibraryId(e.target.value);
                    setCategoryFilter("");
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
              onClick={handleRefreshAll}
              disabled={isLoading || isRefreshing || isUnassigned}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-xs transition hover:bg-amber-50 disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={
                  isRefreshing ? "animate-spin text-amber-600" : "text-gray-500"
                }
              />
              Refresh
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              disabled={isUnassigned || isResolvingLibrary}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-bold text-[#1F2937] shadow-xs transition hover:bg-[#F59E0B] disabled:opacity-50"
            >
              <Plus size={15} />
              Add Book
            </button>
          </div>
        </section>

        {/* Unassigned Librarian Notice */}
        {isUnassigned ? (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
            <AlertTriangle className="mx-auto text-amber-600" size={32} />
            <h2 className="mt-3 text-lg font-bold text-[#1F2937]">
              No Library Assigned
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-gray-600">
              Your librarian account is not currently assigned to a library. Contact a BookHive administrator to get assigned before managing catalog records.
            </p>
          </div>
        ) : (
          <>
            {/* Catalog Overview Cards */}
            <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard
                label="Total Titles"
                value={isOverviewLoading ? "—" : overview.totalBooks}
                icon={BookOpen}
                detail={isAdmin && !selectedLibraryId ? "Across all libraries" : "Unique catalog records"}
              />
              <StatCard
                label="Physical Copies"
                value={isOverviewLoading ? "—" : overview.totalCopies}
                icon={Layers}
                detail="Total inventory count"
              />
              <StatCard
                label="Available Copies"
                value={isOverviewLoading ? "—" : overview.availableCopies}
                icon={BookCheck}
                detail="Ready to borrow"
              />
              <StatCard
                label="Borrowed Copies"
                value={isOverviewLoading ? "—" : overview.borrowedCopies}
                icon={LibraryBig}
                detail="Currently checked out"
              />
              <StatCard
                label="Out-of-Stock Titles"
                value={isOverviewLoading ? "—" : overview.outOfStockCount}
                icon={AlertTriangle}
                detail="Zero copies available"
              />
            </section>

            {/* Filters Bar */}
            <section className="mt-6 rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-xs">
              <div className="grid gap-3 md:grid-cols-12">
                <div className="relative md:col-span-5">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-amber-700"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search by title, author, or ISBN..."
                    aria-label="Search catalog by title, author, or ISBN"
                    className="w-full rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] py-2 pl-9 pr-3 text-sm text-[#1F2937] placeholder:text-gray-400 focus:border-amber-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="catalog-category" className="sr-only">
                    Filter by category
                  </label>
                  <select
                    id="catalog-category"
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-gray-700 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="">All Categories</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="catalog-availability" className="sr-only">
                    Filter by availability
                  </label>
                  <select
                    id="catalog-availability"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-gray-700 focus:border-amber-500 focus:outline-none"
                  >
                    {AVAILABILITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3 flex items-center gap-2">
                  <label htmlFor="catalog-sort" className="sr-only">
                    Sort catalog
                  </label>
                  <select
                    id="catalog-sort"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setPage(1);
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-[#F3E8C8] bg-white px-3 py-2 text-sm text-gray-700 focus:border-amber-500 focus:outline-none"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {hasFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="shrink-0 rounded-xl border border-[#F3E8C8] px-2.5 py-2 text-xs font-semibold text-gray-600 transition hover:bg-amber-50"
                      title="Clear filters"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Catalog Content */}
            <section className="mt-6">
              {isLoading ? (
                <SectionSkeleton count={6} />
              ) : errorMessage ? (
                <ErrorState
                  message={errorMessage}
                  onRetry={() => loadBooks(false)}
                />
              ) : books.length === 0 ? (
                <div className="space-y-3">
                  <EmptyState
                    message={
                      hasFilters
                        ? "No matching books found. Try adjusting your search keywords, category, or availability filters."
                        : "Your catalog is empty. Add your first book to make it discoverable to students."
                    }
                  />
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={hasFilters ? clearFilters : openCreateModal}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-bold text-[#1F2937] shadow-xs transition hover:bg-[#F59E0B]"
                    >
                      {hasFilters ? "Clear Filters" : "Add Book"}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden overflow-hidden rounded-2xl border border-[#F3E8C8] bg-white shadow-xs md:block">
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-[#F3E8C8] text-left text-sm">
                        <thead className="bg-[#FFFDF7] text-xs font-semibold uppercase tracking-wide text-gray-500">
                          <tr>
                            <th className="px-4 py-3">Book</th>
                            <th className="px-4 py-3">ISBN</th>
                            <th className="px-4 py-3">Category</th>
                            <th className="px-4 py-3">Publisher</th>
                            {isAdmin && !selectedLibraryId && (
                              <th className="px-4 py-3">Library</th>
                            )}
                            <th className="px-4 py-3 text-center">Copies</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F3E8C8]/70 bg-white">
                          {books.map((book) => (
                            <tr
                              key={book._id}
                              className="transition hover:bg-[#FFFDF7]"
                            >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 shrink-0">
                                    <BookCover book={book} />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-[#1F2937] max-w-[220px]">
                                      {book.title}
                                    </p>
                                    <p className="truncate text-xs text-gray-500 max-w-[220px]">
                                      {book.author}
                                      {book.publishedYear
                                        ? ` · ${book.publishedYear}`
                                        : ""}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-gray-600">
                                {book.isbn}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <span className="inline-flex rounded-lg bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                                  {book.category}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs text-gray-600">
                                {book.publisher || "—"}
                              </td>
                              {isAdmin && !selectedLibraryId && (
                                <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-700">
                                  {book.library?.name || "—"}
                                </td>
                              )}
                              <td className="whitespace-nowrap px-4 py-3 text-center">
                                <span className="font-bold text-[#1F2937]">
                                  {book.availableCopies}
                                </span>
                                <span className="text-gray-400">
                                  {" "}
                                  / {book.totalCopies}
                                </span>
                                <p className="text-[11px] text-gray-400">
                                  available
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3">
                                <StatusBadge book={book} />
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <Link
                                    to={`/books/${book._id}`}
                                    className="rounded-lg p-1.5 text-gray-500 transition hover:bg-gray-100 hover:text-[#1F2937]"
                                    title="View public details"
                                    aria-label={`View ${book.title}`}
                                  >
                                    <ExternalLink size={15} />
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(book)}
                                    className="rounded-lg p-1.5 text-amber-700 transition hover:bg-amber-50"
                                    title="Edit book"
                                    aria-label={`Edit ${book.title}`}
                                  >
                                    <Pencil size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDeleteModal(book)}
                                    className="rounded-lg p-1.5 text-rose-600 transition hover:bg-rose-50"
                                    title="Delete book"
                                    aria-label={`Delete ${book.title}`}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Card Grid */}
                  <div className="grid gap-4 md:hidden">
                    {books.map((book) => (
                      <article
                        key={book._id}
                        className="rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-xs"
                      >
                        <div className="flex gap-3">
                          <div className="w-16 shrink-0">
                            <BookCover book={book} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="line-clamp-2 text-sm font-bold text-[#1F2937]">
                                {book.title}
                              </h3>
                              <StatusBadge book={book} />
                            </div>
                            <p className="mt-0.5 text-xs text-gray-600">
                              {book.author}
                            </p>
                            <p className="mt-1 font-mono text-[11px] text-gray-500">
                              ISBN: {book.isbn}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                              <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                                {book.category}
                              </span>
                              <span className="text-gray-600">
                                <strong>{book.availableCopies}</strong> /{" "}
                                {book.totalCopies} available
                              </span>
                            </div>
                            {isAdmin &&
                              !selectedLibraryId &&
                              book.library?.name && (
                                <p className="mt-1 text-[11px] text-gray-500">
                                  {book.library.name}
                                </p>
                              )}
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-end gap-2 border-t border-[#F3E8C8]/70 pt-3">
                          <Link
                            to={`/books/${book._id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#F3E8C8] px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            <ExternalLink size={13} />
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEditModal(book)}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <Pencil size={13} />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(book)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 size={13} />
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>

                  {/* Pagination */}
                  <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl border border-[#F3E8C8] bg-white px-4 py-3 text-xs text-gray-600 sm:flex-row">
                    <p>
                      Showing{" "}
                      <span className="font-semibold text-[#1F2937]">
                        {(page - 1) * PAGE_LIMIT + 1}–
                        {Math.min(page * PAGE_LIMIT, totalBooks)}
                      </span>{" "}
                      of{" "}
                      <span className="font-semibold text-[#1F2937]">
                        {totalBooks}
                      </span>{" "}
                      titles
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#F3E8C8] px-3 py-1.5 font-semibold text-gray-700 transition hover:bg-amber-50 disabled:opacity-40"
                      >
                        <ChevronLeft size={14} />
                        Previous
                      </button>
                      <span className="px-2 font-semibold text-[#1F2937]">
                        Page {page} of {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                        disabled={page >= totalPages}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#F3E8C8] px-3 py-1.5 font-semibold text-gray-700 transition hover:bg-amber-50 disabled:opacity-40"
                      >
                        Next
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </>
        )}

        {/* Create Book Modal */}
        <dialog
          ref={createDialogRef}
          onCancel={closeCreateModal}
          className="m-auto w-[95vw] max-w-2xl rounded-2xl border border-[#F3E8C8] bg-white p-0 shadow-xl backdrop:bg-gray-900/40"
        >
          <form onSubmit={handleCreateSubmit} noValidate>
            <div className="flex items-center justify-between border-b border-[#F3E8C8] px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-[#1F2937]">
                  Add New Book
                </h2>
                <p className="text-xs text-gray-500">
                  {isAdmin
                    ? "ISBN uniqueness is checked within the selected library."
                    : `Adding to ${librarianLibraryName || "your assigned library"}.`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                aria-label="Close add book modal"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
              {createServerError && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>{createServerError}</span>
                </div>
              )}

              <BookFormFields
                form={createForm}
                onChange={handleCreateFieldChange}
                errors={createErrors}
                categories={categoryOptions}
                isAdmin={isAdmin}
                libraries={libraries}
                isEdit={false}
                originalBorrowed={0}
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#F3E8C8] bg-[#FFFDF7] px-5 py-3.5">
              <button
                type="button"
                onClick={closeCreateModal}
                className="rounded-xl border border-[#F3E8C8] bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#F59E0B] disabled:opacity-50"
              >
                {isCreating ? "Adding..." : "Add Book"}
              </button>
            </div>
          </form>
        </dialog>

        {/* Edit Book Modal */}
        <dialog
          ref={editDialogRef}
          onCancel={closeEditModal}
          className="m-auto w-[95vw] max-w-2xl rounded-2xl border border-[#F3E8C8] bg-white p-0 shadow-xl backdrop:bg-gray-900/40"
        >
          <form onSubmit={handleEditSubmit} noValidate>
            <div className="flex items-center justify-between border-b border-[#F3E8C8] px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-[#1F2937]">Edit Book</h2>
                <p className="text-xs text-gray-500">
                  Update catalog metadata and inventory. Reviews and ratings are preserved automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Close edit book modal"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
              {editServerError && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>{editServerError}</span>
                </div>
              )}

              <BookFormFields
                form={editForm}
                onChange={handleEditFieldChange}
                errors={editErrors}
                categories={categoryOptions}
                isAdmin={isAdmin}
                libraries={libraries}
                isEdit
                originalBorrowed={originalBorrowed}
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#F3E8C8] bg-[#FFFDF7] px-5 py-3.5">
              <button
                type="button"
                onClick={closeEditModal}
                className="rounded-xl border border-[#F3E8C8] bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#F59E0B] disabled:opacity-50"
              >
                {isSavingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </dialog>

        {/* Delete Confirmation Modal */}
        <dialog
          ref={deleteDialogRef}
          onCancel={closeDeleteModal}
          className="m-auto w-[95vw] max-w-md rounded-2xl border border-[#F3E8C8] bg-white p-0 shadow-xl backdrop:bg-gray-900/40"
        >
          <div className="flex items-center justify-between border-b border-[#F3E8C8] px-5 py-4">
            <h2 className="text-lg font-bold text-[#1F2937]">Delete Book</h2>
            <button
              type="button"
              onClick={closeDeleteModal}
              aria-label="Close delete confirmation"
              className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
            >
              <X size={18} />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            {deletingBook && (
              <div className="flex items-center gap-3 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-3">
                <div className="w-12 shrink-0">
                  <BookCover book={deletingBook} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#1F2937]">
                    {deletingBook.title}
                  </p>
                  <p className="truncate text-xs text-gray-600">
                    {deletingBook.author}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-gray-500">
                    ISBN: {deletingBook.isbn} · {deletingBook.availableCopies}/
                    {deletingBook.totalCopies} available
                  </p>
                </div>
              </div>
            )}

            <p className="text-sm text-gray-600">
              This permanently removes the catalog entry if no borrowing or review history references it.
            </p>
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Deletion is automatically blocked when copies are borrowed, overdue, pending approval, or referenced by historical borrowing records or student reviews. In those cases, mark the book as <strong>Unavailable</strong> instead.
            </p>

            {deleteServerError && (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
                <p className="font-medium">{deleteServerError}</p>
                <button
                  type="button"
                  onClick={handleMarkUnavailableFromDelete}
                  className="inline-flex items-center gap-1 font-bold underline hover:text-rose-900"
                >
                  Open editor to mark as Unavailable
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#F3E8C8] bg-[#FFFDF7] px-5 py-3.5">
            <button
              type="button"
              onClick={closeDeleteModal}
              className="rounded-xl border border-[#F3E8C8] bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {isDeleting ? "Deleting..." : "Confirm Delete"}
            </button>
          </div>
        </dialog>
      </PageContainer>
    </DashboardLayout>
  );
}
