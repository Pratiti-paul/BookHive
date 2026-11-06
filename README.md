# BookHive

AI-Powered Multi-Library Management SaaS built with the MERN stack.

---

## Google Gemini AI Integration (Backend Foundation)

BookHive integrates with the official Google Gen AI SDK (`@google/genai`) to provide a centralized, secure, and reusable AI service for book recommendations, natural-language search, and library assistance.

### 1. SDK Dependency

The backend utilizes the official Google Gen AI SDK:
```bash
npm --prefix server install @google/genai
```
- Package: `@google/genai` (v3.0.0+)
- Module Type: ESM (`import { GoogleGenAI } from "@google/genai"`)
- Lifecycle: Managed as a lazy singleton in `server/config/gemini.js`

### 2. Environment Variables

Configure the following variables in `server/.env` (refer to `server/.env.example`):

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for AI features) | None | Google AI Studio API key |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier (e.g. `gemini-2.5-flash`, `gemini-1.5-flash`) |

> **Obtaining an API Key**: Generate your key at [Google AI Studio](https://aistudio.google.com/).

### 3. Backend Setup & Startup Behavior

- **Graceful Startup**: If `GEMINI_API_KEY` is absent or unconfigured, the BookHive server still starts and functions normally. Non-AI features (books, borrowing, wishlist, reviews, seat reservations) are unaffected.
- **Controlled Error States**: If an AI prompt is executed while unconfigured, the AI service returns a structured `503 Service Unavailable` (`AI_NOT_CONFIGURED`) response rather than crashing or returning fake mock data.
- **Restarting the Backend**: When modifying `server/.env`, restart the backend server with:
  ```bash
  npm --prefix server run dev
  ```

### 4. AI Status Endpoint

Authenticated users (students, librarians, and admins) can query the AI system's readiness:

- **Endpoint**: `GET /api/ai/status`
- **Headers**: `Authorization: Bearer <jwt_token>`
- **Response Format (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "configured": true,
      "initialized": true,
      "model": "gemini-2.5-flash",
      "status": "ready",
      "message": "Gemini AI service is configured and ready."
    }
  }
  ```
- **Zero Quota Overhead**: This endpoint inspects local initialization and environment state without making billable external calls to Google servers.

### 5. Security & Protection Measures

- **No Secret Leakage**: The API key is strictly server-side and is never returned in status responses, logs, or client-facing errors.
- **Authentication Guard**: All `/api/ai/*` routes require standard BookHive JWT authentication (`protect` middleware).
- **Error Normalization**: Upstream Gemini errors (such as 429 rate limits, 401/403 authorization failures, or timeouts) are sanitized into clean, consistent HTTP responses without exposing internal stack traces.
- **Request Size Boundaries**: Prompt inputs are validated and capped at 15,000 characters to prevent request flooding.
- **Timeout Protection**: All AI calls are bounded by a timeout promise (default 25 seconds) to avoid hanging processes.
