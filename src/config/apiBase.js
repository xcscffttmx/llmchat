/** 浏览器请求的后端代理前缀（开发时由 Vite 转发到 Node，生产可与站点同域） */
export const API_PROXY_BASE = import.meta.env.VITE_API_BASE ?? "/api/proxy";
