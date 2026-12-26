import axios from "axios";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export const api = axios.create({
    baseURL: API_BASE,
    withCredentials: true,
});

api.interceptors.response.use((res) => res.data);

api.fileDownloadUrl = (fileId, inline = false) =>
    `${API_BASE}/api/files/${encodeURIComponent(fileId)}/download${inline ? "?inline=1" : ""}`;
