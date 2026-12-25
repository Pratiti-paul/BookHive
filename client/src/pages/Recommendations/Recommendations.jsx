import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Sparkles,
  RefreshCw,
  BookOpen,
  Star,
  MapPin,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Compass,
  AlertCircle,
  BookmarkCheck,
  Building2,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import BookCover from "../../components/dashboard/BookCover";
import { getRecommendations } from "../../services/aiService";
import { getLibraries } from "../../services/booksService";
import useAuth from "../../hooks/useAuth";

function Recommendations() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [libraries, setLibraries] = useState([]);
  const [selectedLibrary, setSelectedLibrary] = useState("");

  const studentFirstName = user?.name ? user.name.split(" ")[0] : "Reader";

  // Fetch libraries for filtering
  useEffect(() => {
    let isMounted = true;
    getLibraries()
      .then((res) => {
        if (isMounted && Array.isArray(res?.libraries)) {
          setLibraries(res.libraries);
        }
      })
      .catch((err) => {
        console.warn("Could not load libraries for filter:", err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch recommendations
  const loadRecommendations = useCallback(
    async (refresh = false) => {
      if (refresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage("");

      try {
        const params = { limit: 8 };
        if (selectedLibrary) {
          params.libraryId = selectedLibrary;
        }

        const response = await getRecommendations(params);
        if (response?.success && response.data) {
          setData(response.data);
        } else {
          throw new Error(response?.message || "Unable to load recommendations.");
        }
      } catch (err) {
        console.error("Recommendations fetch error:", err);
        setErrorMessage(
          err?.response?.data?.message ||
            err?.message ||
            "Unable to generate recommendations right now. Please try again."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [selectedLibrary]
  );

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const recommendations = data?.recommendations || [];
  const isPersonalized = data?.personalized === true;

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header Section */}
        <section className="flex flex-col gap-4 border-b border-[#F3E8C8] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4B400] text-[#1F2937] shadow-sm">
                <Sparkles size={20} />
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
                Recommended For You
              </h1>
            </div>
            <p className="mt-1.5 text-sm text-gray-600 max-w-2xl">
              {isPersonalized
                ? `Curated books for ${studentFirstName} based on your borrowing activity, wishlist, reviews, and favorite genres.`
                : "Start exploring BookHive. Your recommendations will become more personalized as you borrow, save, and review books."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Library Selector */}
            {libraries.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-xl border border-[#F3E8C8] bg-white px-3 py-1.5 text-xs text-gray-700 shadow-2xs">
                <Building2 size={14} className="text-amber-700" />
                <select
                  value={selectedLibrary}
                  onChange={(e) => setSelectedLibrary(e.target.value)}
                  className="bg-transparent font-medium text-gray-700 focus:outline-hidden"
                  aria-label="Filter recommendations by library"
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

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => loadRecommendations(true)}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F3E8C8] bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 shadow-2xs transition hover:bg-amber-50 hover:text-amber-900 disabled:opacity-50"
              title="Refresh recommendations"
            >
              <RefreshCw
                size={14}
                className={isRefreshing ? "animate-spin text-amber-700" : "text-gray-500"}
              />
              <span>{isRefreshing ? "Updating..." : "Refresh"}</span>
            </button>
          </div>
        </section>

        {/* Cold-Start Informative Banner */}
        {!isLoading && !isPersonalized && (
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900">
            <Compass size={18} className="shrink-0 text-amber-700 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-amber-950">
                Welcome to BookHive Book Discovery!
              </p>
              <p className="mt-0.5 text-gray-600">
                These suggestions are selected from the most highly rated and popular titles in the library catalog.
                As you borrow books, save titles to your wishlist, and submit ratings, this page will adapt to your personal reading tastes.
              </p>
            </div>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div className="mt-6 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-red-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => loadRecommendations(false)}
              className="font-semibold text-red-900 underline hover:text-red-700"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoading && (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="flex flex-col rounded-2xl border border-[#F3E8C8] bg-white p-4 animate-pulse"
              >
                <div className="aspect-[3/4] w-full rounded-lg bg-gray-200" />
                <div className="mt-4 space-y-2">
                  <div className="h-4 w-3/4 rounded-sm bg-gray-200" />
                  <div className="h-3 w-1/2 rounded-sm bg-gray-100" />
                  <div className="h-3 w-full rounded-sm bg-amber-50" />
                  <div className="h-12 w-full rounded-lg bg-gray-100" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Recommendations Grid */}
        {!isLoading && recommendations.length > 0 && (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {recommendations.map((rec) => {
              const book = rec.book;
              if (!book) return null;
              const isAvailable = book.availableCopies > 0;

              return (
                <article
                  key={book._id}
                  className="flex flex-col rounded-2xl border border-[#F3E8C8] bg-white p-4 shadow-sm transition hover:shadow-md hover:border-amber-300"
                >
                  {/* Media */}
                  <div className="relative">
                    <BookCover book={book} />
                    {isPersonalized && (
                      <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-[#F4B400] px-2 py-0.5 text-[10px] font-bold text-[#1F2937] shadow-xs">
                        <Sparkles size={10} />
                        For You
                      </span>
                    )}
                  </div>

                  {/* Header & Meta */}
                  <div className="mt-3.5 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/books/${book._id}`}
                        className="font-semibold text-sm text-[#1F2937] hover:text-amber-700 line-clamp-1"
                        title={book.title}
                      >
                        {book.title}
                      </Link>
                      {book.rating > 0 ? (
                        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-gray-700">
                          <Star size={13} className="fill-[#FFCC33] text-[#FFCC33]" />
                          {book.rating.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400">Unrated</span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 truncate mt-0.5">{book.author}</p>

                    {/* Category badge */}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                        {book.category}
                      </span>
                    </div>

                    {/* Matching Reason Badges */}
                    {rec.reasons && rec.reasons.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {rec.reasons.slice(0, 2).map((reason, rIdx) => (
                          <div
                            key={rIdx}
                            className="flex items-center gap-1 text-[11px] text-amber-900"
                          >
                            <BookmarkCheck size={12} className="text-amber-600 shrink-0" />
                            <span className="truncate">{reason}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* AI Explanation Callout */}
                    {rec.explanation && (
                      <div className="mt-3.5 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] p-2.5 text-xs text-gray-700 leading-relaxed italic">
                        <p className="line-clamp-3">“{rec.explanation}”</p>
                      </div>
                    )}

                    {/* Library & Stock Info */}
                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1 text-gray-500 truncate max-w-[60%]">
                        <MapPin size={12} className="shrink-0 text-gray-400" />
                        <span className="truncate">{book.library?.name || "BookHive"}</span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isAvailable
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {isAvailable ? (
                          <>
                            <CheckCircle2 size={10} />
                            {book.availableCopies} available
                          </>
                        ) : (
                          <>
                            <XCircle size={10} />
                            Unavailable
                          </>
                        )}
                      </span>
                    </div>

                    {/* Footer Action */}
                    <div className="mt-3 pt-1">
                      <Link
                        to={`/books/${book._id}`}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-[#F4B400] hover:text-[#1F2937] hover:border-[#F4B400]"
                      >
                        <BookOpen size={14} />
                        <span>View Details</span>
                        <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Empty State */}
        {!isLoading && recommendations.length === 0 && !errorMessage && (
          <div className="mt-12 flex flex-col items-center justify-center rounded-2xl border border-[#F3E8C8] bg-white p-12 text-center shadow-xs">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <BookOpen size={24} />
            </span>
            <h3 className="mt-4 text-base font-semibold text-[#1F2937]">
              No recommendations found
            </h3>
            <p className="mt-1 text-xs text-gray-500 max-w-sm">
              Try changing the library filter or browse our catalog to find your next great read.
            </p>
            <Link
              to="/books"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#F4B400] px-4 py-2 text-xs font-semibold text-[#1F2937] shadow-sm transition hover:bg-[#F59E0B]"
            >
              Browse Catalog
            </Link>
          </div>
        )}
      </PageContainer>
    </DashboardLayout>
  );
}

export default Recommendations;

