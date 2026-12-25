import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Bot,
  Sparkles,
  Send,
  RefreshCw,
  AlertCircle,
  BookOpen,
  Star,
  MapPin,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Compass,
} from "lucide-react";
import DashboardLayout from "../../layouts/DashboardLayout";
import PageContainer from "../../components/common/PageContainer";
import BookCover from "../../components/dashboard/BookCover";
import { sendChatMessage, getAIStatus } from "../../services/aiService";
import useAuth from "../../hooks/useAuth";

const STARTER_PROMPTS = [
  "Suggest some beginner-friendly Python books",
  "I want to read a mystery or thriller novel",
  "Do you have books by Robert C. Martin?",
  "Find books about machine learning",
  "What popular books are currently available?",
  "Suggest something similar to Clean Code",
];

function AIAssistant() {
  const { user } = useAuth();
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      content: `Hello ${
        user?.name ? user.name.split(" ")[0] : "there"
      }! I'm your BookHive AI Book Assistant. I can help you discover books in our libraries, explore genres and authors, and find titles that are available to borrow. What would you like to read today?`,
      books: [],
      suggestedFollowUps: [
        "Suggest beginner-friendly Python books",
        "Find machine learning books",
        "Do you have Clean Code?",
      ],
      timestamp: new Date(),
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [lastFailedMessage, setLastFailedMessage] = useState(null);
  const [aiStatus, setAiStatus] = useState({ configured: null, status: "checking" });

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Check AI service status on mount
  useEffect(() => {
    let isMounted = true;
    getAIStatus()
      .then((res) => {
        if (isMounted && res?.data) {
          setAiStatus(res.data);
        }
      })
      .catch(() => {
        if (isMounted) {
          setAiStatus({ configured: false, status: "error" });
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Auto-scroll to the newest message
  useEffect(() => {
    if (messagesEndRef.current && typeof messagesEndRef.current.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messages, isThinking]);

  // Handle sending a message (supports retrying a failed message without duplicating bubbles/history)
  const handleSendMessage = async (textToSend, options = {}) => {
    const { isRetry = false } = options;
    const query = (textToSend || inputValue).trim();
    if (!query || isThinking) return;

    setErrorMessage("");
    setLastFailedMessage(null);

    let updatedMessages = messages;
    let historySource = messages;

    if (!isRetry) {
      const userMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: query,
        timestamp: new Date(),
      };
      updatedMessages = [...messages, userMessage];
      setMessages(updatedMessages);
      setInputValue("");
      historySource = messages;
    } else {
      // Exclude the last failed user message from history so it isn't sent twice
      const lastMsg = messages[messages.length - 1];
      if (lastMsg?.role === "user" && lastMsg.content === query) {
        historySource = messages.slice(0, -1);
      }
    }

    setIsThinking(true);

    // Prepare history: limit to last 6 prior non-welcome messages and map to { role, content }
    const historyPayload = historySource
      .slice(-6)
      .filter((m) => m.id !== "welcome")
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    try {
      const response = await sendChatMessage(query, historyPayload);
      if (response?.success && response.data) {
        const assistantMessage = {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: response.data.message || "Here is what I found for you.",
          intent: response.data.intent,
          books: Array.isArray(response.data.books) ? response.data.books : [],
          suggestedFollowUps: Array.isArray(response.data.suggestedFollowUps)
            ? response.data.suggestedFollowUps
            : [],
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        throw new Error(response?.message || "Failed to get a response from the AI assistant.");
      }
    } catch (err) {
      console.error("AI chat error:", err);
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "The AI assistant is temporarily unavailable. Please try again.";
      setErrorMessage(errMsg);
      setLastFailedMessage(query);
    } finally {
      setIsThinking(false);
      // Keep focus on input for fast conversation flow
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleRetry = () => {
    if (lastFailedMessage) {
      handleSendMessage(lastFailedMessage, { isRetry: true });
    }
  };

  return (
    <DashboardLayout>
      <PageContainer>
        {/* Header Section */}
        <div className="flex flex-col gap-3 border-b border-[#F3E8C8] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4B400] text-[#1F2937] shadow-sm">
                <Bot size={20} />
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-[#1F2937] sm:text-3xl">
                AI Book Assistant
              </h1>
            </div>
            <p className="mt-1.5 text-sm text-gray-500">
              Natural-language search and book discovery grounded in BookHive library catalog.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(() => {
              const statusMeta =
                aiStatus.status === "ready"
                  ? {
                      badge: "bg-emerald-50 text-emerald-700 border border-emerald-200",
                      icon: "text-emerald-600",
                      label: "Gemini Ready",
                    }
                  : aiStatus.status === "unconfigured"
                  ? {
                      badge: "bg-amber-50 text-amber-800 border border-amber-200",
                      icon: "text-amber-600",
                      label: "AI Unconfigured",
                    }
                  : aiStatus.status === "checking"
                  ? {
                      badge: "bg-gray-50 text-gray-600 border border-gray-200",
                      icon: "text-gray-500",
                      label: "Checking AI Status",
                    }
                  : {
                      badge: "bg-red-50 text-red-700 border border-red-200",
                      icon: "text-red-600",
                      label: "AI Unavailable",
                    };
              return (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusMeta.badge}`}
                >
                  <Sparkles size={13} className={statusMeta.icon} />
                  {statusMeta.label}
                </span>
              );
            })()}
          </div>
        </div>

        {/* Chat Window Container */}
        <div className="mt-6 flex flex-col rounded-2xl border border-[#F3E8C8] bg-white shadow-sm overflow-hidden" style={{ minHeight: "680px" }}>
          {/* Scrollable Conversation Stream */}
          <div
            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6"
            style={{ maxHeight: "calc(100vh - 360px)", minHeight: "450px" }}
            aria-live="polite"
          >
            {messages.map((msg) => {
              const isUser = msg.role === "user";

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 sm:gap-4 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {/* Assistant Avatar */}
                  {!isUser && (
                    <div className="flex h-9 w-9 shrink-0 select-none items-center justify-center rounded-xl bg-amber-100 text-amber-800 border border-amber-200">
                      <Bot size={18} />
                    </div>
                  )}

                  {/* Message Bubble & Content */}
                  <div className={`flex flex-col max-w-[85%] sm:max-w-[75%] ${isUser ? "items-end" : "items-start"}`}>
                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? "bg-[#1F2937] text-white rounded-tr-sm shadow-sm"
                          : "bg-[#FFFDF7] text-gray-800 border border-[#F3E8C8] rounded-tl-sm shadow-xs"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>

                    {/* Book Result Cards (Ground Truth Catalog Records) */}
                    {!isUser && msg.books && msg.books.length > 0 && (
                      <div className="mt-4 w-full">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 mb-2.5">
                          <BookOpen size={14} className="text-amber-600" />
                          <span>Library Catalog Matches ({msg.books.length})</span>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {msg.books.map((book) => {
                            const isAvailable = book.availableCopies > 0;
                            return (
                              <div
                                key={book._id}
                                className="flex flex-col rounded-xl border border-[#F3E8C8] bg-white p-3.5 shadow-sm transition hover:shadow-md hover:border-amber-300"
                              >
                                <div className="flex gap-3">
                                  <div className="w-16 shrink-0">
                                    <BookCover book={book} />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <Link
                                      to={`/books/${book._id}`}
                                      className="font-semibold text-sm text-[#1F2937] hover:text-amber-700 line-clamp-2"
                                      title={book.title}
                                    >
                                      {book.title}
                                    </Link>
                                    <p className="text-xs text-gray-500 truncate mt-0.5">
                                      {book.author}
                                    </p>
                                    <div className="mt-2 flex items-center gap-2">
                                      {book.rating > 0 ? (
                                        <span className="flex items-center gap-1 text-[11px] font-semibold text-gray-600">
                                          <Star size={12} className="fill-[#FFCC33] text-[#FFCC33]" />
                                          {book.rating.toFixed(1)}
                                        </span>
                                      ) : (
                                        <span className="text-[11px] text-gray-400">Unrated</span>
                                      )}
                                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 truncate max-w-[100px]">
                                        {book.category}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Library info & stock */}
                                <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between text-xs">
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
                                        Out of stock
                                      </>
                                    )}
                                  </span>
                                </div>

                                <div className="mt-3">
                                  <Link
                                    to={`/books/${book._id}`}
                                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-[#F4B400] hover:text-[#1F2937] hover:border-[#F4B400]"
                                  >
                                    <span>View Details & Borrow</span>
                                    <ArrowRight size={12} />
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Suggested Follow-Ups */}
                    {!isUser && msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {msg.suggestedFollowUps.map((question, qIdx) => (
                          <button
                            key={qIdx}
                            type="button"
                            disabled={isThinking}
                            onClick={() => handleSendMessage(question)}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/70 px-3 py-1 text-xs font-medium text-amber-900 transition hover:bg-amber-100 hover:border-amber-300 disabled:opacity-50"
                          >
                            <Sparkles size={11} className="text-amber-600" />
                            <span>{question}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Timestamp */}
                    <span className="mt-1 text-[10px] text-gray-400 px-1">
                      {new Intl.DateTimeFormat("en-IN", {
                        hour: "numeric",
                        minute: "numeric",
                        hour12: true,
                      }).format(new Date(msg.timestamp))}
                    </span>
                  </div>

                  {/* User Avatar */}
                  {isUser && (
                    <div className="flex h-9 w-9 shrink-0 select-none items-center justify-center rounded-xl bg-[#1F2937] text-white text-xs font-bold">
                      {user?.name ? user.name.charAt(0).toUpperCase() : "U"}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Thinking / Searching Indicator */}
            {isThinking && (
              <div className="flex gap-3 sm:gap-4 justify-start">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 border border-amber-200">
                  <Bot size={18} />
                </div>
                <div className="rounded-2xl rounded-tl-sm border border-[#F3E8C8] bg-[#FFFDF7] px-4 py-3 shadow-xs">
                  <div className="flex items-center gap-2 text-xs font-medium text-gray-600">
                    <span className="flex gap-1 items-center">
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: "0ms" }} />
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: "300ms" }} />
                    </span>
                    <span>Searching BookHive library catalog and formulating response...</span>
                  </div>
                </div>
              </div>
            )}

            {/* Error Banner */}
            {errorMessage && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle size={16} className="text-red-600 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
                {lastFailedMessage && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center gap-1 font-semibold text-red-900 underline hover:text-red-700"
                  >
                    <RefreshCw size={12} />
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* Anchor ref for scroll target on load/update */}
            <div ref={messagesEndRef} className="h-1" style={{ scrollInitialTarget: "nearest" }} />
          </div>

          {/* Quick Starter Prompts (Shown if only welcome message exists) */}
          {messages.length === 1 && (
            <div className="border-t border-[#F3E8C8] bg-slate-50/60 p-4">
              <p className="text-xs font-semibold text-gray-600 flex items-center gap-1.5 mb-2.5">
                <Compass size={14} className="text-amber-700" />
                Popular book discoveries to try:
              </p>
              <div className="flex flex-wrap gap-2">
                {STARTER_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage(prompt)}
                    className="rounded-lg border border-[#F3E8C8] bg-white px-3 py-1.5 text-xs font-medium text-gray-700 shadow-2xs transition hover:bg-amber-50 hover:border-amber-300 disabled:opacity-50 text-left"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Input & Action Bar */}
          <div className="border-t border-[#F3E8C8] bg-white p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isThinking}
                placeholder="Ask about books, authors, genres, or availability (e.g. 'Books on algorithms')..."
                className="flex-1 rounded-xl border border-[#F3E8C8] bg-[#FFFDF7] px-4 py-3 text-sm text-[#1F2937] placeholder-gray-400 focus:border-[#F4B400] focus:outline-hidden focus:ring-2 focus:ring-[#F4B400]/20 disabled:opacity-60"
                aria-label="Message the AI Book Assistant"
                maxLength={500}
                autoComplete="off"
              />

              <button
                type="submit"
                disabled={isThinking || !inputValue.trim()}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4B400] text-[#1F2937] shadow-sm transition hover:bg-[#F59E0B] disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Send message"
                title="Send message"
              >
                {isThinking ? (
                  <RefreshCw size={18} className="animate-spin text-[#1F2937]" />
                ) : (
                  <Send size={18} />
                )}
              </button>
            </form>

            <div className="mt-2 flex items-center justify-between text-[11px] text-gray-400 px-1">
              <span>Press Enter to send. Shift+Enter for new line.</span>
              <span>Grounded in BookHive Catalog</span>
            </div>
          </div>
        </div>
      </PageContainer>
    </DashboardLayout>
  );
}

export default AIAssistant;

