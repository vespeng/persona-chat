# Persona Chat

基于 Cloudflare Workers AI 的 AI 角色聊天应用，在 `llm-chat-app-template` 模板基础上开发。通过系统提示词注入角色设定，让 AI 以指定的身份、性格和语气与访客聊天，而不是作为通用助手。

在线 Demo：https://chat.vespeng.tech

## 功能

- 角色化对话：通过系统提示词定义角色身份、性格、语气、回答方式和行为底线
- 提示词 KV 化管理：系统提示词存储在 Cloudflare KV 中，修改后无需重新部署；读取失败时降级为内置默认提示词
- 流式响应：基于 SSE 实时流式输出，兼容 Workers AI 与 OpenAI 两种响应格式
- Markdown 渲染：助手回复使用 Marked.js 渲染，支持代码块、列表、加粗等格式；用户消息按纯文本显示
- 主题切换：支持深色和浅色主题切换，并跟随系统主题变化
- 聊天交互：随机欢迎语、欢迎页过渡、输入框自动增高、回车发送
- 会话历史：保存在当前页面的内存中，刷新后清空，不需要后端存储
- 可配置：模型 ID 和页面标题可通过环境变量配置
- 移动端适配：响应式布局，移动端隐藏主题切换按钮

## 技术栈

| 类别 | 技术 |
|------|------|
| 运行时 | Cloudflare Workers |
| AI 引擎 | Workers AI (Llama 3.1 8B) |
| 语言 | TypeScript 7.1 |
| 包管理 | pnpm |
| 前端 | 原生 HTML/CSS/JavaScript + Marked.js |
| 测试工具 | Vitest |

## 快速开始

### 先决条件

- [Node.js](https://nodejs.org/) v22.19+
- [pnpm](https://pnpm.io/)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
- 拥有 Workers AI 访问权限的 Cloudflare 账户

### 安装

```bash
# 克隆仓库
git clone https://github.com/vespeng/persona-chat.git
cd persona-chat

# 安装依赖
pnpm install

# 生成 Worker 类型定义
pnpm run cf-typegen
```

### 本地开发

```bash
pnpm run dev
```

访问 http://localhost:8787 即可预览。

> 注意：本地开发期间调用 Workers AI 会访问 Cloudflare 账户，可能产生费用。

### 部署

> 如需使用 KV 存储提示词，请先在控制台创建并绑定 KV 命名空间（见下文「自定义 AI 角色」），绑定关系在控制台配置，无需修改 `wrangler.jsonc`。

```bash
pnpm run deploy
```

部署完成后即可通过 Workers 分配到的地址访问。

### 查看日志

```bash
pnpm wrangler tail
```

## 项目结构

```
persona-chat/
├── public/                  # 静态资源
│   ├── index.html           # 聊天 UI 入口
│   ├── chat.js              # 前端交互逻辑（SSE 解析、Markdown 渲染、主题切换）
│   ├── styles.css           # UI 样式 (含主题变量)
│   └── favicon.svg          # 站点图标
├── src/
│   ├── index.ts             # Worker 入口 & API 路由（含默认提示词兜底）
│   └── types.ts             # TypeScript 类型定义
├── wrangler.jsonc           # Cloudflare Workers 配置
├── pnpm-workspace.yaml      # pnpm 构建脚本许可配置
├── .env.example             # 环境变量示例（复制为 .dev.vars 可本地覆盖）
├── tsconfig.json            # TypeScript 配置
└── package.json             # 项目依赖
```

## API 接口

### POST `/api/chat`

发送聊天消息并获取流式响应。

**请求体:**

```json
{
  "messages": [
    { "role": "user", "content": "你好" }
  ]
}
```

**响应:**

- Content-Type: `text/event-stream`
- 流式返回 AI 生成的回复

**示例:**

```bash
curl -X POST https://your-worker.workers.dev/api/chat \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"你好"}]}'
```

## 自定义配置

### 环境变量配置

模型 ID 与页面标题均可通过环境变量控制，无需修改代码：

| 变量 | 说明 | 代码默认值 |
|------|------|--------|
| `MODEL_ID` | Workers AI 模型 ID | `@cf/meta/llama-3.1-8b-instruct-fp8` |
| `APP_TITLE` | 浏览器标签页标题（`<title>`） | `AI Chat` |

代码默认值定义于 `src/index.ts` 的 `DEFAULT_MODEL_ID` / `DEFAULT_APP_TITLE`。

配置优先级：

**线上（生产环境，从高到低）：**

1. **线上环境变量** - Cloudflare 控制台（Worker → 设置 → 变量），或用 `wrangler secret put <KEY>` 配置同名密钥（`wrangler.jsonc` 已启用 `keep_vars`，部署时不会覆盖平台配置）
2. **代码默认值** - 平台未配置时，使用 `src/index.ts` 中的 `DEFAULT_MODEL_ID` / `DEFAULT_APP_TITLE`

**本地开发（从高到低）：**

1. **`.dev.vars`** - 仅本地开发生效，覆盖默认值。基于示例文件创建：

   ```bash
   cp .env.example .dev.vars
   ```

   然后按需修改：

   ```bash
   MODEL_ID=@cf/meta/llama-3.1-8b-instruct-fp8
   APP_TITLE=AI Chat
   ```

2. **代码默认值** - 未创建 `.dev.vars` 时，使用 `src/index.ts` 中的 `DEFAULT_MODEL_ID` / `DEFAULT_APP_TITLE`

可用模型列表: [Workers AI Models](https://developers.cloudflare.com/workers-ai/models/)

### 自定义 AI 角色（提示词）

系统提示词存储在 Cloudflare KV 中（绑定名 `PROMPT_KV`，键 `system_prompt`），可随时更新、即时生效，无需修改代码或重新部署。

**首次使用（全程在 Cloudflare 控制台操作，无需填写 id）：**

1. **创建 KV 命名空间**：控制台 → **Workers & Pages → KV → 创建命名空间**，命名随意（如 `persona-chat-kv`）
2. **绑定到 Worker**：进入你的 Worker → **设置 → 绑定 → 添加绑定 → KV 命名空间**，变量名称填 `PROMPT_KV`，命名空间选择上一步创建的，保存后重新部署
3. **写入提示词**：回到 **KV** 页面 → 进入该命名空间 → **新建键**，键名 `system_prompt`，值粘贴提示词全文

提示词支持设置：
- 核心身份（职业背景、性格、兴趣）
- 语言风格与语气
- 回答方式与输出要求
- 行为底线与禁忌

> 更新即时生效：修改 KV 中 `system_prompt` 的值后，全球分发通常约 60 秒生效，无需重新部署。
>
> 兜底机制：KV 未绑定、读取失败或键不存在时，自动降级为 `src/index.ts` 中内置的 `DEFAULT_SYSTEM_PROMPT`（通用助手提示词）。
>
> 本地开发：控制台绑定仅线上生效。本地 `wrangler dev`（本地模式）没有该绑定，会走默认提示词；如需联调线上 KV，可用 `wrangler dev --remote`。

### 自定义 UI 样式

修改 `public/styles.css` 顶部的 CSS 变量：

```css
:root {
  --color-primary: #1E80FF;
  --color-bg: #ffffff;
  /* ... */
}
```

暗色主题的变量在 `[data-theme="dark"]` 中定义。

## NPM Scripts

| 命令 | 说明 |
|------|------|
| `pnpm run dev` | 启动本地开发服务器 |
| `pnpm run deploy` | 部署到 Cloudflare Workers |
| `pnpm run check` | 类型检查 + 部署预检 |
| `pnpm run test` | 启动 Vitest（当前仓库暂无测试用例） |
| `pnpm run cf-typegen` | 生成 Worker 类型定义 |

## 相关资源

- [Cloudflare Workers 文档](https://developers.cloudflare.com/workers/)
- [Workers AI 文档](https://developers.cloudflare.com/workers-ai/)
- [Workers AI 模型列表](https://developers.cloudflare.com/workers-ai/models/)
- [Wrangler CLI 参考](https://developers.cloudflare.com/workers/wrangler/)

## License

[MIT](LICENSE)
