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

import { chatStream } from "@/apis/deepseek";
import AttachmentPreview from "@/components/chat/AttachmentPreview.vue";
import ChatInput from "@/components/chat/ChatInput.vue";
import { useSessionStore } from "@/stores/session";
import assistantAvatar from "@/assets/avatars/assistant.svg";
import userAvatar from "@/assets/avatars/user.svg";

defineOptions({ name: "ChatMessage" });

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
    setTimeout(() => {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }, 100);
  }
};

let autoScroll = true;

const scrollToBottom = async () => {
  if (!autoScroll) return;
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const container = getChatContainer();
  if (container) {
    container.scrollTop = container.scrollHeight;
  }
};

const scrollToBottomOnClick = async () => {
  autoScroll = true;
  showNewMessageIndicator.value = false;
  await scrollToBottom();
};

/**
 * 用户滚动、键盘等操作会取消自动滚动，避免打断阅读。
 */
const handleUserInteraction = () => {
  autoScroll = false;
  if (isTyping.value) {
    showNewMessageIndicator.value = true;
  }
};
// 监听滚动事件，判断是否需要自动滚动到底部
const handleScroll = () => {
  const container = getChatContainer();
  if (!container) return;
  const { scrollTop, scrollHeight, clientHeight } = container;
  // 用户滚动距离距离底部超过10px时，触发自动滚动，显示“新消息”提示
  if (scrollTop + clientHeight < scrollHeight - 10) {
    autoScroll = false;
    if (isTyping.value) {
      showNewMessageIndicator.value = true;
    }
  } else {
    autoScroll = true;
    showNewMessageIndicator.value = false;
  }
};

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
  clearTimeout(bufferTimer);
  flushBuffer();
  removeChatListeners();
});

/**
 * 发送消息时处理文本、附件并发起流式请求。
 */
const submit = async ({ attachments = [] } = {}) => {
  const trimmed = msg.value.trim();
  if (!trimmed && !attachments.length) return;

  const placeholder = "";
  // 用户消息加入pinia状态管理
  sessionStore.sessionpush({
    role: "user",
    content: trimmed,
    attachments,
  });
  if (shouldUseReasoner.value) {
    sessionStore.reasonadd(placeholder);
    sessionStore.reasonadd(placeholder);
  }
  msg.value = "";
  await scrollToBottom();
  // 加入空助手消息，用于接收流式响应
  const aiMessage = { role: "assistant", content: "", attachments: [] };
  sessionStore.sessionpush(aiMessage);
  isTyping.value = true;
  autoScroll = true;

  try {
    // 调用流式接口，传递回调函数
    const payloadMessages = sessionStore.getMessagesForModel();
    if (payloadMessages.length) {
      payloadMessages.pop();
    }
    await chatStream(
      payloadMessages,
      onDelta,
      handleStreamFinished,
      handleReasoningDelta,
      selectedModel.value,
    );
  } catch (error) {
    isTyping.value = false;
    aiMessage.content = "抱歉，回复生成出错";
    showNewMessageIndicator.value = false;
    flushBuffer();
    console.error(error);
  } finally {
    autoScroll = true;
  }
};

const renderMarkdown = (raw) => md.render(raw || "");

/**
 * 给代码块添加复制按钮，便于用户快速复制答案示例。
 */
const addCopyButtons = () => {
  nextTick(() => {
    const codeBlocks = document.querySelectorAll(
      `${CHAT_CONTAINER_SELECTOR} pre`,
    );
    codeBlocks.forEach((block) => {
      if (block.querySelector(".copy-btn")) return;
      const button = document.createElement("button");
      button.className = "copy-btn";
      button.innerHTML = "复制";
      button.addEventListener("click", () => {
        const code = block.querySelector("code")?.textContent ?? "";
        navigator.clipboard.writeText(code).then(() => {
          button.textContent = "已复制！";
          setTimeout(() => {
            button.textContent = "复制";
          }, 2000);
        });
      });
      block.appendChild(button);
    });
  });
};

const copyMessage = (text) => {
  navigator.clipboard.writeText((text ?? "").trim());
};

const copyMessageMarkdown = (text) => {
  navigator.clipboard.writeText(text ?? "");
};

const handleDeleteMessage = (index) => {
  sessionStore.removeMessageAt(index);
};

const handleRegenerateMessage = async (index) => {
  const target = messages.value[index];
  if (!target || target.role !== "assistant" || isTyping.value) {
    return;
  }

  sessionStore.trimMessagesFrom(index);
  const placeholder = "";
  if (shouldUseReasoner.value) {
    sessionStore.reasonadd(placeholder);
  }

  const aiMessage = { role: "assistant", content: "", attachments: [] };
  sessionStore.sessionpush(aiMessage);
  isTyping.value = true;
  autoScroll = true;

  try {
    const payloadMessages = sessionStore.getMessagesForModel();
    if (payloadMessages.length) {
      payloadMessages.pop();
    }
    await chatStream(
      payloadMessages,
      onDelta,
      handleStreamFinished,
      handleReasoningDelta,
      selectedModel.value,
    );
  } catch (error) {
    isTyping.value = false;
    aiMessage.content = "抱歉，重新生成时出错";
    showNewMessageIndicator.value = false;
    flushBuffer();
    console.error(error);
  } finally {
    autoScroll = true;
  }
};

const avatarForRole = (role) => (role === "user" ? userAvatar : assistantAvatar);

const isEditingTitle = ref(false);
const tempTitle = ref("");

/**
 * 进入标题编辑态，聚焦输入框方便直接修改。
 */
const startEditing = () => {
  tempTitle.value = sessionStore.curname;
  isEditingTitle.value = true;
  nextTick(() => {
    document.querySelector(".title-input input")?.focus();
  });
};

/**
 * 保存新的标题并同步到 Store。
 */
const saveTitle = () => {
  if (tempTitle.value.trim()) {
    sessionStore.updateTitle(tempTitle.value.trim());
  }
  isEditingTitle.value = false;
};

/**
 * 取消编辑，恢复原始标题。
 */
const cancelEditing = () => {
  isEditingTitle.value = false;
};

const toggleReason = (index) => {
  sessionStore.qiehuan(index);
};

const reasoningText = (index) => reasoningList.value[index] ?? "";
const shouldDisplayReason = (index) => {
  const text = reasoningText(index);
  return text.trim() && (reasonVisibility.value[index] ?? false);
};

const selecthistory = (name) => {
  flushBuffer();
  sessionStore.selecthistory(name);
};

defineExpose({ selecthistory });
</script>

<template>
  <div class="header">
    <button
      class="collapse-button"
      type="button"
      @click="$emit('toggleCollapse')"
      aria-label="收起/展开侧边栏"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2.34814C14.1681 2.34815 16.1541 2.5194 17.7266 2.71729C19.9228 2.99386 21.6336 4.6505 21.9365 6.84326C22.1348 8.27942 22.2998 10.0576 22.2998 11.9897L22.293 12.7065C22.2586 14.3608 22.11 15.8796 21.9365 17.1362L21.9043 17.3394C21.5266 19.4306 19.8544 20.9943 17.7266 21.2622L17.1182 21.3354C15.655 21.5007 13.8972 21.6313 12 21.6313L11.1963 21.6235C9.60727 21.5932 8.13685 21.4771 6.88281 21.3354L6.27441 21.2622C4.14651 20.9944 2.47444 19.4306 2.09668 17.3394L2.06445 17.1362C1.89094 15.8796 1.74241 14.3608 1.70801 12.7065L1.7002 11.9897C1.7002 10.2992 1.82671 8.72665 1.99121 7.39795L2.06445 6.84326C2.358 4.71896 3.97189 3.09718 6.06934 2.74658L6.27441 2.71729C7.84675 2.51943 9.83216 2.34815 12 2.34814ZM12 3.94775C11.1526 3.94776 10.333 3.9749 9.55664 4.02002V19.9575C10.3331 20.0026 11.1526 20.0317 12 20.0317C14.0865 20.0317 16.0039 19.8669 17.5264 19.6753C19.0197 19.4873 20.1497 18.3774 20.3516 16.9165C20.5422 15.5358 20.7002 13.833 20.7002 11.9897C20.7002 10.1466 20.5422 8.44376 20.3516 7.06299C20.1498 5.60195 19.0198 4.49225 17.5264 4.3042C16.0039 4.11262 14.0865 3.94776 12 3.94775ZM7.95703 4.14209C7.43063 4.19132 6.93406 4.24626 6.47363 4.3042C4.9801 4.49218 3.85116 5.60188 3.64941 7.06299C3.45879 8.44379 3.2998 10.1465 3.2998 11.9897C3.29983 13.833 3.45878 15.5357 3.64941 16.9165C3.85135 18.3774 4.98027 19.4873 6.47363 19.6753C6.934 19.7332 7.43071 19.7862 7.95703 19.8354V4.14209Z" fill="currentColor"></path>
      </svg>
    </button>
    <div class="header-title">
      <template v-if="!isEditingTitle">
        {{ sessionStore.curname }}
        <el-icon @click="startEditing"><EditPen /></el-icon>
      </template>
      <template v-else>
        <el-input
          v-model="tempTitle"
          class="title-input"
          size="small"
          @keyup.enter="saveTitle"
          @blur="saveTitle"
        />
        <el-icon @click="cancelEditing"><Close /></el-icon>
      </template>
    </div>
    <el-select
      v-model="selectedModel"
      size="small"
      class="model-select"
      :disabled="isTyping"
      placeholder="选择模型"
      :teleported="false"
    >
      <el-option
        v-for="option in modelOptions"
        :key="option.value"
        :label="option.label"
        :value="option.value"
      />
    </el-select>
  </div>
<!-- 动态滚动消息列表 -->
  <DynamicScroller
    class="content"
    :items="messages"
    :min-item-size="120"
    key-field="_key"
    :key="sessionStore.curname"
  >
    <template #default="{ item, index, active }">
      <DynamicScrollerItem
        :item="item"
        :active="active"
        :data-index="index"
        :size-dependencies="[item.content, reasoningText(index), shouldDisplayReason(index)]"
      >
        <div
          class="message-row"
          :class="item.role === 'user' ? 'is-user' : 'is-assistant'"
        >
          <div
            class="message"
            :class="item.role === 'user' ? 'user-message' : 'assistant-message'"
          >
            <div v-if="reasoningText(index).trim()" class="reasoning-header">
              <span>思考过程</span>
              <button class="reason-toggle" @click="toggleReason(index)">
                {{ shouldDisplayReason(index) ? '收起' : '展开' }}
              </button>
            </div>

            <div v-if="shouldDisplayReason(index)" class="reasoning-body">
              {{ reasoningText(index) }}
            </div>

            <div class="message-body" v-html="renderMarkdown(item.content)"></div>

            <AttachmentPreview
              v-if="item.attachments?.length"
              :attachments="item.attachments"
            />
          </div>
          <div class="message-actions" :class="{ 'user-actions': item.role === 'user' }">
            <el-tooltip content="复制纯文本" placement="top">
              <button @click="copyMessage(item.content)" class="action-btn">
                <el-icon><CopyDocument /></el-icon>
              </button>
            </el-tooltip>
            <el-tooltip
              v-if="item.role === 'assistant'"
              content="复制全文"
              placement="top"
            >
              <button
                @click="copyMessageMarkdown(item.content)"
                class="action-btn"
              >
                <el-icon><DocumentCopy /></el-icon>
              </button>
            </el-tooltip>
            <el-tooltip
              v-if="item.role === 'assistant'"
              content="重新回复"
              placement="top"
            >
              <button @click="handleRegenerateMessage(index)" class="action-btn">
                <el-icon><RefreshRight /></el-icon>
              </button>
            </el-tooltip>
            <el-tooltip content="删除此消息" placement="top">
              <button @click="handleDeleteMessage(index)" class="action-btn">
                <el-icon><Delete /></el-icon>
              </button>
            </el-tooltip>
          </div>
        </div>
      </DynamicScrollerItem>
    </template>
  </DynamicScroller>

  <!-- 输入区：同时支持文本、文件上传与语音输入 -->
  <ChatInput v-model:msg="msg" v-model:isTyping="isTyping" @submit="submit" />

  <!-- 新消息指示器 -->
  <div
    v-if="showNewMessageIndicator"
    class="new-message-indicator"
    @click="scrollToBottomOnClick"
  >
    新消息
  </div>
</template>

<style scoped>
.header {
  padding: 18px 24px;
  background: var(--color-panel);
  border-bottom: 1px solid var(--color-border);
  font-size: 18px;
  font-weight: 600;
  color: var(--color-heading);
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-title {
  flex: 1;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.model-select {
  width: 220px;
}

.collapse-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  cursor: pointer;
  color: var(--color-text-secondary);
  transition: all 0.2s ease;
}

.collapse-button:hover {
  background: var(--color-toolbar-bg);
  color: var(--color-heading);
  transform: translateX(2px);
}

.header .el-icon {
  cursor: pointer;
  color: var(--color-muted);
  transition: color 0.2s ease;
}

.header .el-icon:hover {
  color: var(--color-heading);
}

.title-input {
  width: 220px;
  max-width: 60%;
}

.content {
  flex: 1;
  overflow-y: auto;
  background: var(--color-panel-alt);
  padding: 32px 12%;
}

.message-row {
  display: flex;
  align-items: flex-start;
  gap: 0;
  margin-bottom: 24px;
}

.message-row.is-user {
  flex-direction: row-reverse;
  justify-content: flex-end;
  width: 100%;
}

.message-row.is-user .message {
  align-self: flex-end;
  margin-left: auto;
  margin-right: 0;
}

.message-row.is-assistant .message {
  align-self: flex-start;
}

.message-avatar {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: var(--color-surface);
  padding: 6px;
  box-shadow: var(--shadow-soft);
}

.message {
  max-width: 70%;
  width: fit-content;
  padding: 18px 22px;
  border-radius: 20px;
  position: relative;
  box-shadow: var(--shadow-soft);
  animation: fadeIn 0.3s ease;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  word-break: break-word;
  color: var(--color-text-primary);
  transition: all 0.2s ease;
}

.message:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-strong);
}

.message.user-message {
  background: #e0f2fe;
  color: #0369a1;
  border: 1px solid #bae6fd;
  box-shadow: 0 4px 12px rgba(56, 189, 248, 0.2);
  padding: 8px 14px;
  max-width: fit-content;
  width: auto;
  line-height: 1.4;
}

.message.assistant-message {
  background: transparent;
  color: var(--color-text-primary);
  border: none;
  box-shadow: none;
  padding: 0;
  margin: 0;
  max-width: 100%;
}

.message-row.is-user .action-btn {
  background: rgba(255, 255, 255, 0.7);
  color: #0369a1;
}

.message-row.is-user .action-btn:hover {
  background: rgba(255, 255, 255, 0.9);
  color: #0284c7;
}

.message-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 1;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
}

/* 用户消息的操作按钮样式 */
.message-actions.user-actions {
  display: flex;
  position: absolute;
  right: -80px;
  top: 50%;
  transform: translateY(-50%);
  opacity: 0;
  transition: opacity 0.2s ease;
  margin-top: 0;
  padding-top: 0;
  border-top: none;
  background: var(--color-surface);
  padding: 8px;
  border-radius: 8px;
  box-shadow: var(--shadow-soft);
  border: 1px solid var(--color-border);
}

/* 鼠标经过用户消息时显示操作按钮 */
.message-row.is-user:hover .message-actions.user-actions {
  opacity: 1;
}

/* AI消息的操作按钮样式 */
.message-row.is-assistant .message-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 1;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  position: static;
  transform: none;
  background: none;
  padding: 0;
  border-radius: 0;
  box-shadow: none;
  border: none;
}

/* 为用户消息框添加相对定位，以便操作按钮的绝对定位生效 */
.message-row.is-user {
  display: flex;
  flex-direction: column;
  /* position: relative;
  padding-right: 80px; */
}

/* 为AI消息框添加适当的布局 */
.message-row.is-assistant {
  display: flex;
  flex-direction: column;
}

.action-btn {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 8px;
  background: var(--color-glass-effect);
  color: var(--color-muted);
  cursor: pointer;
  transition: all 0.2s ease;
  backdrop-filter: var(--color-glass-backdrop);
}

.action-btn:hover {
  background: var(--color-toolbar-hover-bg);
  color: var(--color-text-primary);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.message-row.is-user .action-btn {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(249, 250, 251, 0.8);
}

.message-row.is-user .action-btn:hover {
  background: rgba(255, 255, 255, 0.18);
  color: var(--color-accent-contrast);
}

.reasoning-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--color-reasoning-surface);
  color: inherit;
  font-size: 13px;
  margin-bottom: 8px;
}

.reason-toggle {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.reason-toggle:hover {
  text-decoration: underline;
}

.reasoning-body {
  padding: 12px;
  border-radius: 10px;
  background: var(--color-reasoning-contrast);
  border: 1px solid var(--color-reasoning-border);
  margin-bottom: 12px;
  font-size: 14px;
  line-height: 1.6;
  color: inherit;
}

.message.user-message .reasoning-header,
.message.user-message .reasoning-body {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.22);
}

.message-body :deep(p) {
  margin: 0.5em 0;
}

.message-body :deep(a) {
  color: var(--color-link);
}

.message-body :deep(a:hover) {
  text-decoration: underline;
  color: var(--color-link-hover);
}

.message-body :deep(code:not(.hljs)) {
  background: var(--color-code-surface);
  padding: 0.2em 0.4em;
  border-radius: 4px;
}

.content :deep(pre) {
  position: relative;
  background: var(--color-code-surface);
  border: 1px solid var(--color-code-border);
  border-radius: 12px;
  padding: 20px;
  margin: 20px 0;
  overflow-x: auto;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
  transition: all 0.2s ease;
}

.content :deep(pre):hover {
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
  transform: translateY(-1px);
}

.content :deep(code.hljs) {
  background: transparent;
  padding: 0;
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 14px;
  line-height: 1.5;
  color: var(--color-text-primary);
}

.content :deep(pre)::before {
  content: "代码";
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-code-label);
  margin-bottom: 12px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.content :deep(.copy-btn) {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 6px 12px;
  border-radius: 8px;
  background: var(--color-copy-button-bg);
  color: var(--color-accent-contrast);
  border: none;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.content :deep(.copy-btn:hover) {
  background: var(--color-copy-button-hover);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.new-message-indicator {
  position: fixed;
  bottom: 80px;
  right: 24px;
  background: var(--color-gradient-primary);
  color: var(--color-accent-contrast);
  padding: 10px 20px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(59, 130, 246, 0.3);
  transition: all 0.3s ease;
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  animation: pulse 2s infinite;
}

.new-message-indicator:hover {
  transform: translateY(-3px);
  box-shadow: 0 12px 32px rgba(59, 130, 246, 0.4);
  background: var(--color-gradient-secondary);
}

@keyframes pulse {
  0% {
    box-shadow: 0 8px 24px rgba(59, 130, 246, 0.3);
  }
  50% {
    box-shadow: 0 12px 32px rgba(59, 130, 246, 0.4);
  }
  100% {
    box-shadow: 0 8px 24px rgba(59, 130, 246, 0.3);
  }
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

::-webkit-scrollbar {
  width: 6px;
}

::-webkit-scrollbar-track {
  background: var(--color-scroll-track);
  border-radius: 3px;
}

::-webkit-scrollbar-thumb {
  background: var(--color-scroll-thumb);
  border-radius: 3px;
}

::-webkit-scrollbar-thumb:hover {
  background: var(--color-scroll-thumb-hover);
}

@media (max-width: 960px) {
  .content {
    padding: 24px 24px;
  }

  .message {
    max-width: 85%;
  }
}

@media (max-width: 640px) {
  .content {
    padding: 20px 16px;
  }

  .message-row {
    gap: 12px;
  }

  .message {
    max-width: 100%;
  }
}

@media (max-width: 480px) {
  .header {
    padding: 14px 18px;
    font-size: 16px;
  }

  .title-input {
    width: 180px;
  }

  .content {
    padding: 18px 12px;
  }

  .message-avatar {
    width: 36px;
    height: 36px;
    padding: 4px;
  }

  .message {
    padding: 14px 16px;
  }

  .message-actions {
    gap: 4px;
  }
}
</style>
