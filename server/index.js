import fs from "node:fs";
import dotenv from "dotenv";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..");
const envPath = path.join(rootDir, ".env");
dotenv.config({ path: envPath });

const app = express();
const PORT = Number(process.env.PORT || 8787);

function getApiKey() {
  return (process.env.DEEPSEEK_API_KEY || "").trim();
}

// 匹配任意带 charset 的 application/json，避免 req.body 未解析
const jsonBodyParser = express.raw({
  type: (req) => (req.headers["content-type"] || "").includes("application/json"),
  limit: "20mb",
});

/**
 * 将 Web ReadableStream 写入 Express 响应（比 Readable.fromWeb 兼容性更好）
 */
async function writeWebStreamToResponse(webStream, req, res) {
  const reader = webStream.getReader();
  const onClose = () => {
    reader.cancel().catch(() => {});
  };
  req.on("close", onClose);

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value?.byteLength && !res.writableEnded) {
        res.write(Buffer.from(value));
      }
    }
  } finally {
    req.off("close", onClose);
    if (!res.writableEnded) {
      res.end();
    }
  }
}

async function proxyChatCompletions(req, res) {
  const apiKey = getApiKey();
  if (!apiKey) {
    res.status(503);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(
      JSON.stringify({
        error: {
          message:
            "服务端未读取到 DEEPSEEK_API_KEY：请在项目根目录创建 .env（可复制 .env.example），填写密钥后重启 npm run server。",
        },
      }),
    );
  }

  const bodyBuf = Buffer.isBuffer(req.body)
    ? req.body
    : Buffer.from(req.body || "");
  if (bodyBuf.length === 0) {
    console.warn("[proxy] empty body, content-type:", req.headers["content-type"]);
    res.status(400);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(
      JSON.stringify({ error: { message: "请求体为空（请确认 Content-Type 为 JSON）" } }),
    );
  }

  let upstream;
  try {
    upstream = await fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: bodyBuf,
    });
  } catch (e) {
    console.error("[proxy] upstream fetch failed:", e);
    res.status(502);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(
      JSON.stringify({ error: { message: "无法连接 DeepSeek 接口" } }),
    );
  }

  const contentType = upstream.headers.get("content-type");
  res.status(upstream.status);
  if (contentType) {
    res.setHeader("Content-Type", contentType);
  }
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");

  if (!upstream.body) {
    const text = await upstream.text();
    return res.end(text);
  }

  try {
    await writeWebStreamToResponse(upstream.body, req, res);
  } catch (e) {
    console.error("[proxy] stream pump failed:", e);
    if (!res.headersSent) {
      res.status(502);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(
        JSON.stringify({ error: { message: "转发流式响应失败" } }),
      );
    }
    if (!res.writableEnded) {
      res.destroy();
    }
  }
}

function wrapAsync(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

app.post("/v1/chat/completions", jsonBodyParser, wrapAsync(proxyChatCompletions));
app.post(
  "/api/proxy/v1/chat/completions",
  jsonBodyParser,
  wrapAsync(proxyChatCompletions),
);

app.use((err, _req, res, _next) => {
  console.error("[server] unhandled error:", err);
  if (!res.headersSent) {
    res.status(500);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        error: {
          message:
            err?.message ||
            "服务器内部错误，请查看运行 npm run server 的终端日志。",
        },
      }),
    );
  }
});

const isProd = process.env.NODE_ENV === "production";
if (isProd) {
  const distPath = path.join(rootDir, "dist");
  app.use(express.static(distPath));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/v1/") || req.path.startsWith("/api/proxy/")) {
      return next();
    }
    res.sendFile(path.join(distPath, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(
    `[server] listening on http://127.0.0.1:${PORT}${isProd ? " (production + static dist)" : ""}`,
  );
  console.log(`[server] loaded env from: ${envPath}`);
  if (!fs.existsSync(envPath)) {
    console.warn(
      `[server] 未找到 .env 文件。请执行: 复制 ${path.join(rootDir, ".env.example")} 为 ${envPath} 并填写 DEEPSEEK_API_KEY`,
    );
  } else if (!getApiKey()) {
    console.warn(
      "[server] .env 已存在但 DEEPSEEK_API_KEY 为空 — 对话接口将返回 503，请编辑 .env 后重启本进程。",
    );
  } else {
    console.log("[server] DEEPSEEK_API_KEY 已加载（长度 %d）", getApiKey().length);
  }
});
