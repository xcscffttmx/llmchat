<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  onUpdated,
  ref,
  watch,
  watchEffect,
} from "vue";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import "highlight.js/styles/github.css";
import { markdownItTable } from "markdown-it-table";
import {
  CopyDocument,
  EditPen,
  Close,
  Delete,
  RefreshRight,
  DocumentCopy,
} from "@element-plus/icons-vue";
import { DynamicScroller, DynamicScrollerItem } from "vue-virtual-scroller";

import { chatStream } from "@/apis/deepseek-sse";
import AttachmentPreview from "@/components/chat/AttachmentPreview.vue";
import ChatInput from "@/components/chat/ChatInput.vue";
import { useSessionStore } from "@/stores/session";
import assistantAvatar from "@/assets/avatars/assistant.svg";
import userAvatar from "@/assets/avatars/user.svg";

defineOptions({ name: "ChatMessageSSE" });

const sessionStore = useSessionStore();
const msg = ref("");
const isTyping = ref(false);
const showNewMessageIndicator = ref(false);

const selectedModel = computed({
  get: () => sessionStore.model,
  set: (value) => sessionStore.setModel(value),
});

const modelOptions = computed(() => sessionStore.modelOptions);
const shouldUseReasoner = computed(
  () => selectedModel.value === "deepseek-reasoner",
);

/**
 * 读取当前会话的消息记录，并保持响应式更新。
 */
const messages = computed(() => sessionStore.getcurmsgs());
/**
 * 深度推理模型的思考链内容，按会话隔离。
 */
const reasoningList = computed(
  () => sessionStore.reason[sessionStore.curname] ?? [],
);
/**
 * 控制每条思考链是否展开显示。
 */
const reasonVisibility = computed(
  () => sessionStore.showreason[sessionStore.curname] ?? [],
);

watch(
  () => sessionStore.curname,
  async () => {
    // 切换会话后自动回到底部并隐藏“新消息”提示
    autoScroll = true;
    showNewMessageIndicator.value = false;
    await forceScrollToBottom();
  },
);

/**
 * 配置 Markdown 渲染器，支持代码高亮、表格等格式。
 */
const md = new MarkdownIt({
  highlight: (code, lang) => {
    const validLang = !!(lang && hljs.getLanguage(lang));
    const highlighted = validLang
      ? hljs.highlight(code, { language: lang }).value
      : hljs.highlightAuto(code).value;
    return `<pre><code class="hljs ${validLang ? `language-${lang}` : ""}">${highlighted}</code></pre>`;
  },
  html: true,
  linkify: true,
  breaks: true,
  typographer: true,
  tables: true,
});

md.use(markdownItTable);

const CHAT_CONTAINER_SELECTOR = ".content";
const CHAT_EVENTS = ["wheel", "touchstart", "mousedown", "keydown"];

const getChatContainer = () => document.querySelector(CHAT_CONTAINER_SELECTOR);

/**
 * 强制滚动到底部，用于会话切换或初始化场景。
 */
const forceScrollToBottom = async () => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 200));
  const container = getChatContainer();
  if (container) {
    container.scrollTop = container.scrollHeight;
  }
};

/**
 * 平滑滚动到底部，用于新增消息时的自然过渡。
 */
const scrollToBottom = () => {
  if (!autoScroll) return;
  const container = getChatContainer();
  if (!container) return;
  container.scrollTop = container.scrollHeight;
};

/**
 * 当用户开始手动滚动时，暂停自动滚动，避免干扰阅读。
 */
let autoScroll = true;
const handleUserInteraction = () => {
  autoScroll = false;
  showNewMessageIndicator.value = false;
};

/**
 * 监听滚动事件，在接近底部时恢复自动滚动。
 */
const handleScroll = () => {
  const container = getChatContainer();
  if (!container) return;
  const { scrollTop, scrollHeight, clientHeight } = container;
  const distanceToBottom = scrollHeight - scrollTop - clientHeight;
  if (distanceToBottom < 100) {
    autoScroll = true;
    showNewMessageIndicator.value = false;
  }
};

/**
 * 注册聊天容器的事件监听器。
 */
const registerChatListeners = () => {
  const container = getChatContainer();
  if (!container) return;
  CHAT_EVENTS.forEach((event) =>
    container.addEventListener(event, handleUserInteraction, { passive: true }),
  );
  container.addEventListener("scroll", handleScroll, { passive: true });
};

const removeChatListeners = () => {
  const container = getChatContainer();
  if (!container) return;
  CHAT_EVENTS.forEach((event) =>
    container.removeEventListener(event, handleUserInteraction),
  );
  container.removeEventListener("scroll", handleScroll);
};

const pendingDeltas = ref("");
let bufferTimer = null;

/**
 * 累积模型返回的增量内容，避免频繁更新造成性能问题。
 */
const flushBuffer = () => {
  if (!pendingDeltas.value) return;
  sessionStore.adddelta(pendingDeltas.value);
  pendingDeltas.value = "";
  scrollToBottom();
};

const onDelta = (delta) => {
  pendingDeltas.value += delta;
  if (!bufferTimer) {
    bufferTimer = setTimeout(() => {
      flushBuffer();
      bufferTimer = null;
    }, 200);
  }
};

const handleReasoningDelta = (delta) => {
  if (!shouldUseReasoner.value) {
    return;
  }
  sessionStore.add(delta);
  scrollToBottom();
};

const handleStreamFinished = () => {
  isTyping.value = false;
  flushBuffer();
  showNewMessageIndicator.value = false;
};

watchEffect(() => {
  if (!isTyping.value) {
    flushBuffer();
  }
});

onMounted(async () => {
  addCopyButtons();
  await forceScrollToBottom();
  registerChatListeners();
});

onUpdated(() => {
  addCopyButtons();
});

onBeforeUnmount(() => {
  removeChatListeners();
});

const selecthistory = (conversation) => {
  sessionStore.curname = conversation.name;
};

const addCopyButtons = () => {
  nextTick(() => {
    const codeBlocks = document.querySelectorAll(".content pre code");
    codeBlocks.forEach((block) => {
      if (!block.parentElement.querySelector(".copy-btn")) {
        const button = document.createElement("button");
        button.className = "copy-btn";
        button.textContent = "复制";
        button.onclick = () => {
          navigator.clipboard.writeText(block.textContent);
          button.textContent = "已复制";
          setTimeout(() => {
            button.textContent = "复制";
          }, 1500);
        };
        block.parentElement.style.position = "relative";
        block.parentElement.appendChild(button);
      }
    });
  });
};

const handleSubmit = async (data) => {
  const content = msg.value.trim();
  if (!content && (!data || !data.attachments || data.attachments.length === 0)) return;

  // 构建包含附件信息的消息内容
  let fullContent = content;
  if (data && data.attachments && data.attachments.length > 0) {
    const attachmentTexts = data.attachments.map((attach) => {
      let attachmentText = `[附件] ${attach.name}`;
      if (attach.body) {
        attachmentText += `\n\n${attach.body}`;
      }
      if (attach.note) {
        attachmentText += `\n\n${attach.note}`;
      }
      return attachmentText;
    });
    fullContent += "\n\n" + attachmentTexts.join("\n\n");
  }

  // 清空输入并添加用户消息
  msg.value = "";
  sessionStore.addmsg({
    role: "user",
    content: fullContent,
  });

  isTyping.value = true;
  showNewMessageIndicator.value = false;
  scrollToBottom();

  try {
    // 调用 SSE 版本的 chatStream
    await chatStream(
      sessionStore.getcurmsgs(),
      onDelta,
      handleStreamFinished,
      handleReasoningDelta,
      selectedModel.value
    );
  } catch (error) {
    console.error("聊天流错误:", error);
    isTyping.value = false;
    showNewMessageIndicator.value = false;
  }
};
</script>

<template>
  <div class="chat-message">
    <div class="header">
      <div class="header-left">
        <h1 class="title">
          {{ sessionStore.curname || "DeepSeek 对话" }}
        </h1>
        <div class="model-selector">
          <el-select v-model="selectedModel" class="model-select">
            <el-option
              v-for="option in modelOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </div>
      </div>
      <div class="header-right">
        <button
          class="refresh-button"
          type="button"
          @click="sessionStore.regenerateLastResponse"
          :disabled="isTyping"
        >
          <el-icon><RefreshRight /></el-icon>
          <span>重新生成</span>
        </button>
      </div>
    </div>
    <div class="content">
      <DynamicScroller
        :items="messages"
        :min-item-size="80"
        class="message-list"
      >
        <template #default="{ item, index }">
          <DynamicScrollerItem
            :item="item"
            :active="true"
            :size-dependencies="[item.content]"
            :data-index="index"
            class="message-item"
          >
            <div
              class="message"
              :class="{ 'message-user': item.role === 'user' }"
            >
              <div class="message-avatar">
                <img
                  :src="item.role === 'user' ? userAvatar : assistantAvatar"
                  :alt="item.role"
                />
              </div>
              <div class="message-content">
                <div class="message-bubble">
                  <div v-if="item.role === 'assistant' && shouldUseReasoner" class="reasoning-toggle">
                    <button
                      type="button"
                      class="reasoning-button"
                      @click="sessionStore.toggleReasonVisibility(index)"
                    >
                      <el-icon><EditPen /></el-icon>
                      <span>{{ reasonVisibility[index] ? "隐藏思考" : "显示思考" }}</span>
                    </button>
                    <div
                      v-if="reasonVisibility[index] && reasoningList[index]"
                      class="reasoning-content"
                    >
                      <div
                        v-for="(reason, idx) in reasoningList[index]"
                        :key="idx"
                        class="reasoning-item"
                      >
                        {{ reason }}
                      </div>
                    </div>
                  </div>
                  <div v-html="md.render(item.content)"></div>
                  <AttachmentPreview :attachments="item.attachments" />
                </div>
              </div>
            </div>
          </DynamicScrollerItem>
        </template>
      </DynamicScroller>
      <div v-if="isTyping" class="typing-indicator">
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
      </div>
      <div
        v-if="showNewMessageIndicator"
        class="new-message-indicator"
        @click="forceScrollToBottom"
      >
        新消息
      </div>
    </div>
    <ChatInput
      v-model:msg="msg"
      v-model:isTyping="isTyping"
      @submit="handleSubmit"
    />
  </div>
</template>

<style scoped>
.chat-message {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-panel-alt);
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  background: var(--color-panel);
  border-bottom: 1px solid var(--color-border);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.title {
  font-size: 18px;
  font-weight: 600;
  color: var(--color-heading);
  margin: 0;
}

.model-selector {
  display: flex;
  align-items: center;
}

.model-select {
  width: 200px;
}

.header-right {
  display: flex;
  align-items: center;
}

.refresh-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.refresh-button:hover:not(:disabled) {
  background: var(--color-toolbar-bg);
  color: var(--color-accent-strong);
  border-color: var(--color-accent);
}

.refresh-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
  scroll-behavior: smooth;
}

.content::-webkit-scrollbar {
  width: 6px;
}

.content::-webkit-scrollbar-track {
  background: var(--color-scroll-track);
  border-radius: 3px;
}

.content::-webkit-scrollbar-thumb {
  background: var(--color-scroll-thumb);
  border-radius: 3px;
}

.content::-webkit-scrollbar-thumb:hover {
  background: var(--color-scroll-thumb-hover);
}

.message-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.message-item {
  margin-bottom: 0;
}

.message {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.message-user {
  flex-direction: row-reverse;
}

.message-avatar {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  overflow: hidden;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
}

.message-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.message-content {
  flex: 1;
  max-width: 70%;
}

.message-user .message-content {
  display: flex;
  justify-content: flex-end;
}

.message-bubble {
  padding: 16px 20px;
  border-radius: 16px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
  line-height: 1.6;
  font-size: 15px;
  color: var(--color-text-primary);
  position: relative;
}

.message-user .message-bubble {
  background: var(--color-bubble-user);
  color: var(--color-accent-contrast);
  border: 1px solid var(--color-bubble-user-border);
}

.reasoning-toggle {
  margin-bottom: 12px;
}

.reasoning-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--color-reasoning-border);
  background: var(--color-reasoning-surface);
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.reasoning-button:hover {
  background: var(--color-toolbar-bg);
  color: var(--color-accent-strong);
  border-color: var(--color-accent);
}

.reasoning-content {
  margin-top: 8px;
  padding: 12px;
  border-radius: 8px;
  background: var(--color-reasoning-surface);
  border: 1px solid var(--color-reasoning-border);
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text-secondary);
}

.reasoning-item {
  margin-bottom: 8px;
}

.reasoning-item:last-child {
  margin-bottom: 0;
}

.content :deep(pre) {
  margin: 12px 0;
  padding: 12px;
  border-radius: 8px;
  background: var(--color-code-surface);
  border: 1px solid var(--color-code-border);
  overflow-x: auto;
  position: relative;
}

.content :deep(code) {
  font-family: 'Fira Code', 'Consolas', 'Monaco', 'Courier New', monospace;
  font-size: 14px;
  color: var(--color-text-primary);
}

.content :deep(pre)::before {
  content: "代码";
  display: block;
  font-size: 12px;
  color: var(--color-code-label);
  margin-bottom: 8px;
}

.content :deep(.copy-btn) {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--color-copy-button-bg);
  color: var(--color-accent-contrast);
  border: none;
  cursor: pointer;
  font-size: 12px;
}

.content :deep(.copy-btn:hover) {
  background: var(--color-copy-button-hover);
}

.new-message-indicator {
  position: fixed;
  bottom: 80px;
  right: 24px;
  background: var(--color-new-indicator-bg);
  color: var(--color-accent-contrast);
  padding: 8px 18px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
  box-shadow: var(--shadow-strong);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.new-message-indicator:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-strong);
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.vue-recycle-scroller__item-view {
  margin: 0 !important;
}

.content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0;
  background: var(--color-table-bg);
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--color-table-border);
  font-size: 14px;
}

.content :deep(th),
.content :deep(td) {
  padding: 12px 16px;
  text-align: left;
  border-bottom: 1px solid var(--color-table-border);
}

.content :deep(th) {
  background: var(--color-table-header-bg);
  font-weight: 600;
  color: var(--color-heading);
}

.content :deep(tr:last-child td) {
  border-bottom: none;
}

.typing-indicator {
  display: flex;
  gap: 4px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  width: fit-content;
  margin-top: 12px;
}

.typing-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-muted);
  animation: typing 1.4s infinite ease-in-out both;
}

.typing-dot:nth-child(1) {
  animation-delay: -0.32s;
}

.typing-dot:nth-child(2) {
  animation-delay: -0.16s;
}

@keyframes typing {
  0%,
  80%,
  100% {
    transform: scale(0);
  }
  40% {
    transform: scale(1);
  }
}

@media (max-width: 768px) {
  .header {
    padding: 12px 16px;
  }

  .header-left {
    gap: 12px;
  }

  .title {
    font-size: 16px;
  }

  .model-select {
    width: 160px;
  }

  .content {
    padding: 16px;
  }

  .message-content {
    max-width: 85%;
  }

  .message-bubble {
    padding: 12px 16px;
    font-size: 14px;
  }
}
</style>