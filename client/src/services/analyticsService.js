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
 * Fetch consolidated librarian dashboard analytics
 *
 * @param {Object} [params]
 * @param {string} [params.period="30d"] - "7d", "30d", or "90d"
 * @param {string} [params.libraryId] - Optional library ID for admin scope
 */
export async function getLibrarianDashboardAnalytics(params = {}) {
  const cleanParams = {};
  if (params.period) cleanParams.period = params.period;
  if (params.libraryId) cleanParams.libraryId = params.libraryId;

  const response = await api.get("/analytics/librarian/dashboard", {
    params: cleanParams,
  });
  return response.data;
}

/**
 * Fetch detailed inventory analytics
 */
export async function getInventoryAnalytics(params = {}) {
  const response = await api.get("/analytics/librarian/inventory", {
    params,
  });
  return response.data;
}

/**
 * Fetch borrowing activity trends
 */
export async function getActivityAnalytics(params = {}) {
  const response = await api.get("/analytics/librarian/activity", {
    params,
  });
  return response.data;
}

/**
 * Fetch popular books and categories
 */
export async function getPopularBooksAnalytics(params = {}) {
  const response = await api.get("/analytics/librarian/popular-books", {
    params,
  });
  return response.data;
}

export default {
  getLibrarianDashboardAnalytics,
  getInventoryAnalytics,
  getActivityAnalytics,
  getPopularBooksAnalytics,
};

