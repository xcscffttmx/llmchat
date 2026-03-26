// src/utils/MarkdownWorker.js

export default class MarkdownWorker {
    // 初始化 Web Worker 线程
    constructor() {
        // 创建 Web Worker 线程
        this.worker = new Worker(new URL('@/workers/markdown.worker.js', import.meta.url));
        // 存储回调函数，用于处理 Web Worker 线程返回的结果
        this.callbacks = new Map();
        this.currentId = 0;
        // 监听 Web Worker 线程返回的消息
        this.worker.onmessage = (event) => {
            const { id, result, error } = event.data;
            const callback = this.callbacks.get(id);

            if (callback) {
                if (error) {
                    callback.reject(new Error(error));
                } else {
                    callback.resolve(result);
                }
                this.callbacks.delete(id);
            }
        };
    }
    // 异步渲染 Markdown 文本
    render(raw) {
        return new Promise((resolve, reject) => {
            const id = ++this.currentId;
            this.callbacks.set(id, { resolve, reject });
            this.worker.postMessage({ id, raw });
        });
    }

    terminate() {
        this.worker.terminate();
        this.callbacks.clear();
    }
}