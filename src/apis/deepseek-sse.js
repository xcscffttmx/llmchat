import { EventSourcePolyfill } from 'eventsource-polyfill';
import { ElMessage } from "element-plus";
import { DEEPSEEK_API_KEY } from "@/config/deepseekKey";

// 用于取消当前未完成的请求
let currentEventSource = null;

// 🔐 响应拦截器：统一处理错误
const handleError = (error) => {
  console.error("SSE连接错误:", error);
  ElMessage.error("回答加载失败，请重试");
};

// 🌊 流式对话（SSE版本）
/**
 * 调用 DeepSeek 接口获取流式响应（SSE版本）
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
  // 构建请求体
  const payload = {
    model: model || "deepseek-reasoner",
    messages: messages || [],
    stream: true,
    temperature: 0.7,
    max_tokens: 8000,
    stream_options: { include_usage: true },
    stop: null,
  };

  // 验证API Key是否有效
  const apiKey = (DEEPSEEK_API_KEY ?? "").trim();
  if (!apiKey) {
    ElMessage.warning("请先配置有效的DeepSeek API Key");
    onDone?.();
    return;
  }

  // 配置 EventSource
  const eventSource = new EventSourcePolyfill('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
    },
    body: JSON.stringify(payload),
    heartbeatTimeout: 60000, // 心跳超时时间
  });

  // 流畅输出核心：缓冲池 + 定时渲染
  const buffer = []; // 文本缓冲池，暂存小分片
  let renderTimer = null; // 定时渲染器
  const RENDER_INTERVAL = 20; // 渲染间隔（毫秒）

  // 定时合并缓冲池并渲染
  const renderBuffer = () => {
    if (buffer.length === 0) return;
    const mergedText = buffer.join("");
    buffer.length = 0; // 清空缓冲池
    onChunk(mergedText); // 触发渲染回调
  };

  // 启动定时渲染器
  renderTimer = setInterval(renderBuffer, RENDER_INTERVAL);

  // 处理消息事件
  eventSource.addEventListener('message', (event) => {
    if (event.data === '[DONE]') {
      // 流结束
      clearInterval(renderTimer);
      renderBuffer(); // 渲染剩余内容
      onDone?.();
      eventSource.close();
      currentEventSource = null;
      return;
    }

    try {
      const payload = JSON.parse(event.data);
      // 处理推理内容
      const reasoning = payload.choices?.[0]?.delta?.reasoning_content;
      if (reasoning) {
        onReasoning?.(reasoning); // 推理内容实时展示
      }
      // 处理回答内容：存入缓冲池
      const delta = payload.choices?.[0]?.delta?.content;
      if (delta) {
        buffer.push(delta);
      }
    } catch (error) {
      console.warn("解析SSE数据失败:", error);
    }
  });

  // 处理错误事件
  eventSource.addEventListener('error', (error) => {
    handleError(error);
    clearInterval(renderTimer);
    onDone?.();
    eventSource.close();
    currentEventSource = null;
  });

  // 保存当前事件源
  currentEventSource = eventSource;

  // 返回一个Promise，在流结束或错误时解决
  return new Promise((resolve) => {
    const cleanup = () => {
      clearInterval(renderTimer);
      eventSource.close();
      currentEventSource = null;
      resolve();
    };

    // 监听结束事件
    eventSource.addEventListener('message', (event) => {
      if (event.data === '[DONE]') {
        cleanup();
      }
    });

    // 监听错误事件
    eventSource.addEventListener('error', cleanup);
  });
}

// 🛑 取消当前流式请求
export function abortStream() {
  if (currentEventSource) {
    currentEventSource.close();
    currentEventSource = null;
  }
}
