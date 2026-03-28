 # vue-llm 智能对话（Vue + Node 全栈）

Vue-LLM 基于 Vue 3 + Vite 前端与 Node（Express）代理层，提供富文本聊天、会话管理、附件上传以及与 DeepSeek 的流式对话。API Key 仅保存在服务端环境变量中，浏览器通过同域 `/api/proxy` 访问后端转发接口。

## ✨ 主要特性

- **日夜双主题界面**：提供全新的柔和配色体系与日/夜模式切换按钮，侧边栏、消息气泡、输入区等组件均基于 CSS 变量自动适配亮暗主题，并保留 Markdown、代码高亮和表格渲染支持。
- **智能文件附件**：支持上传常见文本文件，同时内置 DOCX 与 PDF 解析流程，自动提取正文预览并附加到对话上下文中。
- **会话管理增强**：新建对话在输入内容或重命名之前不会出现在侧边栏，避免列表膨胀；删除最后一个会话时会自动创建一条新的空白对话。
- **即时串流体验**：通过 `chatStream` 接口实时展示模型输出，滚动定位、复制代码块等体验全面优化。
- **双模型一键切换**：在聊天面板中直接选择 DeepSeek Reasoner 或 DeepSeek Chat，自由平衡推理深度与响应速度。
- **持久化存储**：借助 Pinia 与 `pinia-plugin-persistedstate`，会话记录、标题和附件说明都会保存在浏览器本地，刷新不丢失。
- **多端自适应布局**：针对桌面端、平板和移动端提供分级响应式样式，桌面界面保持原样，同时在小屏幕上提供抽屉式会话栏和整屏聊天体验。

## 🗂️ 目录结构

```
vue-llm/
├── server/                 # Node 代理服务（转发 DeepSeek、生产环境托管 dist）
├── public/                 # 静态资源
├── src/
│   ├── apis/               # 调用本地代理的 API 封装
│   ├── config/             # 如 apiBase（VITE_API_BASE）
│   ├── assets/
│   ├── components/chat/
│   ├── stores/
│   ├── utils/
│   └── views/
├── package.json
├── vite.config.js
└── .env.example            # 环境变量示例（复制为 .env）
```

## 🚀 快速开始

### 环境要求

- Node.js 18+（推荐使用 LTS 版本）
- npm 9+ 或兼容的包管理工具（例如 pnpm、yarn）

### 安装依赖

```bash
npm install
```

安装过程会额外拉取 `jszip` 和 `pdfjs-dist`，用于解析 DOCX 与 PDF 文件。

### 启动开发服务器

```bash
# 仅前端（需自行处理代理，不推荐）
npm run dev

# 前端 + Node 代理（推荐）：终端 1 先配好 .env 后执行
npm run server
# 终端 2
npm run dev

# 或一条命令同时启动（依赖 concurrently）
npm run dev:full
```

Vite 会将 `/api/proxy` 转发到 `http://127.0.0.1:8787`（与 `server/index.js` 默认端口一致，可用环境变量 `PORT` 修改并同步调整 `vite.config.js` 中的 `proxy.target`）。

SSE 变体：`npm run dev-sse:full` 或分别启动 `server` 与 `dev-sse`。

### 生产构建与运行

```bash
# 构建前端静态资源
npm run build

# 用 Node 托管 dist 并提供 /v1/chat/completions 代理
npm start
```

浏览器访问 `http://127.0.0.1:8787`（或你设置的 `PORT`）。若仅用静态托管而不跑 Node，则无法对话（密钥与转发在服务端）。

仅预览构建产物（无后端）：`npm run preview`。

### 代码质量检查

```bash
npm run lint
```

命令将运行 ESLint，并自动尝试修复可修复的问题。

### 配置 DeepSeek API 密钥（服务端）

1. 在 [DeepSeek 控制台](https://platform.deepseek.com/) 创建 API Key。
2. 复制项目根目录下的 `.env.example` 为 `.env`，填写：
   ```env
   DEEPSEEK_API_KEY=sk-你的密钥
   PORT=8787
   ```
3. 不要将 `.env` 提交到版本库（已在 `.gitignore` 中忽略）。
4. 可选：在 `.env` 中设置 `VITE_API_BASE`（默认 `/api/proxy`），用于修改前端请求的后缀路径。

## 💡 功能说明

### 会话列表与标题

- 点击“新建对话”后会生成一条新的空白会话，但在发送首条消息或修改标题前不会显示在侧边栏。
- 如果用户多次点击“新建对话”仍未输入内容，会保持同一个待输入的对话，不会产生多余条目。
- 删除任意对话后，界面会自动切换到最近更新的会话；当删除最后一个会话时，会立即创建一条新的空白对话供继续使用。

### 消息展示

- 用户消息气泡使用高对比度配色，在亮暗主题下都具备良好的可读性。
- 支持 Markdown、表格、代码块与一键复制功能；AI 推理链（如有）可以折叠/展开查看。
- AI 回复新增“复制全文”“重新生成”以及删除按钮，用户与 AI 消息均支持单条删除，操作面板统一收纳在气泡顶部。
- 自动滚动逻辑根据用户交互智能判断，防止阅读历史消息时被强制滚动到底部。

### 跨端布局优化

- 桌面端沿用左右分栏界面，保证现有使用体验完全不变。
- 平板与移动端自动切换为顶部导航 + 抽屉侧栏布局，可随时展开会话列表并在点击后自动收起。
- 聊天区、输入框和按钮在小屏幕上会自动调整间距与字号，确保触控操作的准确性。

### 主题切换

- 侧边栏右上角新增“日间模式/夜间模式”按钮，一键在亮色与暗色风格之间切换。
- 主题状态会自动持久化，并在初次访问时根据操作系统偏好选择默认模式。
- 全局配色由 CSS 变量驱动，自定义主题或品牌色时可在 `src/assets/base.css` 中集中调整。

### 附件解析

- 支持 `.txt`、`.md`、`.csv`、`.json` 等纯文本文件，自动截取前 8,000 字符作为上下文。
- **DOCX 文件**：通过 `JSZip` 解压并提取 `word/document.xml` 内容，解析段落文本供模型参考。
- **PDF 文件**：利用 `pdfjs-dist` 抽取页面文字，进行去噪与拼接，同样限制在 8,000 字符以内。
- 解析失败或非文本格式的文件，会附带元信息（名称、大小、类型）与提示说明，方便人工甄别。

## 🛠️ 配置与扩展

- `src/apis/deepseek.js` / `deepseek-sse.js` 请求 `VITE_API_BASE`（默认 `/api/proxy`）下的 `/v1/chat/completions`，由 `server/index.js` 转发至 DeepSeek。
- `src/config/apiBase.js` 读取前端环境变量中的 API 前缀。
- `src/stores/session.js` 负责管理会话、推理链、显示状态等数据。若需扩展会话属性（如标签、置顶），可在该文件集中修改。
- 样式主要使用 `<style scoped>` + CSS，若希望统一主题，可在 `src/assets` 中引入全局样式或 Tailwind 等工具。

## 📦 部署建议

1. 生产环境执行 `npm run build` 后运行 `npm start`，由同一 Node 进程提供静态文件与 `/v1/chat/completions` 代理。
2. 若前端静态资源由 Nginx/CDN 托管，需将 `/v1/chat/completions` 或 `/api/proxy` 反代到 Node 服务，并在服务器环境变量中配置 `DEEPSEEK_API_KEY`。
3. 不要将 `DEEPSEEK_API_KEY` 写入前端构建产物。

## 🤝 参与贡献

欢迎提交 Issue 与 Pull Request！建议在提交前运行 `npm run lint`，并附带功能说明或截图，方便维护者快速 Review。

---

如在使用过程中遇到问题，欢迎反馈与讨论，让 Vue-LLM 变得更好用。
