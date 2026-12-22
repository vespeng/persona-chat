/**
 * LLM Chat App Frontend
 *
 * Handles the chat UI interactions and communication with the backend API.
 */

// ===================== Theme Toggle =====================
// 初始主题由 <head> 内联脚本设置，此处仅监听系统主题变化。
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
	const newTheme = e.matches ? "dark" : "light";
	document.documentElement.setAttribute("data-theme", newTheme);
	localStorage.setItem("theme", newTheme);
});

let themeAnimation = null;

document.getElementById("theme-toggle").addEventListener("click", function () {
	const html = document.documentElement;
	const isDark = html.getAttribute("data-theme") === "dark";
	const newTheme = isDark ? "light" : "dark";
	const overlay = document.getElementById("theme-overlay");

	if (themeAnimation) {
		themeAnimation.cancel();
		themeAnimation = null;
	}

	// 从 CSS 变量读取切换前后的背景色，避免在脚本中硬编码颜色
	const oldBg = getComputedStyle(html).getPropertyValue("--color-bg").trim();
	document.body.classList.add("theme-transitioning");
	html.setAttribute("data-theme", newTheme);
	localStorage.setItem("theme", newTheme);
	const newBg = getComputedStyle(html).getPropertyValue("--color-bg").trim();

	// 同时设置页面背景与遮罩层颜色，由遮罩动画揭示新主题
	html.style.backgroundColor = newBg;
	document.body.style.backgroundColor = "transparent";
	overlay.style.backgroundColor = oldBg;

	// 浅色转深色从右下角扩散，深色转浅色从左上角扩散
	const circleCenter = isDark ? "0% 0%" : "100% 100%";

	overlay.style.clipPath = `circle(150% at ${circleCenter})`;
	overlay.style.display = "block";

	const animation = overlay.animate(
		[
			{ clipPath: `circle(150% at ${circleCenter})` },
			{ clipPath: `circle(0% at ${circleCenter})` },
		],
		{
			duration: 800,
			easing: "cubic-bezier(0.4, 0, 0.2, 1)",
		},
	);
	themeAnimation = animation;

	animation.onfinish = () => {
		if (themeAnimation !== animation) return;

		overlay.style.display = "none";
		overlay.style.clipPath = "";
		document.body.style.backgroundColor = "";
		html.style.backgroundColor = "";
		document.body.classList.remove("theme-transitioning");
		themeAnimation = null;
	};
});

// ===================== Chat App =====================

const WELCOME_MESSAGES = [
	"👋 Hi！有什么想聊的吗？",
	"😊 嘿！想聊点什么呢？",
	"🌟 嗨！来聊聊天～",
	"💬 你好！随便聊聊？",
	"🌞 哈喽！今天心情怎么样？",
];

const PLACEHOLDER = "Ask me anything...";
const ERROR_MESSAGE = "Sorry, there was an error processing your request.";
const SCROLL_THROTTLE_MS = 60;
const INTRO_ANIM_MS = 520; // 略大于 inputSlideToBottom 的 0.5s

// DOM elements
const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");

// 随机展示一条欢迎语
document.querySelector(".welcome-container h1").textContent =
	WELCOME_MESSAGES[Math.floor(Math.random() * WELCOME_MESSAGES.length)];

// Chat state
let chatHistory = [];
let isProcessing = false;

let scrollScheduled = false;
let lastScrollAt = 0;
let introAnimating = false;

/**
 * 滚动到聊天区域底部：首屏过渡期间即时贴底，过渡结束后恢复平滑滚动。
 * 按固定间隔节流，避免流式渲染时频繁打断滚动动画。
 */
function scheduleScrollToBottom() {
	if (scrollScheduled) return;
	scrollScheduled = true;

	const delay = Math.max(0, SCROLL_THROTTLE_MS - (performance.now() - lastScrollAt));
	setTimeout(() => {
		scrollScheduled = false;
		lastScrollAt = performance.now();

		if (introAnimating) {
			chatMessages.style.scrollBehavior = "auto";
			chatMessages.scrollTop = chatMessages.scrollHeight;
			return;
		}

		chatMessages.classList.add("is-scrolling");
		chatMessages.scrollTo({
			top: chatMessages.scrollHeight,
			behavior: "smooth",
		});
	}, delay);
}

// 滚动结束后移除 is-scrolling 标记
let scrollEndTimer = null;
chatMessages.addEventListener("scroll", () => {
	clearTimeout(scrollEndTimer);
	scrollEndTimer = setTimeout(() => {
		chatMessages.classList.remove("is-scrolling");
	}, 400);
});

// 输入框随内容自适应高度
userInput.addEventListener("input", function () {
	this.style.height = "auto";
	this.style.height = this.scrollHeight + "px";
});

// 回车发送，Shift+回车换行，输入法组合输入期间不触发
userInput.addEventListener("keydown", function (e) {
	if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
		e.preventDefault();
		sendMessage();
	}
});

sendButton.addEventListener("click", sendMessage);

/**
 * 发送消息并处理流式响应。
 */
async function sendMessage() {
	const message = userInput.value.trim();
	if (message === "" || isProcessing) return;

	// 首次发送时切换到聊天界面
	if (!document.body.classList.contains("chat-started")) {
		document.body.classList.add("chat-started");
		introAnimating = true;

		window.setTimeout(() => {
			introAnimating = false;
			chatMessages.style.scrollBehavior = "";
		}, INTRO_ANIM_MS);

		chatMessages.innerHTML = "";
	}

	isProcessing = true;
	userInput.readOnly = true;
	sendButton.disabled = true;

	addMessageToChat("user", message);
	userInput.value = "";
	userInput.style.height = "auto";

	// 响应期间以占位符提示当前状态
	userInput.placeholder = "AI is thinking...";
	userInput.classList.add("thinking");

	chatHistory.push({ role: "user", content: message });

	const assistantMessageEl = document.createElement("div");
	assistantMessageEl.className = "message assistant-message";
	let responseText = "";
	let renderFrame = null;

	// 同一帧内多次增量合并为一次渲染，降低流式输出时的重排开销
	const flushAssistantText = () => {
		if (renderFrame !== null) return;
		renderFrame = requestAnimationFrame(() => {
			renderFrame = null;
			assistantMessageEl.innerHTML = marked.parse(responseText).trimEnd();
			scheduleScrollToBottom();
		});
	};

	const renderFinalText = () => {
		if (renderFrame !== null) {
			cancelAnimationFrame(renderFrame);
			renderFrame = null;
		}
		if (responseText.length > 0) {
			assistantMessageEl.innerHTML = marked.parse(responseText).trimEnd();
		}
	};

	// 返回 true 表示流已结束
	const handleSseData = (data) => {
		if (data === "[DONE]") return true;
		try {
			const jsonData = JSON.parse(data);
			// 兼容 Workers AI（response）与 OpenAI（choices[0].delta.content）两种格式
			let content = "";
			if (typeof jsonData.response === "string" && jsonData.response.length > 0) {
				content = jsonData.response;
			} else if (jsonData.choices?.[0]?.delta?.content) {
				content = jsonData.choices[0].delta.content;
			}
			if (content) {
				responseText += content;
				flushAssistantText();
			}
		} catch (e) {
			console.error("Error parsing SSE data as JSON:", e, data);
		}
		return false;
	};

	try {
		chatMessages.appendChild(assistantMessageEl);
		scheduleScrollToBottom();

		const response = await fetch("/api/chat", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				messages: chatHistory,
			}),
		});

		if (!response.ok) {
			throw new Error("Failed to get response");
		}
		if (!response.body) {
			throw new Error("Response body is null");
		}

		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = "";
		let sawDone = false;

		while (!sawDone) {
			const { done, value } = await reader.read();
			const chunk = done
				? buffer + "\n\n"
				: buffer + decoder.decode(value, { stream: true });
			const parsed = extractSseEvents(chunk);
			buffer = done ? "" : parsed.remaining;

			for (const data of parsed.events) {
				if (handleSseData(data)) {
					sawDone = true;
					buffer = "";
					break;
				}
			}
			if (done) break;
		}

		renderFinalText();
		if (responseText.length > 0) {
			chatHistory.push({ role: "assistant", content: responseText });
		}
	} catch (error) {
		console.error("Error:", error);
		renderFinalText();
		if (responseText.length === 0) {
			assistantMessageEl.remove();
		}
		addMessageToChat("assistant", ERROR_MESSAGE);
	} finally {
		userInput.placeholder = PLACEHOLDER;
		userInput.classList.remove("thinking");

		isProcessing = false;
		userInput.readOnly = false;
		sendButton.disabled = false;

		if (document.activeElement !== userInput) {
			userInput.focus({ preventScroll: true });
		}
	}
}

/**
 * 向聊天列表追加一条消息，用户消息按纯文本显示，助手消息按 Markdown 渲染。
 */
function addMessageToChat(role, content) {
	const messageEl = document.createElement("div");
	messageEl.className = `message ${role}-message`;
	if (role === "user") {
		const textEl = document.createElement("p");
		textEl.textContent = content;
		messageEl.appendChild(textEl);
	} else {
		messageEl.innerHTML = marked.parse(content).trimEnd();
	}
	chatMessages.appendChild(messageEl);
	scheduleScrollToBottom();
}

/**
 * 从 SSE 缓冲区中提取完整事件，并返回未闭合的剩余内容。
 */
function extractSseEvents(buffer) {
	// 统一换行风格
	const normalized = buffer.replace(/\r\n?/g, "\n");
	const events = [];
	let pos = 0;

	while (true) {
		const endIndex = normalized.indexOf("\n\n", pos);
		if (endIndex === -1) break;

		const rawEvent = normalized.slice(pos, endIndex);
		pos = endIndex + 2;

		const dataParts = [];
		for (const line of rawEvent.split("\n")) {
			if (line.startsWith("data:")) {
				const value = line.slice(5).trimStart();
				if (value) dataParts.push(value);
			}
		}

		if (dataParts.length > 0) {
			events.push(dataParts.join("\n").trim());
		}
	}

	return { events, remaining: normalized.slice(pos) };
}
