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
 * Fetch paginated library student directory with borrowing summaries.
 * GET /api/librarian/students
 *
 * @param {Object} [params] - { search, borrowStatus, page, limit, libraryId }
 */
export async function getLibraryStudents(params = {}) {
  const cleanParams = {};
  if (params.search) cleanParams.search = params.search;
  if (params.borrowStatus && params.borrowStatus !== "all") {
    cleanParams.borrowStatus = params.borrowStatus;
  }
  if (params.page) cleanParams.page = params.page;
  if (params.limit) cleanParams.limit = params.limit;
  if (params.libraryId) cleanParams.libraryId = params.libraryId;

  const response = await api.get("/librarian/students", { params: cleanParams });
  return response.data;
}

/**
 * Fetch detailed student borrowing activity scoped to librarian's library (or admin scope).
 * GET /api/librarian/students/:studentId
 *
 * @param {string} studentId
 * @param {Object} [params] - Optional { libraryId } for admins
 */
export async function getLibraryStudentDetails(studentId, params = {}) {
  const cleanParams = {};
  if (params.libraryId) cleanParams.libraryId = params.libraryId;

  const response = await api.get(`/librarian/students/${studentId}`, {
    params: cleanParams,
  });
  return response.data;
}

export default {
  getLibraryStudents,
  getLibraryStudentDetails,
};
