import mongoose from "mongoose";
import app from "./app.js";
import {
  getGeminiClient,
  isGeminiConfigured,
  getGeminiModel,
  resetGeminiClient,
} from "./config/gemini.js";
import {
  checkAIHealth,
  generateText,
  generateJSON,
  normalizeAIError,
} from "./services/aiService.js";
import { getAIStatus } from "./controllers/aiController.js";
import { protect } from "./middleware/authMiddleware.js";
import { errorHandler } from "./middleware/errorMiddleware.js";

function createMockResponse() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
}

let testFailures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    testFailures++;
  }
}

async function runTests() {
  console.log("=== Running BookHive Phase 4A Gemini AI Backend Foundation Verification ===\n");

  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;

  const mockUserId = new mongoose.Types.ObjectId();

  try {
    // -------------------------------------------------------------
    // SCENARIO 1: Server starts cleanly when GEMINI_API_KEY is missing
    // -------------------------------------------------------------
    console.log("Scenario 1: Server starts and initializes when GEMINI_API_KEY is missing");
    delete process.env.GEMINI_API_KEY;
    resetGeminiClient();

    const clientWithoutKey = getGeminiClient();
    assert(clientWithoutKey === null, "Gemini client safely returns null when key is absent");
    assert(isGeminiConfigured() === false, "isGeminiConfigured returns false when key is absent");
    assert(typeof app.listen === "function", "Express application instance is healthy and runnable");

    // -------------------------------------------------------------
    // SCENARIO 2: AI status endpoint reports configuration unavailable
    // -------------------------------------------------------------
    console.log("\nScenario 2: AI status reports unconfigured when key is missing");
    delete process.env.GEMINI_API_KEY;
    resetGeminiClient();

    const req2 = { user: { _id: mockUserId, role: "student" } };
    const res2 = createMockResponse();

    await getAIStatus(req2, res2, () => {});
    assert(res2.statusCode === 200, `Status endpoint returns 200 OK (got ${res2.statusCode})`);
    assert(res2.body?.success === true, "Response reports success: true");
    assert(res2.body?.data?.configured === false, "data.configured is false");
    assert(res2.body?.data?.initialized === false, "data.initialized is false");
    assert(res2.body?.data?.status === "unconfigured", "data.status reports 'unconfigured'");

    // -------------------------------------------------------------
    // SCENARIO 3: AI status endpoint reports configuration available when configured
    // -------------------------------------------------------------
    console.log("\nScenario 3: AI status reports ready when GEMINI_API_KEY is configured");
    process.env.GEMINI_API_KEY = "test_valid_dummy_key_12345";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    resetGeminiClient();

    const req3 = { user: { _id: mockUserId, role: "student" } };
    const res3 = createMockResponse();

    await getAIStatus(req3, res3, () => {});
    assert(res3.statusCode === 200, `Status endpoint returns 200 OK (got ${res3.statusCode})`);
    assert(res3.body?.data?.configured === true, "data.configured is true");
    assert(res3.body?.data?.initialized === true, "data.initialized is true");
    assert(res3.body?.data?.model === "gemini-2.5-flash", "data.model matches configured model");
    assert(res3.body?.data?.status === "ready", "data.status is 'ready'");

    // -------------------------------------------------------------
    // SCENARIO 4: API key is never included in the response
    // -------------------------------------------------------------
    console.log("\nScenario 4: GEMINI_API_KEY is never leaked in status responses or error messages");
    const secretKey = "SECRET_API_KEY_NEVER_LEAK_ME_777";
    process.env.GEMINI_API_KEY = secretKey;
    resetGeminiClient();

    const req4 = { user: { _id: mockUserId, role: "student" } };
    const res4 = createMockResponse();
    await getAIStatus(req4, res4, () => {});

    const serializedResponse = JSON.stringify(res4.body);
    assert(!serializedResponse.includes(secretKey), "Serialized status response does not contain the secret key");

    // Also verify normalizeAIError does not echo secret keys
    const rawErrorWithSecret = new Error(`Authentication failure for key ${secretKey}`);
    const normalizedErr = normalizeAIError(rawErrorWithSecret);
    assert(!normalizedErr.message.includes(secretKey), "Normalized error message sanitizes and redacts raw secrets");

    // -------------------------------------------------------------
    // SCENARIO 5: Unauthenticated requests are rejected
    // -------------------------------------------------------------
    console.log("\nScenario 5: Unauthenticated requests are rejected by protect middleware");
    const req5 = { headers: {} };
    const res5 = createMockResponse();
    let nextCalled = false;

    await protect(req5, res5, () => {
      nextCalled = true;
    });

    assert(res5.statusCode === 401, `Unauthenticated request returns 401 Unauthorized (got ${res5.statusCode})`);
    assert(nextCalled === false, "Next was not called for unauthenticated request");
    assert(res5.body?.message?.includes("No token provided"), "Rejection message indicates missing token");

    // -------------------------------------------------------------
    // SCENARIO 6: Gemini initialization failures handled safely
    // -------------------------------------------------------------
    console.log("\nScenario 6: Gemini initialization failures handled safely without crashing");
    delete process.env.GEMINI_API_KEY;
    resetGeminiClient();

    const healthUnconfigured = checkAIHealth();
    assert(healthUnconfigured.initialized === false, "checkAIHealth reports initialized: false without throw");

    // Attempt text generation when unconfigured
    let caughtUnconfiguredErr = null;
    try {
      await generateText({ prompt: "Test prompt" });
    } catch (err) {
      caughtUnconfiguredErr = err;
    }
    assert(caughtUnconfiguredErr !== null, "generateText throws controlled error when unconfigured");
    assert(caughtUnconfiguredErr?.statusCode === 503, "Unconfigured call throws 503 Service Unavailable");
    assert(caughtUnconfiguredErr?.code === "AI_NOT_CONFIGURED", "Error code matches AI_NOT_CONFIGURED");

    // -------------------------------------------------------------
    // SCENARIO 7: Gemini upstream errors are normalized
    // -------------------------------------------------------------
    console.log("\nScenario 7: Gemini upstream errors (rate limits, timeouts, invalid args) are normalized");

    // 7a: Rate limit (429)
    const rateLimitErr = normalizeAIError({ status: 429, message: "Resource exhausted" });
    assert(rateLimitErr.statusCode === 429, `Rate limit maps to 429 (got ${rateLimitErr.statusCode})`);
    assert(rateLimitErr.code === "AI_RATE_LIMIT", "Error code is AI_RATE_LIMIT");

    // 7b: Timeout
    const timeoutErr = normalizeAIError(new Error("Request timed out after 20000ms"));
    assert(timeoutErr.statusCode === 504, `Timeout maps to 504 (got ${timeoutErr.statusCode})`);
    assert(timeoutErr.code === "AI_TIMEOUT", "Error code is AI_TIMEOUT");

    // 7c: Prompt validation
    let emptyPromptErr = null;
    try {
      await generateText({ prompt: "   " });
    } catch (err) {
      emptyPromptErr = err;
    }
    assert(emptyPromptErr?.statusCode === 400, "Empty prompt rejected with 400 Bad Request");

    // -------------------------------------------------------------
    // SCENARIO 8: Global error middleware handles AI errors correctly
    // -------------------------------------------------------------
    console.log("\nScenario 8: Global error middleware formats AI errors into standard BookHive responses");
    const aiTestError = new Error("Gemini AI service is currently busy due to rate limits.");
    aiTestError.statusCode = 429;

    const res8 = createMockResponse();
    errorHandler(aiTestError, {}, res8, () => {});

    assert(res8.statusCode === 429, `Error handler sets 429 status (got ${res8.statusCode})`);
    assert(res8.body?.success === false, "Error response format has success: false");
    assert(res8.body?.message === aiTestError.message, "Error response message preserved accurately");

    // -------------------------------------------------------------
    // SCENARIO 9: Existing backend routes remain completely unaffected
    // -------------------------------------------------------------
    console.log("\nScenario 9: Existing backend routes remain unaffected and functional");
    const stack = app.router?.stack || app._router?.stack || [];
    const routerLayers = stack.filter((layer) => layer.name === "router");

    assert(routerLayers.length === 10, `All 10 API sub-routers are mounted in Express (got ${routerLayers.length})`);

    // Verify aiRoutes router instance
    const aiModule = await import("./routes/aiRoutes.js");
    assert(typeof aiModule.default === "function", "aiRoutes router is properly exported and valid");
    const bookModule = await import("./routes/bookRoutes.js");
    assert(typeof bookModule.default === "function", "bookRoutes router is properly exported and valid");
    const seatModule = await import("./routes/seatBookingRoutes.js");
    assert(typeof seatModule.default === "function", "seatBookingRoutes router is properly exported and valid");

  } finally {
    // Restore original environment
    if (originalApiKey) {
      process.env.GEMINI_API_KEY = originalApiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }

    if (originalModel) {
      process.env.GEMINI_MODEL = originalModel;
    } else {
      delete process.env.GEMINI_MODEL;
    }

    resetGeminiClient();
  }

  console.log("\n========================================================");
  if (testFailures === 0) {
    console.log("🎉 ALL 9 PHASE 4A GEMINI AI FOUNDATION TESTS PASSED!\n");
  } else {
    console.error(`💥 ${testFailures} TEST(S) FAILED!\n`);
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
