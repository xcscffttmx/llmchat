// src/api/deepseek.js 原版
// import axios from "axios";
// import { ElMessage } from "element-plus";

// import { DEEPSEEK_API_KEY } from "@/config/deepseekKey";

// const api = axios.create({
//   baseURL: "https://api.deepseek.com/v1",
//   timeout: 240000,
// });
// let currentAbortController = null;

// // 🔐 请求拦截器：给所有请求自动加上 Bearer Token
// api.interceptors.request.use((config) => {
//   const apiKey = (DEEPSEEK_API_KEY ?? "").trim();
//   config.headers["Authorization"] = `Bearer ${apiKey || ""}`;
//   config.headers["Content-Type"] = "application/json";
//   config.headers["Accept"] = "text/event-stream";
//   // 每次请求创建新的 AbortController
//   currentAbortController = new AbortController();
//   config.signal = currentAbortController.signal;

//   return config;
// });

// // ❗️响应拦截器：统一处理错误
// api.interceptors.response.use(
//   (res) => res,
//   (err) => {
//     if (!axios.isCancel(err)) {
//       const msg = err.response?.data?.error?.message || "网络异常";
//       ElMessage.error(msg);
//     }
//     return Promise.reject(err);
//   },
// );

// // 🌊 流式对话（核心函数）
// /**
//  * 调用 DeepSeek 接口获取流式响应。
//  * @param {Array} messages 上下文消息数组
//  * @param {Function} onChunk 内容增量回调
//  * @param {Function} onDone 完成回调
//  * @param {Function} onReasoning 推理内容回调
//  */
// export async function chatStream(
//   messages,
//   onChunk,
//   onDone,
//   onReasoning,
//   model = "deepseek-reasoner",
// ) {
//   let processedContentChunks = 0;
//   let processedReasonChunks = 0;

//   const emitTokens = (tokens, callback) => {
//     if (!callback || tokens === undefined || tokens === null) {
//       return;
//     }
//     if (Array.isArray(tokens)) {
//       tokens.forEach((token) => callback(token));
//     } else {
//       callback(tokens);
//     }
//   };

//   await api.post(
//     "/chat/completions",
//     {
//       model: model || "deepseek-reasoner",
//       messages,
//       stream: true,
//     },
//     {
//       responseType: "text",
//       onDownloadProgress(evt) {
//         const chunk = evt.event.currentTarget.response;
//         const lines = chunk
//           .split("\n")
//           .filter((line) => line.startsWith("data: "));

//         let index = 0;
//         let reasonIndex = 0;

//         for (const line of lines) {
//           if (line === "data: [DONE]") {
//             onDone?.();
//             return;
//           }

//           try {
//             const payload = JSON.parse(line.slice(6));
//             const reasoning = payload.choices?.[0]?.delta?.reasoning_content;

//             if (reasoning) {
//               if (reasonIndex >= processedReasonChunks) {
//                 emitTokens(reasoning, onReasoning);
//                 processedReasonChunks++;
//               }
//               reasonIndex++;
//             }

//             const delta = payload.choices?.[0]?.delta?.content;
//             if (delta) {
//               if (index >= processedContentChunks) {
//                 emitTokens(delta, onChunk);
//                 processedContentChunks++;
//               }
//               index++;
//             }
//           } catch (error) {
//             if (axios.isCancel(error)) {
//               onDone?.();
//             } else {
//               throw error;
//             }
//           }
//         }
//       },
//     },
//   );
// }
// export function abortStream() {
//   if (currentAbortController) {
//     currentAbortController.abort();
//     currentAbortController = null;
//   }
// }


// // 20260225修改  response错误
// // src/api/deepseek.js
// import axios from "axios";
// import { ElMessage } from "element-plus";
// import { DEEPSEEK_API_KEY } from "@/config/deepseekKey";

// // 🌟 建议后续改为后端代理地址，例如：http://localhost:3000/api
// const baseURL = "https://api.deepseek.com/v1";
// // const baseURL = "http://localhost:3000/api"; // 后端代理地址（推荐）

// const api = axios.create({
//   baseURL,
//   timeout: 240000,
// });
// let currentAbortController = null;

// // 🔐 请求拦截器：给所有请求自动加上 Bearer Token
// api.interceptors.request.use((config) => {
//   const apiKey = (DEEPSEEK_API_KEY ?? "").trim();

//   // 检查 API Key 是否为空，提前提示
//   if (!apiKey) {
//     ElMessage.error("DeepSeek API Key 未配置，请检查配置文件");
//     throw new Error("API Key 为空");
//   }

//   config.headers["Authorization"] = `Bearer ${apiKey}`;
//   config.headers["Content-Type"] = "application/json";
//   config.headers["Accept"] = "text/event-stream";

//   // 每次请求创建新的 AbortController
//   currentAbortController = new AbortController();
//   config.signal = currentAbortController.signal;

//   return config;
// });

// // ❗️响应拦截器：统一处理错误
// api.interceptors.response.use(
//   (res) => res,
//   (err) => {
//     // 取消请求不提示错误
//     if (axios.isCancel(err)) {
//       return Promise.reject(err);
//     }

//     // 针对性处理 401 错误
//     if (err.response?.status === 401) {
//       ElMessage.error("API Key 无效/过期，请检查密钥配置");
//     } else {
//       const msg = err.response?.data?.error?.message || "网络异常或请求失败";
//       ElMessage.error(msg);
//     }

//     return Promise.reject(err);
//   },
// );

// // 🌊 流式对话（核心函数）
// /**
//  * 调用 DeepSeek 接口获取流式响应。
//  * @param {Array} messages 上下文消息数组
//  * @param {Function} onChunk 内容增量回调
//  * @param {Function} onDone 完成回调
//  * @param {Function} onReasoning 推理内容回调
//  * @param {string} model 模型名称
//  */
// export async function chatStream(
//   messages,
//   onChunk,
//   onDone,
//   onReasoning,
//   model = "deepseek-reasoner",
// ) {
//   let processedContentChunks = 0;
//   let processedReasonChunks = 0;

//   const emitTokens = (tokens, callback) => {
//     if (!callback || tokens === undefined || tokens === null) {
//       return;
//     }
//     if (Array.isArray(tokens)) {
//       tokens.forEach((token) => callback(token));
//     } else {
//       callback(tokens);
//     }
//   };

//   try {
//     await api.post(
//       "/chat/completions",
//       {
//         model: model || "deepseek-reasoner",
//         messages,
//         stream: true,
//       },
//       {
//         responseType: "text",
//         onDownloadProgress(evt) {
//           // 🌟 关键修复：空值安全检查，避免读取 null 的属性
//           if (!evt?.event?.currentTarget?.response) {
//             console.warn("响应数据为空，请求可能失败");
//             return; // 直接返回，不执行后续逻辑
//           }

//           const chunk = evt.event.currentTarget.response;
//           const lines = chunk
//             .split("\n")
//             .filter((line) => line.startsWith("data: "));

//           let index = 0;
//           let reasonIndex = 0;

//           for (const line of lines) {
//             if (line === "data: [DONE]") {
//               onDone?.();
//               return;
//             }

//             try {
//               const payload = JSON.parse(line.slice(6));
//               const reasoning = payload.choices?.[0]?.delta?.reasoning_content;

//               if (reasoning) {
//                 if (reasonIndex >= processedReasonChunks) {
//                   emitTokens(reasoning, onReasoning);
//                   processedReasonChunks++;
//                 }
//                 reasonIndex++;
//               }

//               const delta = payload.choices?.[0]?.delta?.content;
//               if (delta) {
//                 if (index >= processedContentChunks) {
//                   emitTokens(delta, onChunk);
//                   processedContentChunks++;
//                 }
//                 index++;
//               }
//             } catch (error) {
//               if (axios.isCancel(error)) {
//                 onDone?.();
//               } else {
//                 console.error("解析流式数据失败：", error);
//                 // 不抛出错误，避免中断整个流程
//               }
//             }
//           }
//         },
//       },
//     );
//   } catch (error) {
//     // 捕获所有异常，确保 onDone 执行，避免页面卡死
//     console.error("chatStream 执行失败：", error);
//     onDone?.();
//     return Promise.reject(error);
//   }
// }

// // 终止流式请求
// export function abortStream() {
//   if (currentAbortController) {
//     currentAbortController.abort();
//     currentAbortController = null;
//   }
// }


// // 20260225修改2 请求可能为空
// // src/api/deepseek.js
// import axios from "axios";
// import { ElMessage } from "element-plus";

// import { DEEPSEEK_API_KEY } from "@/config/deepseekKey";

// // 创建axios实例
// const api = axios.create({
//   baseURL: "https://api.deepseek.com/v1",
//   timeout: 240000, // 4分钟超时，适配长文本响应
// });

// // 用于取消当前未完成的请求
// let currentAbortController = null;

// // 🔐 请求拦截器：自动添加认证和请求头
// api.interceptors.request.use((config) => {
//   const apiKey = (DEEPSEEK_API_KEY ?? "").trim();

//   // 验证API Key是否有效
//   if (!apiKey) {
//     ElMessage.warning("请先配置有效的DeepSeek API Key");
//   }

//   // 设置请求头
//   config.headers["Authorization"] = `Bearer ${apiKey || ""}`;
//   config.headers["Content-Type"] = "application/json";
//   config.headers["Accept"] = "text/event-stream";

//   // 取消上一次未完成的请求，避免多请求冲突
//   if (currentAbortController) {
//     currentAbortController.abort();
//   }
//   currentAbortController = new AbortController();
//   config.signal = currentAbortController.signal;

//   return config;
// });

// // ❗️响应拦截器：统一处理错误
// api.interceptors.response.use(
//   (res) => res,
//   (err) => {
//     // 取消请求不报错
//     if (!axios.isCancel(err)) {
//       const msg = err.response?.data?.error?.message || "网络异常，请求失败";
//       ElMessage.error(msg);
//     }
//     return Promise.reject(err);
//   },
// );

// // 🌊 流式对话（最终修复版）
// /**
//  * 调用 DeepSeek 接口获取流式响应
//  * @param {Array} messages 上下文消息数组，格式：[{role: "user/assistant", content: "内容"}]
//  * @param {Function} onChunk 内容增量回调，接收单个文本片段
//  * @param {Function} onDone 完成回调，无参数
//  * @param {Function} onReasoning 推理内容回调（可选）
//  * @param {String} model 模型名称（默认：deepseek-reasoner）
//  */
// export async function chatStream(
//   messages,
//   onChunk,
//   onDone,
//   onReasoning,
//   model = "deepseek-reasoner",
// ) {
//   // 增量解析核心：记录已处理的字符位置
//   let lastProcessedLength = 0;
//   // 缓存未完成的行（避免分片切割导致内容丢失）
//   let incompleteLine = "";
//   // 标记是否收到结束标识
//   let isDone = false;

//   // 安全触发回调的工具函数
//   const emitTokens = (tokens, callback) => {
//     if (!callback || isDone || tokens === undefined || tokens === null || tokens === "") {
//       return;
//     }
//     if (Array.isArray(tokens)) {
//       tokens.forEach((token) => callback(token));
//     } else {
//       callback(tokens);
//     }
//   };

//   try {
//     await api.post(
//       "/chat/completions",
//       {
//         model: model || "deepseek-reasoner",
//         messages: messages || [],
//         stream: true,
//         temperature: 0.7, // 随机性，0-1之间
//         max_tokens: 8000, // 调大最大令牌数，避免接口截断
//         stream_options: { include_usage: true }, // 确保流式输出完整
//         stop: null, // 取消默认停止符，避免提前结束
//       },
//       {
//         responseType: "text",
//         onDownloadProgress(evt) {
//           // 空值保护：无有效数据直接返回
//           if (!evt?.event?.currentTarget?.response || isDone) {
//             return;
//           }

//           // 1. 获取本次新增的内容（增量解析，避免重复处理）
//           const fullResponse = evt.event.currentTarget.response;
//           const newContent = fullResponse.slice(lastProcessedLength);
//           if (!newContent) {
//             return;
//           }

//           // 2. 更新已处理长度
//           lastProcessedLength = fullResponse.length;

//           // 3. 拼接未完成的行，处理分片数据
//           const allContent = incompleteLine + newContent;
//           const lines = allContent.split("\n");
//           incompleteLine = ""; // 先重置，后续再判断是否需要缓存

//           // 4. 逐行解析（核心修复：先处理所有行，再处理结束标识）
//           for (const line of lines) {
//             const trimmedLine = line.trim();
//             if (!trimmedLine) continue;

//             // 标记结束标识，但不立即返回
//             if (trimmedLine === "data: [DONE]") {
//               isDone = true;
//               continue;
//             }

//             // 解析有效数据行
//             if (trimmedLine.startsWith("data: ")) {
//               try {
//                 const payloadStr = trimmedLine.slice(6).trim();
//                 // 兼容不同格式的结束标识
//                 if (payloadStr === "[DONE]") {
//                   isDone = true;
//                   continue;
//                 }

//                 // 解析JSON数据
//                 const payload = JSON.parse(payloadStr);
//                 // 处理推理内容
//                 const reasoning = payload.choices?.[0]?.delta?.reasoning_content;
//                 if (reasoning) {
//                   emitTokens(reasoning, onReasoning);
//                 }

//                 // 处理回答内容（核心）
//                 const delta = payload.choices?.[0]?.delta?.content;
//                 if (delta) {
//                   emitTokens(delta, onChunk);
//                 }
//               } catch (error) {
//                 console.warn("解析流式数据行失败（不影响整体）:", error, "行内容:", line);
//                 continue; // 单个行解析失败，跳过继续处理下一行
//               }
//             }
//           }

//           // 5. 处理最后一行可能的不完整数据（非结束状态下）
//           const lastLine = lines[lines.length - 1] || "";
//           if (!isDone && lastLine && !lastLine.startsWith("data: ")) {
//             incompleteLine = lastLine;
//           }

//           // 6. 所有数据处理完毕后，触发结束回调
//           if (isDone) {
//             onDone?.();
//             // 重置状态
//             lastProcessedLength = 0;
//             incompleteLine = "";
//           }
//         },
//       },
//     );
//   } catch (error) {
//     if (!axios.isCancel(error)) {
//       console.error("流式请求异常:", error);
//       ElMessage.error("回答加载失败，请检查网络或API Key后重试");
//     }
//     // 确保异常时也触发结束回调，避免页面卡死
//     onDone?.();
//   } finally {
//     // 无论成功/失败，最终重置状态
//     lastProcessedLength = 0;
//     incompleteLine = "";
//     isDone = false;
//   }
// }

// // 🛑 取消当前流式请求
// export function abortStream() {
//   if (currentAbortController) {
//     currentAbortController.abort();
//     currentAbortController = null;
//   }
// }

// 修改3 20260225 输出流畅
// src/api/deepseek.js
import axios from "axios";
import { ElMessage } from "element-plus";

import { DEEPSEEK_API_KEY } from "@/config/deepseekKey";
// 创建axios实例
const api = axios.create({
  baseURL: "https://api.deepseek.com/v1",
  timeout: 240000,
});

// 用于取消当前未完成的请求
let currentAbortController = null;

// 🔐 请求拦截器：自动添加认证和请求头
api.interceptors.request.use((config) => {
  const apiKey = (DEEPSEEK_API_KEY ?? "").trim();
  // 验证API Key是否有效
  if (!apiKey) {
    ElMessage.warning("请先配置有效的DeepSeek API Key");
  }

  // 设置请求头
  // 配置api key鉴权
  config.headers["Authorization"] = `Bearer ${apiKey || ""}`;
  config.headers["Content-Type"] = "application/json";
  // 指定接受事件流格式
  config.headers["Accept"] = "text/event-stream";

  // 取消上一次未完成的请求，避免多请求冲突
  if (currentAbortController) {
    currentAbortController.abort();
  }
  // 创建新的AbortController实例
  currentAbortController = new AbortController();
  config.signal = currentAbortController.signal;

  // 返回配置
  return config;
});

// 🔐 响应拦截器：统一处理错误
api.interceptors.response.use(
  (res) => res,
  (err) => {
    // 取消请求不报错
    if (!axios.isCancel(err)) {
      const msg = err.response?.data?.error?.message || "网络异常，请求失败";
      ElMessage.error(msg);
      // 返回Promise.reject(err);
    }
    return Promise.reject(err);
  },
);

// 🌊 流式对话（流畅输出优化版）
/**
 * 调用 DeepSeek 接口获取流式响应（优化输出流畅度）
 * @param {Array} messages 上下文消息数组
 * @param {Function} onChunk 内容增量回调（接收合并后的文本块）
 * @param {Function} onDone 完成回调
 * @param {Function} onReasoning 推理内容回调（可选）
 * @param {String} model 模型名称（默认：deepseek-reasoner）
 */
export async function chatStream(
  messages,
  onChunk,
  onDone,
  onReasoning,
  model = "deepseek-reasoner",
) {
  // 基础状态
  let lastProcessedLength = 0;
  let incompleteLine = "";
  let isDone = false;

  // 🌟 流畅输出核心：缓冲池 + 定时渲染
  const buffer = []; // 文本缓冲池，暂存小分片
  let renderTimer = null; // 定时渲染器
  const RENDER_INTERVAL = 20; // 渲染间隔（毫秒），越小越流畅（建议50-100）
  const MIN_BUFFER_SIZE = 1; // 最小缓冲字符数，避免单字蹦出

  // 安全触发回调的工具函数
  const emitTokens = (tokens, callback) => {
    if (!callback || isDone || !tokens) return;
    buffer.push(tokens); // 先存入缓冲池，不直接渲染
  };

  // 🌟 定时合并缓冲池并渲染（核心优化）
  const renderBuffer = () => {
    if (buffer.length === 0) return;
    // 合并缓冲池内容，一次性渲染
    const mergedText = buffer.join("");
    buffer.length = 0; // 清空缓冲池
    onChunk(mergedText); // 触发渲染回调
  };

  // 启动定时渲染器
  renderTimer = setInterval(renderBuffer, RENDER_INTERVAL);

  try {
    await api.post(
      "/chat/completions",
      {
        model: model || "deepseek-reasoner",
        messages: messages || [],
        stream: true,
        temperature: 0.7,
        max_tokens: 8000,
        stream_options: { include_usage: true },
        stop: null,
      },
      {
        responseType: "text",
        // 处理流式响应（合并行、过滤空行）
        onDownloadProgress(evt) {
          // 边界保护：避免空响应或已完成状态
          if (!evt?.event?.currentTarget?.response || isDone) return;
          // 提取新增的响应内容（避免重复处理）
          const fullResponse = evt.event.currentTarget.response;
          const newContent = fullResponse.slice(lastProcessedLength);
          if (!newContent) return;

          lastProcessedLength = fullResponse.length;
          // 拼接上次未完成的行与新内容
          const allContent = incompleteLine + newContent;
          const lines = allContent.split("\n");
          incompleteLine = "";
          // 逐行解析每一段响应
          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;

            if (trimmedLine === "data: [DONE]") {
              isDone = true;
              continue;
            }

            if (trimmedLine.startsWith("data: ")) {
              try {
                const payloadStr = trimmedLine.slice(6).trim();
                if (payloadStr === "[DONE]") {
                  isDone = true;
                  continue;
                }

                const payload = JSON.parse(payloadStr);
                // 推理内容（如需流畅，也可加入缓冲）
                const reasoning = payload.choices?.[0]?.delta?.reasoning_content;
                if (reasoning) {
                  onReasoning?.(reasoning); // 推理内容一般实时展示
                }

                // 回答内容：存入缓冲池
                const delta = payload.choices?.[0]?.delta?.content;
                if (delta) {
                  emitTokens(delta, onChunk);
                }
              } catch (error) {
                console.warn("解析行失败:", error, line);
                continue;
              }
            }
          }

          const lastLine = lines[lines.length - 1] || "";
          if (!isDone && lastLine && !lastLine.startsWith("data: ")) {
            incompleteLine = lastLine;
          }

          if (isDone) {
            // 结束时清空缓冲池，确保最后内容渲染
            clearInterval(renderTimer);
            renderBuffer(); // 渲染剩余内容
            onDone?.();
            lastProcessedLength = 0;
            incompleteLine = "";
            buffer.length = 0;
          }
        },
      },
    );
  } catch (error) {
    if (!axios.isCancel(error)) {
      console.error("流式请求异常:", error);
      ElMessage.error("回答加载失败，请重试");
    }
    clearInterval(renderTimer);
    onDone?.();
  } finally {
    clearInterval(renderTimer); // 兜底清除定时器
    buffer.length = 0;
    lastProcessedLength = 0;
    incompleteLine = "";
    isDone = false;
  }
}

export function abortStream() {
  if (currentAbortController) {
    currentAbortController.abort();
    currentAbortController = null;
  }
}
