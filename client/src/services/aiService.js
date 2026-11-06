import axios from "axios";
import { API_BASE_URL } from "../constants/api";

const api = axios.create({ baseURL: API_BASE_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Fetch Gemini AI configuration status and readiness
 */
export async function getAIStatus() {
  const response = await api.get("/ai/status");
  return response.data;
}

/**
 * Send a message to the AI Book Assistant
 *
 * @param {string} message - User query message
 * @param {Array} history - Array of { role: "user" | "assistant", content: string }
 */
export async function sendChatMessage(message, history = []) {
  const response = await api.post("/ai/chat", {
    message,
    history,
  });
  return response.data;
}

export default {
  getAIStatus,
  sendChatMessage,
};

