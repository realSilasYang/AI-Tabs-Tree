/**
 * Tabs_Tree AI 引擎（极简零干扰 · 全局上下文 · 原生流式架构）
 *
 * 设计原则：
 * 1. 零采样与参数干扰：不强制覆盖 temperature / reasoning_effort / response_format，完全释放模型原生推理与表达能力。
 * 2. 原生流式传输 + 活跃度空闲看门狗：默认启用流式接收（SSE / NDJSON），每收到数据块即重置空闲计时，彻底消除大批次长思考超时中断。
 * 3. 全局视野优先：单次传入完整工作区上下文（最高 300 标签同批全局理解），不人为切碎上下文；仅在超大规模或模型输出受限时平滑分片兜底。
 * 4. 目标导向极简提示词：只陈述高层目标与输出契约，不灌输预设分类词表、机械步骤或字数枷锁。
 * 5. 薄而确定性的结构层：100% 尊重模型的分组、命名与层级判断，仅做 ID 合法性、去重、深度上限与零丢页兜底。
 */
(() => {
    "use strict";

    globalThis.__tabsTreeModFactory = (deps = {}) => {
        const {
            Services,
            i18n,
            fetch: providedFetch,
            AbortController: ProvidedAbortController,
        } = deps;

        const PREF_BRANCH = "sine.tabs-tree.";
        const GLOBAL_BATCH_LIMIT = 300;
        const STREAM_INITIAL_TIMEOUT_MS = 120000;
        const STREAM_IDLE_TIMEOUT_MS = 90000;
        const MAX_INVESTIGATE_ROUNDS = 2;

        const GROUP_COLORS = [
            "yellow",
            "blue",
            "green",
            "purple",
            "red",
            "cyan",
            "pink",
            "orange",
            "indigo",
            "lime",
        ];

        const PROVIDER_DEFS = Object.freeze({
            deepseek: {
                base: "https://api.deepseek.com/v1",
                defaultModel: "deepseek-chat",
                requiresKey: true,
            },
            openai: {
                base: "https://api.openai.com/v1",
                defaultModel: "gpt-4.1-mini",
                requiresKey: true,
            },
            claude: {
                base: "https://api.anthropic.com/v1",
                defaultModel: "claude-sonnet-4-20250514",
                requiresKey: true,
            },
            gemini: {
                base: "https://generativelanguage.googleapis.com/v1beta/openai",
                defaultModel: "gemini-2.5-flash",
                requiresKey: true,
            },
            openrouter: {
                base: "https://openrouter.ai/api/v1",
                defaultModel: "openai/gpt-4.1-mini",
                requiresKey: true,
                extraHeaders: {
                    "HTTP-Referer": "https://github.com/realSilasYang/AI-Tabs-Tree",
                    "X-Title": "AI Tabs Tree",
                },
            },
            grok: {
                base: "https://api.x.ai/v1",
                defaultModel: "grok-3-mini",
                requiresKey: true,
            },
            mistral: {
                base: "https://api.mistral.ai/v1",
                defaultModel: "mistral-small-latest",
                requiresKey: true,
            },
            cerebras: {
                base: "https://api.cerebras.ai/v1",
                defaultModel: "llama-3.3-70b",
                requiresKey: true,
            },
            ollama: {
                base: "http://127.0.0.1:11434/v1",
                defaultModel: "qwen2.5:7b",
                requiresKey: false,
            },
            custom: {
                base: "",
                defaultModel: "",
                requiresKey: false,
            },
        });

        const HOST_PROFILES = Object.freeze([
            { hostname: "api.openai.com", basePath: "/v1", defaultModel: "gpt-4.1-mini" },
            { hostname: "openrouter.ai", basePath: "/api/v1", defaultModel: "openai/gpt-4.1-mini" },
            { hostname: "api.groq.com", basePath: "/openai/v1", defaultModel: "llama-3.3-70b-versatile" },
            { hostname: "api.deepseek.com", basePath: "/v1", alternativeBasePath: "", defaultModel: "deepseek-chat" },
            { hostname: "api.mistral.ai", basePath: "/v1", defaultModel: "mistral-small-latest" },
            { hostname: "api.x.ai", basePath: "/v1", defaultModel: "grok-3-mini" },
            { hostname: "api.together.xyz", basePath: "/v1", defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo" },
            { hostname: "api.siliconflow.cn", basePath: "/v1", defaultModel: "Qwen/Qwen2.5-7B-Instruct" },
            { hostname: "api.moonshot.cn", basePath: "/v1", defaultModel: "moonshot-v1-8k" },
            { hostname: "api.cerebras.ai", basePath: "/v1", defaultModel: "llama-3.3-70b" },
            { hostname: "integrate.api.nvidia.com", basePath: "/v1", defaultModel: "meta/llama-3.1-70b-instruct" },
            { hostname: "api.fireworks.ai", basePath: "/inference/v1", defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct" },
            { hostname: "dashscope.aliyuncs.com", basePath: "/compatible-mode/v1", defaultModel: "qwen-plus" },
            { hostname: "open.bigmodel.cn", basePath: "/api/paas/v4", defaultModel: "glm-4-flash" },
        ]);

        const AZURE_API_VERSIONS = ["2025-04-01-preview", "2024-10-21", "2024-06-01", "2024-02-01"];
        const STRICT_COMPLETION_TOKENS_RE = /(?:^|\/)(?:o\d|gpt-[5-9])/i;
        const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
        const DELIMITER_PAIRS = [
            ['"', '"'],
            ["'", "'"],
            ["`", "`"],
            ["<", ">"],
            ["“", "”"],
            ["‘", "’"],
        ];

        // =====================================================================
        // 1. 配置与端点解析
        // =====================================================================

        function getStringPref(name, fallback = "") {
            try {
                return String(Services?.prefs?.getStringPref?.(`${PREF_BRANCH}${name}`, fallback) ?? fallback);
            } catch (_) {
                return fallback;
            }
        }

        function readMaxDepthPref(overrideDepth = null) {
            if (overrideDepth !== null && overrideDepth !== undefined) {
                const explicit = Number.parseInt(String(overrideDepth), 10);
                if (Number.isInteger(explicit) && explicit >= 0) return explicit;
            }
            const raw = getStringPref("maxDepth", "4");
            const parsed = Number.parseInt(raw, 10);
            return Number.isInteger(parsed) && parsed >= 0 ? parsed : 4;
        }

        function resolveFetchFn() {
            if (typeof providedFetch === "function") return providedFetch;
            if (typeof globalThis.fetch === "function") return globalThis.fetch.bind(globalThis);
            return null;
        }

        function resolveAbortCtor() {
            return ProvidedAbortController || globalThis.AbortController || null;
        }

        function unwrapDelimitedValue(raw) {
            let text = String(raw ?? "")
                .replace(/[\u200B-\u200D\uFEFF]/g, "")
                .trim();
            if (!text) return "";
            let changed = true;
            while (changed && text.length >= 2) {
                changed = false;
                for (const [open, close] of DELIMITER_PAIRS) {
                    if (text.startsWith(open) && text.endsWith(close)) {
                        text = text.slice(open.length, text.length - close.length).trim();
                        changed = true;
                        break;
                    }
                }
            }
            return text;
        }

        function normalizeApiKey(raw) {
            return unwrapDelimitedValue(raw)
                .replace(/^(?:authorization\s*:\s*)?bearer\s+/i, "")
                .replace(/[\r\n\t]+/g, "")
                .trim();
        }

        function normalizeModelName(raw) {
            return unwrapDelimitedValue(raw)
                .replace(/^models\//i, "")
                .replace(/[\r\n\t]+/g, "")
                .trim();
        }

        function normalizePromptText(raw) {
            return String(raw ?? "")
                .replace(/[\u200B\uFEFF]/g, "")
                .replace(/\r\n?/g, "\n")
                .trim();
        }

        function normalizeHostname(hostname) {
            return String(hostname || "")
                .trim()
                .toLowerCase()
                .replace(/^\[|\]$/g, "")
                .replace(/\.$/, "");
        }

        function isLocalAIHostname(hostname) {
            const h = normalizeHostname(hostname);
            return (
                h === "localhost" ||
                h.endsWith(".localhost") ||
                h === "0.0.0.0" ||
                /^127(?:\.\d{1,3}){3}$/.test(h) ||
                h === "::" ||
                h === "::1" ||
                h === "0:0:0:0:0:0:0:1" ||
                h === "::ffff:127.0.0.1" ||
                h === "host.docker.internal" ||
                h === "gateway.docker.internal" ||
                h === "host.containers.internal"
            );
        }

        function isAzureAIHostname(hostname) {
            const h = normalizeHostname(hostname);
            return [
                ".openai.azure.com",
                ".openai.azure.us",
                ".openai.azure.cn",
                ".services.ai.azure.com",
                ".services.ai.azure.us",
                ".services.ai.azure.cn",
            ].some((suffix) => h.endsWith(suffix));
        }

        function isVertexAIHostname(hostname) {
            const h = normalizeHostname(hostname);
            return h === "aiplatform.googleapis.com" || h.endsWith("-aiplatform.googleapis.com");
        }

        function isOllamaHostname(hostname) {
            return /(?:^|[.-])ollama(?:[.-]|$)/.test(normalizeHostname(hostname));
        }

        function parseAddress(raw) {
            let cleaned = unwrapDelimitedValue(raw).replace(/[\r\n\t]+/g, "");
            if (!cleaned) return null;
            if (cleaned.startsWith("//")) {
                cleaned = `https:${cleaned}`;
            } else if (!/^[a-z][a-z\d+.-]*:\/\//i.test(cleaned)) {
                const authority = cleaned.split(/[/?#]/, 1)[0];
                const host = authority.startsWith("[")
                    ? authority.slice(1, Math.max(1, authority.indexOf("]")))
                    : authority.replace(/:\d+$/, "");
                cleaned = `${isLocalAIHostname(host) ? "http" : "https"}://${cleaned}`;
            }
            try {
                const url = new URL(cleaned);
                if (url.protocol !== "http:" && url.protocol !== "https:") return null;
                url.hash = "";
                return url;
            } catch (_) {
                return null;
            }
        }

        function trimmedPath(pathname) {
            return !pathname || pathname === "/" ? "" : pathname.replace(/\/+$/g, "");
        }

        function canonicalPath(pathname) {
            return trimmedPath(pathname)
                .replace(/\/{2,}/g, "/")
                .replace(/(?:\/chat\/completions){2,}$/i, "/chat/completions")
                .replace(/(?:\/chat){2,}\/completions$/i, "/chat/completions")
                .replace(/(?:\/responses){2,}$/i, "/responses")
                .replace(/(?:\/messages){2,}$/i, "/messages")
                .replace(/(?:\/api\/chat){2,}$/i, "/api/chat")
                .replace(/(?::generatecontent){2,}$/i, ":generateContent");
        }

        function withPath(source, pathname) {
            const copy = new URL(source.toString());
            copy.pathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
            return copy;
        }

        function appendPath(source, suffix) {
            const base = trimmedPath(source.pathname);
            return withPath(source, `${base}/${suffix.replace(/^\/+/, "")}`);
        }

        function detectExplicitProtocol(pathname) {
            const p = trimmedPath(pathname).toLowerCase();
            if (p.endsWith("/chat/completions")) return "openai-chat-completions";
            if (p.endsWith("/responses")) return "openai-responses";
            if (p.endsWith("/messages")) return "anthropic-messages";
            if (p.endsWith("/api/chat")) return "ollama-chat";
            if (p.endsWith(":generatecontent")) return "gemini-generate-content";
            return "";
        }

        function normalizePartialOpenAITarget(source, pathname) {
            if (/\/chat$/i.test(pathname)) {
                return { url: appendPath(source, "completions"), protocol: "openai-chat-completions" };
            }
            if (/\/chat\/completion$/i.test(pathname)) {
                return { url: withPath(source, `${pathname}s`), protocol: "openai-chat-completions" };
            }
            if (/\/(?:completion|completions)$/i.test(pathname)) {
                return {
                    url: withPath(source, pathname.replace(/\/(?:completion|completions)$/i, "/chat/completions")),
                    protocol: "openai-chat-completions",
                };
            }
            if (/\/response$/i.test(pathname)) {
                return { url: withPath(source, `${pathname}s`), protocol: "openai-responses" };
            }
            return null;
        }

        function buildGeminiTarget(source, model) {
            let basePath = trimmedPath(source.pathname);
            const slashAction = basePath.match(/^(.*\/models\/[^/]+)\/(?:stream)?generatecontent$/i);
            if (slashAction) {
                return { url: withPath(source, `${slashAction[1]}:generateContent`), protocol: "gemini-generate-content" };
            }
            if (/\/models\/[^/]+$/i.test(basePath)) {
                return { url: withPath(source, `${basePath}:generateContent`), protocol: "gemini-generate-content" };
            }
            const cleanModel = normalizeModelName(model) || "gemini-2.5-flash";
            if (!basePath) basePath = "/v1beta/models";
            else if (/\/v\d+(?:beta\d*)?$/i.test(basePath)) basePath += "/models";
            else if (!basePath.toLowerCase().endsWith("/models")) basePath += "/models";
            return {
                url: withPath(source, `${basePath}/${encodeURIComponent(cleanModel)}:generateContent`),
                protocol: "gemini-generate-content",
            };
        }

        function genericOpenAIBasePaths(pathname) {
            const p = trimmedPath(pathname);
            if (!p) return ["/v1", ""];
            if (/\/(?:v\d+(?:beta\d*)?|openai(?:\/v\d+)?|api\/v\d+|compatible-mode\/v\d+|api\/paas\/v\d+|inference\/v\d+)$/i.test(p)) {
                return [p];
            }
            return [p, `${p}/v1`];
        }

        function deduplicateTargets(targets, origin) {
            const seen = new Set();
            return targets.filter((target) => {
                if (target.url.origin !== origin) return false;
                const key = `${target.protocol}\n${target.url.toString()}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
        }

        function resolveRequestTargets(parsedSource, { provider = "deepseek", model = "" } = {}) {
            const path = canonicalPath(parsedSource.pathname);
            const source = withPath(parsedSource, path || "/");
            const lowerPath = path.toLowerCase();
            const host = normalizeHostname(source.hostname);

            if (lowerPath.endsWith(":streamgeneratecontent")) {
                return [
                    {
                        url: withPath(source, `${path.slice(0, -":streamGenerateContent".length)}:generateContent`),
                        protocol: "gemini-generate-content",
                    },
                ];
            }

            const explicit = detectExplicitProtocol(path);
            if (explicit) {
                return [{ url: source, protocol: explicit }];
            }

            if (
                (host === "generativelanguage.googleapis.com" && !/\/openai(?:\/|$)/i.test(path)) ||
                (isVertexAIHostname(host) && /\/models(?:\/|$)/i.test(path))
            ) {
                const gemTargets = [buildGeminiTarget(source, model)];
                if (host === "generativelanguage.googleapis.com" && (!path || lowerPath === "/v1beta")) {
                    gemTargets.push({
                        url: withPath(source, "/v1beta/openai/chat/completions"),
                        protocol: "openai-chat-completions",
                    });
                }
                return deduplicateTargets(gemTargets, source.origin);
            }

            if (provider === "claude" || host.includes("anthropic.com")) {
                if (/\/message$/i.test(path)) {
                    return [{ url: withPath(source, `${path}s`), protocol: "anthropic-messages" }];
                }
                const anthropicBase = !path ? withPath(source, "/v1") : source;
                const claudeTargets = [{ url: appendPath(anthropicBase, "messages"), protocol: "anthropic-messages" }];
                if (!host.includes("anthropic.com")) {
                    claudeTargets.push({
                        url: appendPath(anthropicBase, "chat/completions"),
                        protocol: "openai-chat-completions",
                    });
                }
                return deduplicateTargets(claudeTargets, source.origin);
            }

            if (isAzureAIHostname(host)) {
                const partial = normalizePartialOpenAITarget(source, path);
                if (partial) return [partial];
                if (/\/openai\/deployments\/[^/]+$/i.test(path)) {
                    return [{ url: appendPath(source, "chat/completions"), protocol: "openai-chat-completions", isAzureDeployment: true }];
                }
                const azureInference = host.includes("inference.ai.azure.com") || host.includes(".services.ai.azure.");
                if (!azureInference && host.includes(".openai.azure.")) {
                    const deployName = encodeURIComponent(model || "gpt-4.1-mini");
                    const cleanBase = path && path.includes("/openai/") ? "" : path;
                    return deduplicateTargets(
                        [
                            {
                                url: appendPath(withPath(source, `${cleanBase}/openai/deployments/${deployName}`), "chat/completions"),
                                protocol: "openai-chat-completions",
                                isAzureDeployment: true,
                            },
                            {
                                url: withPath(source, "/openai/v1/chat/completions"),
                                protocol: "openai-chat-completions",
                            },
                        ],
                        source.origin
                    );
                }
                const basePath = !path || path === "/openai" ? "/openai/v1" : path;
                const azBase = withPath(source, basePath);
                return deduplicateTargets(
                    [
                        { url: appendPath(azBase, "chat/completions"), protocol: "openai-chat-completions" },
                        { url: appendPath(azBase, "responses"), protocol: "openai-responses" },
                    ],
                    source.origin
                );
            }

            const isOllamaAddress =
                source.port === "11434" ||
                isOllamaHostname(host) ||
                (lowerPath === "/api" && isLocalAIHostname(host));

            if (isOllamaAddress && !/\/v1(?:\/|$)/i.test(lowerPath)) {
                const ollamaTargets = [];
                if (lowerPath === "/chat" || lowerPath === "/api/generate" || lowerPath === "/api" || !path) {
                    const ollamaUrl = lowerPath === "/api" ? appendPath(source, "chat") : withPath(source, "/api/chat");
                    ollamaTargets.push({ url: ollamaUrl, protocol: "ollama-chat" });
                } else {
                    ollamaTargets.push({ url: appendPath(source, "api/chat"), protocol: "ollama-chat" });
                }
                ollamaTargets.push({
                    url: withPath(source, "/v1/chat/completions"),
                    protocol: "openai-chat-completions",
                });
                return deduplicateTargets(ollamaTargets, source.origin);
            }

            const partial = normalizePartialOpenAITarget(source, path);
            if (partial) return [partial];

            const profile = HOST_PROFILES.find((p) => p.hostname === host);
            const basePaths = profile
                ? path
                    ? genericOpenAIBasePaths(path)
                    : [profile.basePath, ...(profile.alternativeBasePath === undefined ? [] : [profile.alternativeBasePath])]
                : genericOpenAIBasePaths(path);

            const targets = [];
            for (const bp of basePaths) {
                targets.push({
                    url: appendPath(withPath(source, bp || "/"), "chat/completions"),
                    protocol: "openai-chat-completions",
                });
            }
            for (const bp of basePaths) {
                targets.push({
                    url: appendPath(withPath(source, bp || "/"), "responses"),
                    protocol: "openai-responses",
                });
            }
            if (isOllamaAddress) {
                targets.push({ url: withPath(source, "/api/chat"), protocol: "ollama-chat" });
            }
            return deduplicateTargets(targets, source.origin);
        }

        function inferFallbackModel({ def, host, port }) {
            if (def.defaultModel) return def.defaultModel;
            const cleanHost = normalizeHostname(host);
            const profile = HOST_PROFILES.find((p) => p.hostname === cleanHost);
            if (profile?.defaultModel) return profile.defaultModel;
            if (cleanHost.includes("anthropic.com")) return PROVIDER_DEFS.claude.defaultModel;
            if (cleanHost === "generativelanguage.googleapis.com") return PROVIDER_DEFS.gemini.defaultModel;
            if (port === "11434" || isOllamaHostname(cleanHost)) return PROVIDER_DEFS.ollama.defaultModel;
            return "";
        }

        function readConfig(override = null) {
            const rawProvider = unwrapDelimitedValue(
                override?.provider ?? getStringPref("aiProvider", "deepseek")
            ).toLowerCase();
            const provider = Object.hasOwn(PROVIDER_DEFS, rawProvider) ? rawProvider : "deepseek";
            const def = PROVIDER_DEFS[provider];
            const apiKey = normalizeApiKey(override?.apiKey ?? getStringPref("aiApiKey", ""));
            const customBaseRaw = unwrapDelimitedValue(override?.baseUrl ?? getStringPref("aiBaseUrl", ""));
            const explicitModel = normalizeModelName(override?.model ?? getStringPref("aiModel", ""));
            const rawPromptValue = normalizePromptText(getStringPref("aiPrompt", ""));
            const prompt = isBuiltInDefaultPrompt(rawPromptValue) ? "" : rawPromptValue;

            const rawAddress = customBaseRaw || def.base;
            const parsedUrl = parseAddress(rawAddress);
            const model =
                explicitModel ||
                inferFallbackModel({
                    def,
                    host: parsedUrl?.hostname || "",
                    port: parsedUrl?.port || "",
                });

            let missingReason = "";
            let targets = [];
            if (!rawAddress) {
                missingReason = "missingBaseUrl";
            } else if (!parsedUrl) {
                missingReason = "invalidBaseUrl";
            } else {
                const host = parsedUrl.hostname;
                const keylessAllowed =
                    !def.requiresKey ||
                    isLocalAIHostname(host) ||
                    parsedUrl.port === "11434" ||
                    isOllamaHostname(host);
                if (!keylessAllowed && !apiKey) {
                    missingReason = "missingApiKey";
                } else if (!model) {
                    missingReason = "missingModel";
                } else {
                    targets = resolveRequestTargets(parsedUrl, { provider, model });
                }
            }

            return {
                provider,
                def,
                apiKey,
                baseUrl: parsedUrl ? parsedUrl.toString().replace(/\/+$/, "") : rawAddress,
                model,
                prompt,
                targets,
                isConfigured: !missingReason && targets.length > 0,
                missingReason,
            };
        }

        // =====================================================================
        // 2. 零参数干扰请求构造与原生流式/缓冲双模传输引擎
        // =====================================================================

        function sanitizeErrorPreview(raw, maxLen = 220) {
            let text = "";
            for (const ch of String(raw ?? "")) {
                const code = ch.charCodeAt(0);
                text += code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127 ? " " : ch;
            }
            if (/<(?:!doctype|html|head|body|title|h1|p|div)\b/i.test(text)) {
                const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
                text = titleMatch?.[1] || text.replace(/<[^>]+>/g, " ");
            }
            text = text.replace(/\s+/g, " ").trim();
            if (!maxLen || text.length <= maxLen) return text;
            return `${text.slice(0, maxLen).trimEnd()}…`;
        }

        function safeEndpointUrl(urlStr) {
            try {
                const u = new URL(String(urlStr || ""));
                return `${u.origin}${u.pathname}`;
            } catch (_) {
                return String(urlStr || "").split("?")[0].split("#")[0];
            }
        }

        function rawErrorMessage(err) {
            if (err && typeof err === "object" && "message" in err && err.message !== undefined) {
                return String(err.message);
            }
            return String(err ?? "");
        }

        function makeAbortError() {
            try {
                if (typeof DOMException === "function") {
                    return new DOMException("The operation was aborted.", "AbortError");
                }
            } catch (_) {}
            const err = new Error("The operation was aborted.");
            err.name = "AbortError";
            return err;
        }

        function throwIfAborted(signal) {
            if (signal?.aborted) throw makeAbortError();
        }

        function createAiError(code, message, status = 0, extra = {}) {
            const err = new Error(message || code);
            err.ttCode = code;
            if (status) err.httpStatus = status;
            if (extra.serviceCode) err.serviceCode = String(extra.serviceCode);
            if (extra.endpoint) err.endpoint = String(extra.endpoint);
            if (extra.model) err.model = String(extra.model);
            return err;
        }

        function extractHttpErrorDetail(rawErr, status) {
            const fallback = `HTTP ${status}`;
            let errMessage = "";
            let serviceCode = "";
            const raw = String(rawErr ?? "").trim();
            if (raw) {
                try {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === "object") {
                        const nested = parsed.error && typeof parsed.error === "object" ? parsed.error : null;
                        errMessage =
                            nested?.message ||
                            nested?.detail ||
                            nested?.msg ||
                            (typeof parsed.error === "string" ? parsed.error : "") ||
                            parsed.detail ||
                            parsed.message ||
                            parsed.msg ||
                            "";
                        const rawCode = nested?.code ?? nested?.type ?? parsed.code ?? parsed.type ?? "";
                        if (rawCode !== "" && rawCode !== null && rawCode !== undefined) {
                            serviceCode = String(rawCode).trim();
                        }
                    }
                } catch (_) {}
                if (!errMessage) errMessage = sanitizeErrorPreview(raw, 220);
            }
            return {
                message: sanitizeErrorPreview(errMessage || fallback, 220),
                serviceCode: sanitizeErrorPreview(serviceCode, 64),
            };
        }

        /**
         * 构造极简协议请求：
         * - 不强塞 temperature / reasoning_effort / response_format，让每个模型运行在自身最佳默认采样状态；
         * - 仅在 Anthropic（协议必填 max_tokens）或轻量连通性测试时传入 token 上限，彻底避免模型思考过程被人为截断。
         */
        function buildRequestForTarget(target, cfg, { system, user, messages = null, maxTokens = 0, stream = true }) {
            const reqUrl = new URL(target.url.toString());
            const headers = {
                "Content-Type": "application/json",
                ...(cfg.def.extraHeaders || {}),
            };
            const model = cfg.model;
            const apiKey = cfg.apiKey;
            const turns =
                Array.isArray(messages) && messages.length > 0
                    ? messages.map((m) => ({
                          role: m?.role === "assistant" ? "assistant" : "user",
                          content: String(m?.content ?? ""),
                      }))
                    : [{ role: "user", content: String(user ?? "") }];

            if (target.protocol === "anthropic-messages") {
                if (apiKey) headers["x-api-key"] = apiKey;
                headers["anthropic-version"] = "2023-06-01";
                return {
                    endpoint: reqUrl.toString(),
                    protocol: target.protocol,
                    headers,
                    body: {
                        model,
                        system,
                        max_tokens: maxTokens > 0 ? maxTokens : 16384,
                        ...(stream ? { stream: true } : {}),
                        messages: turns,
                    },
                };
            }

            if (target.protocol === "gemini-generate-content") {
                if (apiKey) {
                    if (isVertexAIHostname(reqUrl.hostname)) {
                        headers.Authorization = `Bearer ${apiKey}`;
                    } else {
                        reqUrl.searchParams.set("key", apiKey);
                        headers["x-goog-api-key"] = apiKey;
                    }
                }
                const body = {
                    systemInstruction: { parts: [{ text: system }] },
                    contents: turns.map((m) => ({
                        role: m.role === "assistant" ? "model" : "user",
                        parts: [{ text: m.content }],
                    })),
                };
                if (maxTokens > 0) {
                    body.generationConfig = { maxOutputTokens: maxTokens };
                }
                return {
                    endpoint: reqUrl.toString(),
                    protocol: target.protocol,
                    headers,
                    body,
                };
            }

            if (target.protocol === "ollama-chat") {
                if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
                return {
                    endpoint: reqUrl.toString(),
                    protocol: target.protocol,
                    headers,
                    body: {
                        model,
                        stream: Boolean(stream),
                        messages: [{ role: "system", content: system }, ...turns],
                    },
                };
            }

            if (isAzureAIHostname(reqUrl.hostname)) {
                if (!reqUrl.searchParams.get("api-version")) {
                    const isInfer =
                        reqUrl.hostname.includes("inference.ai.azure.com") ||
                        reqUrl.hostname.includes(".services.ai.azure.");
                    reqUrl.searchParams.set("api-version", isInfer ? "2024-05-01-preview" : AZURE_API_VERSIONS[0]);
                }
                if (apiKey) {
                    headers["api-key"] = apiKey;
                    headers.Authorization = `Bearer ${apiKey}`;
                }
            } else if (apiKey) {
                headers.Authorization = `Bearer ${apiKey}`;
            }

            if (target.protocol === "openai-responses") {
                const body = {
                    model,
                    ...(stream ? { stream: true } : {}),
                    input: [{ role: "system", content: system }, ...turns],
                    store: false,
                };
                if (maxTokens > 0) body.max_output_tokens = maxTokens;
                return {
                    endpoint: reqUrl.toString(),
                    protocol: target.protocol,
                    headers,
                    body,
                };
            }

            const body = {
                ...(target.isAzureDeployment ? {} : { model }),
                ...(stream ? { stream: true } : {}),
                messages: [{ role: "system", content: system }, ...turns],
            };
            if (maxTokens > 0) {
                if (STRICT_COMPLETION_TOKENS_RE.test(model)) {
                    body.max_completion_tokens = maxTokens;
                } else {
                    body.max_tokens = maxTokens;
                }
            }
            return {
                endpoint: reqUrl.toString(),
                protocol: target.protocol,
                headers,
                body,
            };
        }

        function isUnavailableRouteError(status, errCode, rawText) {
            if (status === 405) return true;
            if (status !== 404) return false;
            const code = String(errCode || "").toLowerCase();
            if (/(?:deployment|model|resource)/.test(code)) return false;
            if (code && /(?:route|path|endpoint|^404$)/.test(code)) return true;
            if (code) return false;
            const preview = String(rawText || "").toLowerCase();
            if (/(?:deployment|model|resource).*(?:not found|does not exist|missing)/.test(preview)) return false;
            return (
                !preview.trim() ||
                /cannot\s+post/.test(preview) ||
                /(?:route|path|endpoint|url|page).*(?:not found|missing|unavailable|invalid)/.test(preview) ||
                /(?:not found|missing|unavailable|invalid).*(?:route|path|endpoint|url)/.test(preview) ||
                /["':\s]not found["'}\s]/.test(preview)
            );
        }

        function stepDownAzureApiVersion(spec) {
            let u;
            try {
                u = new URL(spec.endpoint);
            } catch (_) {
                return false;
            }
            if (!isAzureAIHostname(u.hostname)) return false;
            spec._triedAzureVersions ??= new Set();
            const curVer = u.searchParams.get("api-version") || "";
            if (curVer) spec._triedAzureVersions.add(curVer);
            const idx = AZURE_API_VERSIONS.indexOf(curVer);
            const candidates = idx >= 0 ? AZURE_API_VERSIONS.slice(idx + 1) : ["2024-10-21", "2024-06-01", "2024-02-01"];
            const nextVer = candidates.find((v) => !spec._triedAzureVersions.has(v));
            if (!nextVer) return false;
            spec._triedAzureVersions.add(nextVer);
            u.searchParams.set("api-version", nextVer);
            spec.endpoint = u.toString();
            return true;
        }

        function tryHealBadRequest(spec, status, rawErr) {
            if (status !== 400 && status !== 422) return false;
            const errLower = String(rawErr || "");
            const body = spec.body;
            let changed = false;

            if (body.stream === true && /\bstream\b.*(?:not support|unsupported|invalid|disallowed|false)/i.test(errLower)) {
                delete body.stream;
                changed = true;
            }
            if (
                spec.protocol === "anthropic-messages" &&
                body.max_tokens > 4096 &&
                /max_tokens/i.test(errLower)
            ) {
                const limitMatch = errLower.match(/(?:maximum|at most|<=?|exceed[s]?)\s*(\d{4,6})/i);
                const hinted = limitMatch ? Number.parseInt(limitMatch[1], 10) : 0;
                body.max_tokens = hinted >= 1024 && hinted < body.max_tokens ? hinted : body.max_tokens > 8192 ? 8192 : 4096;
                changed = true;
            }
            if (
                body.max_tokens !== undefined &&
                /'max_tokens'.*not supported|unsupported_parameter.*max_tokens/i.test(errLower)
            ) {
                body.max_completion_tokens = Math.max(512, Number(body.max_tokens) || 512);
                delete body.max_tokens;
                changed = true;
            }
            if (
                body.max_completion_tokens !== undefined &&
                /'max_completion_tokens'.*not supported|unsupported_parameter.*max_completion_tokens/i.test(errLower)
            ) {
                body.max_tokens = Math.min(4096, Number(body.max_completion_tokens) || 512);
                delete body.max_completion_tokens;
                changed = true;
            }
            if (
                Array.isArray(body.messages) &&
                /(?:system).*(?:role.*not support|not supported)/i.test(errLower)
            ) {
                const sysIdx = body.messages.findIndex((m) => m.role === "system");
                if (sysIdx >= 0) {
                    const sysText = body.messages[sysIdx].content;
                    body.messages.splice(sysIdx, 1);
                    const userMsg = body.messages.find((m) => m.role === "user");
                    if (userMsg) userMsg.content = `${sysText}\n\n${userMsg.content}`;
                    else body.messages.unshift({ role: "user", content: sysText });
                    changed = true;
                }
            }
            if (/api-version/i.test(errLower) && stepDownAzureApiVersion(spec)) {
                changed = true;
            }
            return changed;
        }

        function extractTextFromJsonObject(data, protocol) {
            if (!data || typeof data !== "object") return "";
            if (protocol === "ollama-chat") {
                return String(data.message?.content || data.response || "").trim();
            }
            if (protocol === "anthropic-messages") {
                const blocks = Array.isArray(data.content) ? data.content : [];
                return blocks
                    .filter((b) => b?.type !== "thinking")
                    .map((b) => (typeof b === "string" ? b : b?.text || ""))
                    .join("\n")
                    .trim();
            }
            if (protocol === "gemini-generate-content") {
                const parts = Array.isArray(data.candidates?.[0]?.content?.parts)
                    ? data.candidates[0].content.parts
                    : [];
                return parts
                    .filter((p) => !p?.thought)
                    .map((p) => (typeof p === "string" ? p : p?.text || ""))
                    .join("\n")
                    .trim();
            }
            if (protocol === "openai-responses") {
                if (typeof data.output_text === "string" && data.output_text.trim()) {
                    return data.output_text.trim();
                }
                if (Array.isArray(data.output)) {
                    const text = data.output
                        .map((item) => {
                            if (Array.isArray(item?.content)) {
                                return item.content
                                    .filter((c) => c?.type !== "refusal")
                                    .map((c) => (typeof c === "string" ? c : c?.text || c?.output_text || ""))
                                    .join("");
                            }
                            return item?.text || "";
                        })
                        .join("\n")
                        .trim();
                    if (text) return text;
                }
            }
            const choice = Array.isArray(data.choices) ? data.choices[0] : null;
            const msg = choice?.message || choice?.delta || null;
            const raw = msg?.content;
            if (typeof raw === "string" && raw.trim()) return raw.trim();
            if (Array.isArray(raw)) {
                const joined = raw
                    .filter((part) => part?.type !== "refusal")
                    .map((part) => (typeof part === "string" ? part : part?.text || part?.content || ""))
                    .join("\n")
                    .trim();
                if (joined) return joined;
            }
            return String(
                msg?.reasoning_content ||
                    choice?.text ||
                    data.output_text ||
                    data.output?.text ||
                    data.result ||
                    ""
            ).trim();
        }

        /**
         * 统一解码模型响应（同时兼容 SSE 事件流、Ollama NDJSON 行流与标准单次 JSON 对象）
         */
        function decodeResponsePayload(rawBody, protocol) {
            const trimmed = String(rawBody ?? "").trim();
            if (!trimmed) {
                return { text: "", model: "", errorObj: null, finishReason: "" };
            }

            // 1) 标准单次 JSON 对象或分块 JSON 数组
            if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
                try {
                    const obj = JSON.parse(trimmed);
                    if (Array.isArray(obj)) {
                        const errItem = obj.find((item) => item && typeof item === "object" && item.error);
                        if (errItem) {
                            return { text: "", model: String(errItem.model || ""), errorObj: errItem, finishReason: "" };
                        }
                        const text = obj
                            .map((item) => extractTextFromJsonObject(item, protocol))
                            .filter(Boolean)
                            .join("");
                        const modelHolder = obj.find((item) => item?.model || item?.modelVersion);
                        const lastItem = obj.at(-1) || null;
                        const lastChoice = Array.isArray(lastItem?.choices) ? lastItem.choices[0] : null;
                        return {
                            text: text.trim(),
                            model: String(modelHolder?.model || modelHolder?.modelVersion || ""),
                            errorObj: null,
                            finishReason: String(
                                lastChoice?.finish_reason ||
                                    lastItem?.candidates?.[0]?.finishReason ||
                                    lastItem?.stop_reason ||
                                    ""
                            ),
                        };
                    }
                    if (obj?.error) {
                        return { text: "", model: obj.model || "", errorObj: obj, finishReason: "" };
                    }
                    const choice = Array.isArray(obj?.choices) ? obj.choices[0] : null;
                    return {
                        text: extractTextFromJsonObject(obj, protocol),
                        model: String(obj?.model || obj?.modelVersion || ""),
                        errorObj: null,
                        finishReason: String(
                            choice?.finish_reason || obj?.candidates?.[0]?.finishReason || obj?.stop_reason || ""
                        ),
                    };
                } catch (_) {
                    // 可能是多行 NDJSON（如 Ollama 流），继续向下按行解析
                }
            }

            // 2) SSE (`data: ...`) 或 NDJSON 行流重组
            let contentAcc = "";
            let reasoningAcc = "";
            let modelName = "";
            let finishReason = "";
            let errorObj = null;
            let parsedAnyChunk = false;

            for (const rawLine of trimmed.split(/\r?\n/)) {
                const line = rawLine.trim();
                if (!line || line.startsWith(":") || line.startsWith("event:")) continue;
                const payload = line.startsWith("data:") ? line.slice(5).trim() : line;
                if (!payload || payload === "[DONE]") continue;
                let obj;
                try {
                    obj = JSON.parse(payload);
                } catch (_) {
                    continue;
                }
                if (!obj || typeof obj !== "object") continue;
                parsedAnyChunk = true;
                if (obj.model && !modelName) modelName = String(obj.model);
                if (obj.error || obj.type === "error") {
                    errorObj = obj;
                    break;
                }

                // Anthropic Messages SSE
                if (obj.type === "content_block_delta") {
                    if (obj.delta?.type === "text_delta" && typeof obj.delta.text === "string") {
                        contentAcc += obj.delta.text;
                    }
                    continue;
                }
                if (obj.type === "message_start" && obj.message?.model && !modelName) {
                    modelName = String(obj.message.model);
                    continue;
                }
                if (obj.type === "message_delta" && obj.delta?.stop_reason) {
                    finishReason = String(obj.delta.stop_reason);
                    continue;
                }

                // Ollama NDJSON
                if (protocol === "ollama-chat" && (obj.message || typeof obj.response === "string")) {
                    if (typeof obj.message?.content === "string") contentAcc += obj.message.content;
                    else if (typeof obj.response === "string") contentAcc += obj.response;
                    continue;
                }

                // OpenAI Responses SSE (`response.*`)
                if (typeof obj.type === "string" && obj.type.startsWith("response.")) {
                    if (obj.response?.model && !modelName) {
                        modelName = String(obj.response.model);
                    }
                    if (obj.type === "response.failed" && obj.response?.error) {
                        errorObj = obj.response;
                        break;
                    }
                    if (obj.type === "response.output_text.delta" && typeof obj.delta === "string") {
                        contentAcc += obj.delta;
                        continue;
                    }
                    if (
                        (obj.type === "response.reasoning_text.delta" ||
                            obj.type === "response.reasoning_summary_text.delta") &&
                        typeof obj.delta === "string"
                    ) {
                        reasoningAcc += obj.delta;
                        continue;
                    }
                    if (obj.type === "response.completed" && obj.response) {
                        if (obj.response.incomplete_details?.reason) {
                            finishReason = String(obj.response.incomplete_details.reason);
                        }
                        if (!contentAcc) {
                            const finalText = extractTextFromJsonObject(obj.response, "openai-responses");
                            if (finalText) contentAcc = finalText;
                        }
                        continue;
                    }
                    continue;
                }

                // OpenAI / OpenRouter Chat SSE
                const c0 = Array.isArray(obj.choices) ? obj.choices[0] : null;
                if (c0) {
                    if (c0.finish_reason) finishReason = String(c0.finish_reason);
                    const delta = c0.delta || c0.message || null;
                    if (typeof delta?.content === "string") {
                        contentAcc += delta.content;
                    } else if (Array.isArray(delta?.content)) {
                        for (const p of delta.content) {
                            if (typeof p === "string") contentAcc += p;
                            else if (typeof p?.text === "string") contentAcc += p.text;
                        }
                    }
                    if (typeof delta?.reasoning_content === "string") {
                        reasoningAcc += delta.reasoning_content;
                    }
                    continue;
                }
                if (typeof obj.delta === "string") {
                    contentAcc += obj.delta;
                }
            }

            if (!parsedAnyChunk && !errorObj) {
                throw new SyntaxError(`Malformed response preview: ${sanitizeErrorPreview(trimmed, 100)}`);
            }

            return {
                text: (contentAcc || reasoningAcc).trim(),
                model: modelName,
                errorObj,
                finishReason,
            };
        }

        function isRetryableInlineError(errorObj, message) {
            const codeNum = Number(errorObj?.error?.code ?? errorObj?.code ?? 0);
            if (RETRYABLE_STATUSES.has(codeNum)) return true;
            return /timeout|timed\s*out|overloaded|rate\s*limit|provider returned error|bad gateway|temporarily unavailable|connection reset|upstream/i.test(
                String(message || "")
            );
        }

        function waitAbortable(ms, signal) {
            return new Promise((resolve, reject) => {
                if (signal?.aborted) {
                    reject(makeAbortError());
                    return;
                }
                let onAbort = null;
                const timer = globalThis.setTimeout(() => {
                    if (onAbort) signal?.removeEventListener?.("abort", onAbort);
                    resolve();
                }, ms);
                if (signal) {
                    onAbort = () => {
                        globalThis.clearTimeout(timer);
                        reject(makeAbortError());
                    };
                    signal.addEventListener("abort", onAbort, { once: true });
                }
            });
        }

        async function executeSingleTarget(
            target,
            cfg,
            payloadSpec,
            { signal, initialTimeoutMs = STREAM_INITIAL_TIMEOUT_MS, idleTimeoutMs = STREAM_IDLE_TIMEOUT_MS, fetchFn, AbortCtor }
        ) {
            const spec = buildRequestForTarget(target, cfg, payloadSpec);
            let healCount = 0;

            for (let attempt = 0; attempt < 3; attempt++) {
                throwIfAborted(signal);
                const controller = AbortCtor ? new AbortCtor() : null;
                let timedOut = false;
                let activeTimeoutMs = initialTimeoutMs;
                let timerId = null;

                const armWatchdog = (ms) => {
                    activeTimeoutMs = ms;
                    if (timerId !== null) globalThis.clearTimeout(timerId);
                    timerId = globalThis.setTimeout(() => {
                        timedOut = true;
                        controller?.abort?.();
                    }, ms);
                };
                const onOuterAbort = () => controller?.abort?.();
                signal?.addEventListener?.("abort", onOuterAbort, { once: true });
                armWatchdog(initialTimeoutMs);

                try {
                    const res = await fetchFn(spec.endpoint, {
                        method: "POST",
                        headers: spec.headers,
                        body: JSON.stringify(spec.body),
                        signal: controller?.signal,
                    });
                    const endpointSafe = safeEndpointUrl(spec.endpoint);

                    if (res.ok) {
                        let decoded;
                        try {
                            if (typeof res.body?.getReader === "function" && typeof TextDecoder === "function") {
                                const reader = res.body.getReader();
                                const decoder = new TextDecoder("utf-8");
                                let rawText = "";
                                while (true) {
                                    const { done, value } = await reader.read();
                                    if (done) break;
                                    if (value && value.byteLength > 0) {
                                        armWatchdog(idleTimeoutMs);
                                        rawText += decoder.decode(value, { stream: true });
                                    }
                                }
                                rawText += decoder.decode();
                                decoded = decodeResponsePayload(rawText, spec.protocol);
                            } else if (typeof res.text === "function") {
                                const rawText = await res.text();
                                decoded = decodeResponsePayload(rawText, spec.protocol);
                            } else {
                                const jsonObj = await res.json();
                                if (jsonObj?.error) {
                                    decoded = { text: "", model: jsonObj.model || "", errorObj: jsonObj, finishReason: "" };
                                } else {
                                    const choice = Array.isArray(jsonObj?.choices) ? jsonObj.choices[0] : null;
                                    decoded = {
                                        text: extractTextFromJsonObject(jsonObj, spec.protocol),
                                        model: String(jsonObj?.model || ""),
                                        errorObj: null,
                                        finishReason: String(choice?.finish_reason || jsonObj?.stop_reason || ""),
                                    };
                                }
                            }
                        } catch (readErr) {
                            if (
                                signal?.aborted ||
                                timedOut ||
                                controller?.signal?.aborted ||
                                readErr?.name === "AbortError"
                            ) {
                                throw readErr?.name === "AbortError" ? readErr : makeAbortError();
                            }
                            const msg = rawErrorMessage(readErr);
                            const isSyntax =
                                readErr instanceof SyntaxError ||
                                /JSON|Malformed response|unexpected token|unexpected end|unterminated/i.test(msg);
                            if (!isSyntax) throw readErr;
                            if (attempt < 2) {
                                await waitAbortable(900 * (attempt + 1), signal);
                                continue;
                            }
                            throw createAiError(
                                "invalidResponse",
                                `Invalid JSON payload: ${sanitizeErrorPreview(msg, 160)}`,
                                res.status,
                                { endpoint: endpointSafe, model: cfg.model }
                            );
                        }

                        if (decoded.errorObj) {
                            const detail = extractHttpErrorDetail(JSON.stringify(decoded.errorObj), 200);
                            if (attempt < 2 && isRetryableInlineError(decoded.errorObj, detail.message)) {
                                await waitAbortable(1100 * (attempt + 1), signal);
                                continue;
                            }
                            throw createAiError("invalidResponse", detail.message, res.status, {
                                serviceCode: detail.serviceCode,
                                endpoint: endpointSafe,
                                model: cfg.model,
                            });
                        }

                        if (!decoded.text) {
                            if (attempt < 2) {
                                await waitAbortable(800 * (attempt + 1), signal);
                                continue;
                            }
                            const hint = decoded.finishReason ? ` (finish_reason=${decoded.finishReason})` : "";
                            throw createAiError("invalidResponse", `Empty model response${hint}`, res.status, {
                                endpoint: endpointSafe,
                                model: cfg.model,
                            });
                        }

                        return {
                            text: decoded.text,
                            endpoint: endpointSafe,
                            model: decoded.model || cfg.model,
                            protocol: spec.protocol,
                            finishReason: decoded.finishReason,
                        };
                    }

                    let rawErr = "";
                    try {
                        rawErr = await res.text();
                    } catch (_) {}
                    const { message: errMessage, serviceCode } = extractHttpErrorDetail(rawErr, res.status);

                    if (healCount < 4 && tryHealBadRequest(spec, res.status, rawErr || errMessage)) {
                        healCount++;
                        attempt--;
                        continue;
                    }
                    if (res.status === 404 && healCount < 4 && stepDownAzureApiVersion(spec)) {
                        healCount++;
                        attempt--;
                        continue;
                    }

                    const errMeta = { serviceCode, endpoint: endpointSafe, model: cfg.model };
                    if ((res.status === 404 || res.status === 405) && isUnavailableRouteError(res.status, serviceCode, rawErr)) {
                        const routeErr = createAiError("routeUnavailable", errMessage, res.status, errMeta);
                        routeErr._canSwitchTarget = true;
                        throw routeErr;
                    }

                    if (RETRYABLE_STATUSES.has(res.status) && attempt < 2) {
                        const retryHeader = Number.parseFloat(res.headers?.get?.("retry-after") || "");
                        const delayMs =
                            Number.isFinite(retryHeader) && retryHeader > 0
                                ? Math.min(5000, Math.round(retryHeader * 1000))
                                : 1000 * (attempt + 1);
                        await waitAbortable(delayMs, signal);
                        continue;
                    }

                    const statusMap = {
                        401: "authError",
                        403: "forbiddenError",
                        404: "routeUnavailable",
                        405: "routeUnavailable",
                        429: "rateLimited",
                    };
                    throw createAiError(statusMap[res.status] || "httpError", errMessage, res.status, errMeta);
                } catch (err) {
                    if (signal?.aborted) throw makeAbortError();
                    const endpointSafe = safeEndpointUrl(spec.endpoint);
                    if ((err?.name === "AbortError" || timedOut) && timedOut) {
                        if (attempt < 1) {
                            await waitAbortable(800, signal);
                            continue;
                        }
                        throw createAiError("timeout", `${Math.round(activeTimeoutMs / 1000)}s`, 0, {
                            endpoint: endpointSafe,
                            model: cfg.model,
                        });
                    }
                    if (err?.ttCode) throw err;
                    if (attempt < 2) {
                        await waitAbortable(900 * (attempt + 1), signal);
                        continue;
                    }
                    throw createAiError(
                        "networkError",
                        sanitizeErrorPreview(rawErrorMessage(err) || "Network error", 220),
                        0,
                        { endpoint: endpointSafe, model: cfg.model }
                    );
                } finally {
                    if (timerId !== null) globalThis.clearTimeout(timerId);
                    signal?.removeEventListener?.("abort", onOuterAbort);
                }
            }
            throw createAiError("networkError", "Exceeded retry limit");
        }

        async function postChat(
            cfg,
            payloadSpec,
            { signal = null, initialTimeoutMs = STREAM_INITIAL_TIMEOUT_MS, idleTimeoutMs = STREAM_IDLE_TIMEOUT_MS } = {}
        ) {
            const fetchFn = resolveFetchFn();
            if (!fetchFn) throw createAiError("networkError", "fetch API unavailable");
            const AbortCtor = resolveAbortCtor();
            const targets = Array.isArray(cfg.targets) && cfg.targets.length ? cfg.targets : [];
            let lastErr = null;
            for (let i = 0; i < targets.length; i++) {
                try {
                    return await executeSingleTarget(targets[i], cfg, payloadSpec, {
                        signal,
                        initialTimeoutMs,
                        idleTimeoutMs,
                        fetchFn,
                        AbortCtor,
                    });
                } catch (err) {
                    lastErr = err;
                    if (!err?._canSwitchTarget || i + 1 >= targets.length) throw err;
                }
            }
            throw lastErr || createAiError("invalidBaseUrl", "No usable endpoint");
        }

        // =====================================================================
        // 3. 宽容 JSON 解析与纯结构化树校验（100% 尊重模型语义决策）
        // =====================================================================

        function repairLenientJsonText(raw) {
            const src = String(raw || "");
            let step1 = "";
            let inString = false;
            let escaped = false;
            const isIdentChar = (ch) => Boolean(ch && /[A-Za-z0-9_$]/.test(ch));

            for (let i = 0; i < src.length; i++) {
                const ch = src[i];
                if (inString) {
                    if (escaped) {
                        step1 += ch;
                        escaped = false;
                    } else if (ch === "\\") {
                        step1 += ch;
                        escaped = true;
                    } else if (ch === '"') {
                        step1 += ch;
                        inString = false;
                    } else if (ch === "\n") {
                        step1 += "\\n";
                    } else if (ch === "\r") {
                        step1 += "\\r";
                    } else if (ch === "\t") {
                        step1 += "\\t";
                    } else {
                        step1 += ch;
                    }
                    continue;
                }
                if (ch === '"') {
                    inString = true;
                    step1 += ch;
                    continue;
                }
                if (ch === "/" && src[i + 1] === "/") {
                    i += 2;
                    while (i < src.length && src[i] !== "\n") i++;
                    if (i < src.length) step1 += "\n";
                    continue;
                }
                if (ch === "/" && src[i + 1] === "*") {
                    i += 2;
                    while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
                    i++;
                    continue;
                }
                if (!isIdentChar(src[i - 1])) {
                    if (src.startsWith("None", i) && !isIdentChar(src[i + 4])) {
                        step1 += "null";
                        i += 3;
                        continue;
                    }
                    if (src.startsWith("True", i) && !isIdentChar(src[i + 4])) {
                        step1 += "true";
                        i += 3;
                        continue;
                    }
                    if (src.startsWith("False", i) && !isIdentChar(src[i + 5])) {
                        step1 += "false";
                        i += 4;
                        continue;
                    }
                }
                step1 += ch;
            }

            let out = "";
            inString = false;
            escaped = false;
            for (let i = 0; i < step1.length; i++) {
                const ch = step1[i];
                if (inString) {
                    out += ch;
                    if (escaped) escaped = false;
                    else if (ch === "\\") escaped = true;
                    else if (ch === '"') inString = false;
                    continue;
                }
                if (ch === '"') {
                    inString = true;
                    out += ch;
                    continue;
                }
                if (ch === ",") {
                    let j = i + 1;
                    while (j < step1.length && /\s/.test(step1[j])) j++;
                    if (step1[j] === "}" || step1[j] === "]") continue;
                }
                out += ch;
            }
            return out;
        }

        function parseLenientJson(str) {
            try {
                return JSON.parse(str);
            } catch (_) {
                return JSON.parse(repairLenientJsonText(str));
            }
        }

        function isLikelyStructuredPayload(val) {
            if (!val || typeof val !== "object") return false;
            if (Array.isArray(val)) return val.length > 0;
            return Boolean(
                (val.investigate && typeof val.investigate === "object") ||
                    Array.isArray(val.readTabIds) ||
                    Array.isArray(val.search) ||
                    Array.isArray(val.groups) ||
                    Array.isArray(val.newGroups) ||
                    Array.isArray(val.existingAssignments) ||
                    Array.isArray(val.assign) ||
                    Array.isArray(val.assignments) ||
                    Array.isArray(val.ungrouped) ||
                    Array.isArray(val.categories) ||
                    Array.isArray(val.folders) ||
                    Array.isArray(val.trees) ||
                    (typeof val.name === "string" && val.name.trim().length > 0)
            );
        }

        function extractBalancedJson(text) {
            const cleaned = String(text || "")
                .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
                .replace(/<think\b[^>]*>[\s\S]*$/i, "")
                .trim();
            if (!cleaned) return null;

            const candidates = [];
            const fenceRe = /```(?:json|javascript|js)?\s*([\s\S]*?)\s*```/gi;
            let fenceMatch;
            while ((fenceMatch = fenceRe.exec(cleaned)) !== null) {
                const inner = fenceMatch[1].trim();
                if (inner) candidates.push(inner);
            }
            const unclosedFence = cleaned.match(/```(?:json|javascript|js)?\s*([\s\S]+)$/i);
            if (unclosedFence && !candidates.length) {
                candidates.push(unclosedFence[1].trim());
            }
            candidates.push(cleaned);

            let fallbackParsed = null;
            for (const cand of candidates) {
                try {
                    const direct = parseLenientJson(cand);
                    if (isLikelyStructuredPayload(direct)) return direct;
                    fallbackParsed ??= direct;
                } catch (_) {}

                let scanString = false;
                let scanEscaped = false;
                for (let start = 0; start < cand.length; start++) {
                    const sCh = cand[start];
                    if (scanString) {
                        if (scanEscaped) scanEscaped = false;
                        else if (sCh === "\\") scanEscaped = true;
                        else if (sCh === '"') scanString = false;
                        continue;
                    }
                    if (sCh === '"') {
                        scanString = true;
                        continue;
                    }
                    if (sCh !== "{" && sCh !== "[") continue;

                    const openCh = sCh;
                    const closeCh = openCh === "{" ? "}" : "]";
                    let depth = 0;
                    let inString = false;
                    let escaped = false;
                    for (let i = start; i < cand.length; i++) {
                        const ch = cand[i];
                        if (escaped) {
                            escaped = false;
                            continue;
                        }
                        if (ch === "\\" && inString) {
                            escaped = true;
                            continue;
                        }
                        if (ch === '"') {
                            inString = !inString;
                            continue;
                        }
                        if (!inString) {
                            if (ch === openCh) {
                                depth++;
                            } else if (ch === closeCh && --depth === 0) {
                                try {
                                    const parsed = parseLenientJson(cand.slice(start, i + 1));
                                    if (isLikelyStructuredPayload(parsed)) return parsed;
                                    fallbackParsed ??= parsed;
                                    start = i;
                                } catch (_) {}
                                break;
                            }
                        }
                    }
                }
            }
            return fallbackParsed;
        }

        function pickGroupColorName(raw, usedColors, fallbackIdx) {
            const norm = String(raw || "").trim().toLowerCase();
            if (
                norm &&
                norm !== "grey" &&
                norm !== "gray" &&
                GROUP_COLORS.includes(norm) &&
                (!usedColors.has(norm) || usedColors.size >= GROUP_COLORS.length)
            ) {
                usedColors.add(norm);
                return norm;
            }
            for (let offset = 0; offset < GROUP_COLORS.length; offset++) {
                const candidate = GROUP_COLORS[(fallbackIdx + offset) % GROUP_COLORS.length];
                if (!usedColors.has(candidate)) {
                    usedColors.add(candidate);
                    return candidate;
                }
            }
            const fallback = GROUP_COLORS[fallbackIdx % GROUP_COLORS.length];
            usedColors.add(fallback);
            return fallback;
        }

        function cleanStructuralTitle(raw, { stripFieldLabel = false } = {}) {
            let text = String(raw || "")
                .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
                .replace(/<think\b[^>]*>[\s\S]*$/i, "")
                .replace(/```[\s\S]*?```/g, "")
                .replace(/[\r\n\t\u0000-\u001f]+/g, " ")
                .trim();
            if (stripFieldLabel) {
                text = text.replace(
                    /^(?:name|title|label|category|branch(?:\s*name|\s*title)?|group(?:\s*name|\s*title)?|虚拟分支名称?|虛擬分支名稱?|分支名称?|分支名稱?|分类名称?|分類名稱?|标签树名称?|分頁樹名稱?|名称|名稱|主题|主題|标题|標題|名前|タイトル|이름|제목|tên|tiêu\s*đề|judul|nama|ชื่อ|หัวข้อ|titel|nom|intitulé|nombre|título|nome|titolo|название|заголовок|назва|nazwa|tytuł|naam|başlık|název|názov|név|cím|nume|titlu|име|заглавие|navn|namn|nimi|nosaukums|pavadinimas|όνομα|τίτλος|izena|izenburua|naziv|enw|teitl|ainm|teideal|heiti|titill|الاسم|العنوان|نام|عنوان|שם|כותרת)\s*[:：=\-]\s*/i,
                    ""
                );
            }
            text = text
                .replace(
                    /^(?:AI\s*(?:虚拟分支|虛擬分支|分支|分组|群組|Virtual\s+Branch|Branch|Group)\s*[·•:\-—]\s*|(?:来自|來自|From)\s*[:：]\s*)/i,
                    ""
                )
                .trim();
            for (const [openQ, closeQ] of [
                ['"', '"'],
                ["'", "'"],
                ["“", "”"],
                ["‘", "’"],
                ["「", "」"],
                ["『", "』"],
                ["《", "》"],
            ]) {
                if (text.length >= 3 && text.startsWith(openQ) && text.endsWith(closeQ)) {
                    const inner = text.slice(openQ.length, text.length - closeQ.length).trim();
                    if (inner && !inner.includes(closeQ)) {
                        text = inner;
                    }
                }
            }
            text = text.replace(/\s+/g, " ").trim();
            if (text.length > 80) text = text.slice(0, 80).trim();
            if (!text || /^(?:none|null|undefined|n\/a)$/i.test(text)) return "";
            return text;
        }

        function countEffectiveNormalizedTabs(list) {
            return (list || []).reduce(
                (acc, node) =>
                    acc +
                    (node.folder
                        ? countEffectiveNormalizedTabs(node.children)
                        : 1 + countEffectiveNormalizedTabs(node.children)),
                0
            );
        }

        function flattenNormalizedFolders(list, out = []) {
            for (const item of list || []) {
                if (item.folder) {
                    flattenNormalizedFolders(item.children, out);
                } else {
                    const flatKids = [];
                    flattenNormalizedFolders(item.children, flatKids);
                    out.push({ id: item.id, children: flatKids });
                }
            }
            return out;
        }

        function createTreeItemNormalizer(validCount, maxDepth, seenIds) {
            const depthLimit = Number.isFinite(maxDepth) && maxDepth > 0 ? maxDepth : Infinity;
            const normalizeItems = (rawList, currentDepth, overflowOut) => {
                if (!Array.isArray(rawList)) return [];
                const out = [];
                for (const entry of rawList) {
                    const isTuple = Array.isArray(entry);
                    const rawId =
                        typeof entry === "number" || typeof entry === "string"
                            ? entry
                            : isTuple
                              ? entry[0]
                              : entry?.id ?? entry?.tabId ?? entry?.tab_id ?? entry?.index;
                    const hasExplicitId =
                        rawId !== undefined && rawId !== null && String(rawId).trim() !== "";
                    const id = hasExplicitId ? Number.parseInt(String(rawId).trim(), 10) : NaN;
                    const childCandidate = isTuple
                        ? entry[1]
                        : entry && typeof entry === "object"
                          ? entry.items ?? entry.children ?? entry.subItems ?? entry.subtabs ?? entry.tabs ?? entry.nodes ?? entry.entries
                          : null;
                    const rawChildren = Array.isArray(childCandidate) ? childCandidate : [];

                    // 识别嵌套子虚拟文件夹（无数值 id，具备文件夹名称与子项列表）
                    if (!isTuple && !hasExplicitId && entry && typeof entry === "object" && rawChildren.length > 0) {
                        const folderName = cleanStructuralTitle(
                            entry.name ?? entry.title ?? entry.folder ?? entry.group ?? entry.label ?? entry.category ?? ""
                        );
                        if (folderName) {
                            if (currentDepth >= depthLimit) {
                                const rescued = normalizeItems(rawChildren, currentDepth, overflowOut);
                                if (currentDepth <= depthLimit) out.push(...rescued);
                                else overflowOut.push(...rescued);
                            } else {
                                const extraSiblings = [];
                                const folderChildren = normalizeItems(rawChildren, currentDepth + 1, extraSiblings);
                                if (countEffectiveNormalizedTabs(folderChildren) >= 2) {
                                    out.push(
                                        {
                                            folder: true,
                                            name: folderName,
                                            children: folderChildren,
                                        },
                                        ...extraSiblings
                                    );
                                } else if (folderChildren.length || extraSiblings.length) {
                                    out.push(...folderChildren, ...extraSiblings);
                                }
                            }
                            continue;
                        }
                    }

                    if (!Number.isInteger(id) || id < 1 || id > validCount || seenIds.has(id)) {
                        const rescued = normalizeItems(rawChildren, currentDepth, overflowOut);
                        if (currentDepth <= depthLimit) out.push(...rescued);
                        else overflowOut.push(...rescued);
                        continue;
                    }

                    seenIds.add(id);
                    if (currentDepth >= depthLimit) {
                        const node = { id, children: [] };
                        if (currentDepth === depthLimit) {
                            out.push(node);
                            normalizeItems(rawChildren, currentDepth + 1, out);
                        } else {
                            overflowOut.push(node);
                            normalizeItems(rawChildren, currentDepth + 1, overflowOut);
                        }
                    } else {
                        const extraSiblings = [];
                        const children = normalizeItems(rawChildren, currentDepth + 1, extraSiblings);
                        out.push({ id, children }, ...extraSiblings);
                    }
                }
                return out;
            };
            return normalizeItems;
        }

        function normalizeAiGroups(
            parsed,
            validCount,
            maxDepth,
            otherGroupLabel,
            { missingToUngrouped = false } = {}
        ) {
            const rawGroups =
                parsed?.groups ??
                parsed?.categories ??
                parsed?.folders ??
                parsed?.trees ??
                (Array.isArray(parsed) ? parsed : null);
            const rawUngrouped = parsed?.ungrouped ?? parsed?.standalone ?? parsed?.singletons ?? [];
            if ((!Array.isArray(rawGroups) || !rawGroups.length) && (!Array.isArray(rawUngrouped) || !rawUngrouped.length)) {
                return null;
            }

            const seenIds = new Set();
            const normalizeItems = createTreeItemNormalizer(validCount, maxDepth, seenIds);
            const groups = [];
            const groupByNameKey = new Map();
            const usedColors = new Set();

            for (const g of Array.isArray(rawGroups) ? rawGroups : []) {
                if (!g || typeof g !== "object") continue;
                const name = cleanStructuralTitle(g.name ?? g.title ?? g.group ?? g.label ?? g.category ?? "");
                const rawGroupItems = g.items ?? g.ids ?? g.tabIds ?? g.tab_ids ?? g.tabs ?? g.nodes ?? g.children ?? g.entries ?? [];
                const overflow = [];
                const items = normalizeItems(Array.isArray(rawGroupItems) ? rawGroupItems : [], 1, overflow);
                if (overflow.length) items.push(...overflow);
                if (!items.length) continue;

                const nameKey = name ? name.toLowerCase() : "";
                if (nameKey && groupByNameKey.has(nameKey)) {
                    groupByNameKey.get(nameKey).items.push(...items);
                    continue;
                }
                const groupObj = {
                    name: name || `${otherGroupLabel || "Group"} ${groups.length + 1}`,
                    color: pickGroupColorName(g.color, usedColors, groups.length),
                    items,
                };
                groups.push(groupObj);
                if (nameKey) groupByNameKey.set(nameKey, groupObj);
            }

            const ungrouped = [];
            if (Array.isArray(rawUngrouped) && rawUngrouped.length) {
                const overflow = [];
                const normUngrouped = normalizeItems(rawUngrouped, 1, overflow);
                for (const item of flattenNormalizedFolders([...normUngrouped, ...overflow])) {
                    ungrouped.push({ id: item.id, children: item.children || [] });
                }
            }

            if (!groups.length && !ungrouped.length) return null;

            const missing = [];
            for (let id = 1; id <= validCount; id++) {
                if (!seenIds.has(id)) missing.push({ id, children: [] });
            }
            if (missing.length) {
                if (missingToUngrouped) {
                    ungrouped.push(...missing);
                } else {
                    const fallbackName = String(otherGroupLabel || "Other").trim() || "Other";
                    const existingFallback = groupByNameKey.get(fallbackName.toLowerCase());
                    if (existingFallback) {
                        existingFallback.items.push(...missing);
                    } else {
                        groups.push({
                            name: fallbackName,
                            color: pickGroupColorName("", usedColors, groups.length),
                            items: missing,
                        });
                    }
                }
            }
            return { groups, ungrouped };
        }

        function normalizeTreeReorganizeResult(parsed, validCount, validTreeKeys, maxDepth, otherGroupLabel) {
            if (!parsed || typeof parsed !== "object") return null;
            const allowedKeys =
                validTreeKeys instanceof Set
                    ? validTreeKeys
                    : new Set(Array.isArray(validTreeKeys) ? validTreeKeys : []);
            const rawExisting =
                parsed.existingAssignments ??
                parsed.existingTrees ??
                parsed.existing ??
                parsed.assignments ??
                parsed.assign ??
                [];
            const rawNewGroups =
                parsed.newGroups ??
                parsed.groups ??
                parsed.categories ??
                parsed.folders ??
                (Array.isArray(parsed) ? parsed : []);

            const seenIds = new Set();
            const normalizeItems = createTreeItemNormalizer(validCount, maxDepth, seenIds);

            const existingAssignments = [];
            const existingByKey = new Map();
            const rescuedFromInvalidExisting = [];

            for (const ex of Array.isArray(rawExisting) ? rawExisting : []) {
                if (!ex || typeof ex !== "object") continue;
                const treeKey = String(
                    ex.treeKey ?? ex.targetTreeKey ?? ex.to ?? ex.target ?? ex.group ?? ex.treeId ?? ex.id ?? ""
                ).trim();
                const rawExItems = ex.items ?? ex.ids ?? ex.tabIds ?? ex.tab_ids ?? ex.tabs ?? ex.nodes ?? ex.children ?? ex.entries ?? [];
                const overflow = [];
                const items = normalizeItems(Array.isArray(rawExItems) ? rawExItems : [], 1, overflow);
                if (overflow.length) items.push(...overflow);
                if (!items.length) continue;

                if (treeKey && allowedKeys.has(treeKey)) {
                    if (existingByKey.has(treeKey)) {
                        existingByKey.get(treeKey).items.push(...items);
                    } else {
                        const entryObj = { treeKey, items };
                        existingAssignments.push(entryObj);
                        existingByKey.set(treeKey, entryObj);
                    }
                } else {
                    const fallbackTitle = cleanStructuralTitle(ex.name || ex.title || "", { stripFieldLabel: true });
                    rescuedFromInvalidExisting.push({ name: fallbackTitle, items });
                }
            }

            const newGroups = [];
            const groupByNameKey = new Map();
            const usedColors = new Set();

            for (const g of Array.isArray(rawNewGroups) ? rawNewGroups : []) {
                if (!g || typeof g !== "object") continue;
                const name = cleanStructuralTitle(g.name ?? g.title ?? g.group ?? g.label ?? g.category ?? "", {
                    stripFieldLabel: true,
                });
                const rawGroupItems = g.items ?? g.ids ?? g.tabIds ?? g.tab_ids ?? g.tabs ?? g.nodes ?? g.children ?? g.entries ?? [];
                const overflow = [];
                const items = normalizeItems(Array.isArray(rawGroupItems) ? rawGroupItems : [], 1, overflow);
                if (overflow.length) items.push(...overflow);
                if (!items.length) continue;

                const nameKey = name ? name.toLowerCase() : "";
                if (nameKey && groupByNameKey.has(nameKey)) {
                    groupByNameKey.get(nameKey).items.push(...items);
                    continue;
                }
                const groupObj = {
                    name: name || `${otherGroupLabel || "Group"} ${newGroups.length + 1}`,
                    color: pickGroupColorName(g.color, usedColors, newGroups.length),
                    items,
                };
                newGroups.push(groupObj);
                if (nameKey) groupByNameKey.set(nameKey, groupObj);
            }

            for (const rescued of rescuedFromInvalidExisting) {
                const nameKey = rescued.name ? rescued.name.toLowerCase() : "";
                if (nameKey && groupByNameKey.has(nameKey)) {
                    groupByNameKey.get(nameKey).items.push(...rescued.items);
                } else {
                    const groupObj = {
                        name: rescued.name || `${otherGroupLabel || "Group"} ${newGroups.length + 1}`,
                        color: pickGroupColorName("", usedColors, newGroups.length),
                        items: rescued.items,
                    };
                    newGroups.push(groupObj);
                    if (nameKey) groupByNameKey.set(nameKey, groupObj);
                }
            }

            if (!existingAssignments.length && !newGroups.length) return null;

            const missing = [];
            for (let id = 1; id <= validCount; id++) {
                if (!seenIds.has(id)) missing.push({ id, children: [] });
            }
            if (missing.length) {
                const fallbackName = String(otherGroupLabel || "Other").trim() || "Other";
                const existingFallback = groupByNameKey.get(fallbackName.toLowerCase());
                if (existingFallback) {
                    existingFallback.items.push(...missing);
                } else {
                    newGroups.push({
                        name: fallbackName,
                        color: pickGroupColorName("", usedColors, newGroups.length),
                        items: missing,
                    });
                }
            }
            return { existingAssignments, newGroups };
        }

        // =====================================================================
        // 4. 真实无损上下文序列化与极简目标提示词
        // =====================================================================

        function unwrapNestedTabUrl(rawUrl) {
            let current = String(rawUrl || "").trim();
            for (let hop = 0; hop < 3 && current; hop++) {
                try {
                    const u = new URL(current);
                    if (
                        (u.protocol === "about:" && u.pathname === "reader") ||
                        (u.protocol === "moz-extension:" && u.pathname.endsWith("/restore-bridge.html"))
                    ) {
                        const inner = u.searchParams.get("url");
                        if (inner) {
                            current = inner.trim();
                            continue;
                        }
                    }
                } catch (_) {}
                break;
            }
            return current;
        }

        /**
         * 生成模型最易自然理解的紧凑可读 URL（仅剔除广告追踪与鉴权噪声，保留真实域名/路径/语义查询）
         */
        function compactReadableUrl(rawUrl) {
            const url = unwrapNestedTabUrl(rawUrl);
            if (!url || /^data:/i.test(url)) return "";
            if (/^about:/i.test(url)) return url.slice(0, 64);
            try {
                const u = new URL(url);
                if (u.protocol === "moz-extension:") return `ext:${(u.pathname || "").slice(0, 64)}`;
                if (u.protocol === "file:") {
                    const parts = u.pathname.split("/").filter(Boolean);
                    return `file://${parts.slice(-3).join("/").slice(0, 96)}`;
                }
                const host = (u.hostname || "").replace(/^www\./i, "");
                let out = host + (u.pathname && u.pathname !== "/" ? u.pathname.replace(/\/+$/, "") : "");
                if (u.search) {
                    const kept = [];
                    for (const [k, v] of new URLSearchParams(u.search).entries()) {
                        if (
                            !k ||
                            !v ||
                            v.length > 48 ||
                            /^(?:utm_|fbclid|gclid|msclkid|dclid|yclid|spm|scm|vd_source|_hs|mc_|token$|access_token$|refresh_token$|id_token$|session)/i.test(
                                k
                            )
                        ) {
                            continue;
                        }
                        kept.push(`${k}=${v}`);
                        if (kept.length >= 3) break;
                    }
                    if (kept.length) out += `?${kept.join("&")}`;
                }
                if (u.hash && u.hash.length > 1) {
                    let h = u.hash.slice(1);
                    try {
                        h = decodeURIComponent(h);
                    } catch (_) {}
                    if (h && !/^(?:access_token|id_token|refresh_token|token=|state=|code=)/i.test(h) && h.length <= 48) {
                        out += `#${h}`;
                    }
                }
                return out.slice(0, 140);
            } catch (_) {
                return url.slice(0, 100);
            }
        }

        function serializeTabEntries(entries) {
            const len = entries.length;
            return entries.map((entry, idx) => {
                const item = {
                    id: idx + 1,
                    title: String(entry.title || "").trim().slice(0, 180),
                };
                const cleanUrl = compactReadableUrl(entry.url);
                if (cleanUrl) item.url = cleanUrl;
                const siteName = String(entry.siteName || "").replace(/\s+/g, " ").trim().slice(0, 48);
                if (siteName && !item.title.toLowerCase().includes(siteName.toLowerCase())) {
                    item.site = siteName;
                }
                const excerpt = String(entry.excerpt || "").replace(/\s+/g, " ").trim().slice(0, 240);
                if (excerpt && excerpt.toLowerCase() !== item.title.toLowerCase()) {
                    item.excerpt = excerpt;
                }
                if (
                    Number.isInteger(entry.parentId) &&
                    entry.parentId >= 1 &&
                    entry.parentId <= len &&
                    entry.parentId !== idx + 1
                ) {
                    item.from = entry.parentId;
                } else if (entry.openedFrom) {
                    const openedFrom = String(entry.openedFrom).replace(/\s+/g, " ").trim().slice(0, 80);
                    if (openedFrom) item.openedFrom = openedFrom;
                }
                if (entry.prevTitle) {
                    const prev = String(entry.prevTitle).replace(/\s+/g, " ").trim().slice(0, 80);
                    if (prev && prev !== item.title) item.prevPage = prev;
                }
                if (entry.splitTitles && entry.splitTitles.length > 1) {
                    item.split = entry.splitTitles.map((t) => String(t || "").trim().slice(0, 64));
                }
                if (entry.container) {
                    const container = String(entry.container).trim().slice(0, 32);
                    if (container) item.container = container;
                }
                if (Number.isInteger(entry.recentClicks) && entry.recentClicks > 0) {
                    item.recentClicks = entry.recentClicks;
                }
                if (entry.lastActive) {
                    item.lastActive = String(entry.lastActive).trim().slice(0, 20);
                }
                if (entry.openedAgo) {
                    item.openedAgo = String(entry.openedAgo).trim().slice(0, 20);
                }
                if (Number.isInteger(entry.navSteps) && entry.navSteps >= 2) {
                    item.navSteps = entry.navSteps;
                }
                if (entry.isActive) {
                    item.active = true;
                }
                if (entry.playingMedia) {
                    item.playingMedia = true;
                }
                if (entry.bookmarked) {
                    item.bookmarked = true;
                }
                if (entry.isPending && !item.excerpt) {
                    item.unloaded = true;
                }
                return item;
            });
        }

        // =====================================================================
        // 4.5 自主信息获取引擎（原网页抓取摘要 + 多源公开知识/代码库联网搜索）
        // =====================================================================

        function isPublicWebUrl(rawUrl) {
            const unwrapped = unwrapNestedTabUrl(rawUrl);
            if (!unwrapped) return null;
            let u;
            try {
                u = new URL(unwrapped);
            } catch (_) {
                return null;
            }
            if (u.protocol !== "http:" && u.protocol !== "https:") return null;
            const h = normalizeHostname(u.hostname);
            if (
                !h ||
                (!h.includes(":") && !h.includes(".")) ||
                isLocalAIHostname(h) ||
                h.endsWith(".local") ||
                h.endsWith(".internal") ||
                h.endsWith(".lan") ||
                h.endsWith(".home.arpa")
            ) {
                return null;
            }
            if (
                /^(?:10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(
                    h
                ) ||
                h === "::" ||
                h === "::1" ||
                h.startsWith("::ffff:") ||
                h.startsWith("fe80:") ||
                h.startsWith("fc") ||
                h.startsWith("fd")
            ) {
                return null;
            }
            return u;
        }

        function decodeHtmlEntities(raw) {
            return String(raw || "")
                .replace(/&nbsp;/gi, " ")
                .replace(/&amp;/gi, "&")
                .replace(/&lt;/gi, "<")
                .replace(/&gt;/gi, ">")
                .replace(/&quot;/gi, '"')
                .replace(/&#39;|&apos;/gi, "'")
                .replace(/&#x([0-9a-f]{1,6});/gi, (_, hex) => {
                    const cp = Number.parseInt(hex, 16);
                    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : " ";
                })
                .replace(/&#(\d{1,7});/g, (_, dec) => {
                    const cp = Number.parseInt(dec, 10);
                    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : " ";
                })
                .replace(/\s+/g, " ")
                .trim();
        }

        function stripHtmlTags(raw) {
            return decodeHtmlEntities(String(raw || "").replace(/<[^>]+>/g, " "));
        }

        function extractMetaContent(html, attrPattern) {
            const re1 = new RegExp(`<meta\\b[^>]*\\b(?:name|property)=["']${attrPattern}["'][^>]*\\bcontent=["']([^"']+)["']`, "i");
            const m1 = html.match(re1);
            if (m1?.[1]) return decodeHtmlEntities(m1[1]);
            const re2 = new RegExp(`<meta\\b[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b(?:name|property)=["']${attrPattern}["']`, "i");
            const m2 = html.match(re2);
            return m2?.[1] ? decodeHtmlEntities(m2[1]) : "";
        }

        function extractHtmlPageDigest(html) {
            const src = String(html || "").slice(0, 96000);
            if (!src) return null;
            const titleMatch = src.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            const title = titleMatch ? stripHtmlTags(titleMatch[1]).slice(0, 140) : "";
            const description = (
                extractMetaContent(src, "description") ||
                extractMetaContent(src, "og:description") ||
                extractMetaContent(src, "twitter:description")
            ).slice(0, 260);
            const siteName = extractMetaContent(src, "og:site_name").slice(0, 60);

            const headings = [];
            const hRe = /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi;
            let hm;
            while ((hm = hRe.exec(src)) !== null && headings.length < 4) {
                const hText = stripHtmlTags(hm[1]).slice(0, 90);
                if (hText && !headings.includes(hText)) headings.push(hText);
            }

            const bodyRemoved = src
                .replace(/<!--[\s\S]*?-->/g, " ")
                .replace(/<(?:script|style|noscript|svg|template|iframe|canvas|nav|footer|header)\b[\s\S]*?<\/(?:script|style|noscript|svg|template|iframe|canvas|nav|footer|header)>/gi, " ");
            const bodyMatch = bodyRemoved.match(/<body\b[^>]*>([\s\S]*)/i);
            const snippet = stripHtmlTags(bodyMatch ? bodyMatch[1] : bodyRemoved).slice(0, 380);

            if (!title && !description && !headings.length && !snippet) return null;
            const out = {};
            if (title) out.title = title;
            if (siteName) out.siteName = siteName;
            if (description) out.description = description;
            if (headings.length) out.headings = headings;
            if (snippet && snippet !== description) out.snippet = snippet;
            return out;
        }

        async function fetchBoundedText(urlStr, { fetchFn, AbortCtor, signal, timeoutMs = 5500, maxBytes = 65536, headers = {} }) {
            throwIfAborted(signal);
            const controller = AbortCtor ? new AbortCtor() : null;
            const onAbort = () => controller?.abort?.();
            signal?.addEventListener?.("abort", onAbort, { once: true });
            const timer = globalThis.setTimeout(() => controller?.abort?.(), timeoutMs);
            try {
                const res = await fetchFn(urlStr, {
                    method: "GET",
                    headers,
                    credentials: "omit",
                    referrerPolicy: "no-referrer",
                    signal: controller?.signal,
                });
                if (!res || !res.ok) return "";
                if (res.url && !isPublicWebUrl(res.url)) return "";
                if (typeof res.body?.getReader === "function" && typeof TextDecoder === "function") {
                    const reader = res.body.getReader();
                    const decoder = new TextDecoder("utf-8");
                    let acc = "";
                    let readBytes = 0;
                    while (readBytes < maxBytes) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        if (value && value.byteLength > 0) {
                            readBytes += value.byteLength;
                            acc += decoder.decode(value, { stream: true });
                        }
                    }
                    acc += decoder.decode();
                    try {
                        await reader.cancel?.();
                    } catch (_) {}
                    return acc.slice(0, maxBytes);
                }
                if (typeof res.text === "function") {
                    const txt = await res.text();
                    return String(txt || "").slice(0, maxBytes);
                }
                if (typeof res.json === "function") {
                    const obj = await res.json();
                    return JSON.stringify(obj || {}).slice(0, maxBytes);
                }
                return "";
            } catch (_) {
                if (signal?.aborted) throw makeAbortError();
                return "";
            } finally {
                globalThis.clearTimeout(timer);
                signal?.removeEventListener?.("abort", onAbort);
            }
        }

        async function fetchBoundedJson(urlStr, opts) {
            const txt = await fetchBoundedText(urlStr, {
                ...opts,
                maxBytes: opts.maxBytes || 49152,
                headers: { Accept: "application/json", ...(opts.headers || {}) },
            });
            if (!txt) return null;
            try {
                return JSON.parse(txt);
            } catch (_) {
                return null;
            }
        }

        async function fetchSingleTabDetail(localId, rawEntry, ctx) {
            const parsedUrl = isPublicWebUrl(rawEntry?.url);
            if (!parsedUrl) {
                return {
                    id: localId,
                    url: compactReadableUrl(rawEntry?.url || ""),
                    note: "Non-public or browser-internal tab URL; infer from title/url.",
                };
            }
            const tasks = [
                fetchBoundedText(parsedUrl.toString(), {
                    ...ctx,
                    timeoutMs: 5500,
                    maxBytes: 65536,
                    headers: { Accept: "text/html,application/xhtml+xml;q=0.9,text/plain;q=0.8" },
                }),
            ];
            const ghMatch =
                normalizeHostname(parsedUrl.hostname) === "github.com"
                    ? parsedUrl.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/)
                    : null;
            if (ghMatch && !["orgs", "topics", "search", "settings", "notifications", "marketplace", "explore"].includes(ghMatch[1].toLowerCase())) {
                tasks.push(
                    fetchBoundedJson(`https://api.github.com/repos/${encodeURIComponent(ghMatch[1])}/${encodeURIComponent(ghMatch[2].replace(/\.git$/i, ""))}`, {
                        ...ctx,
                        timeoutMs: 4500,
                        headers: { Accept: "application/vnd.github+json" },
                    })
                );
            }
            const [htmlText, ghRepo] = await Promise.all(tasks);
            let digest = extractHtmlPageDigest(htmlText);

            // 若深层链接为前端空壳 SPA 或未能提取描述，回退抓取根域名首页元信息辅助理解站点定位
            if ((!digest || (!digest.description && (!digest.snippet || digest.snippet.length < 32))) && parsedUrl.pathname !== "/") {
                const rootHtml = await fetchBoundedText(`${parsedUrl.origin}/`, {
                    ...ctx,
                    timeoutMs: 3200,
                    maxBytes: 32768,
                    headers: { Accept: "text/html,application/xhtml+xml;q=0.9" },
                });
                const rootDigest = extractHtmlPageDigest(rootHtml);
                if (rootDigest) {
                    digest = {
                        ...rootDigest,
                        ...digest,
                        siteSummary: rootDigest.description || rootDigest.title || "",
                    };
                }
            }

            const result = { id: localId, url: compactReadableUrl(parsedUrl.toString()) };
            if (ghRepo && typeof ghRepo === "object" && (ghRepo.description || ghRepo.topics?.length)) {
                result.githubRepo = {
                    fullName: ghRepo.full_name || "",
                    description: String(ghRepo.description || "").slice(0, 220),
                    language: ghRepo.language || "",
                    topics: Array.isArray(ghRepo.topics) ? ghRepo.topics.slice(0, 8) : [],
                    homepage: ghRepo.homepage || "",
                };
            }
            if (digest) Object.assign(result, digest);
            return result;
        }

        async function fetchTabDetails(tabIds, rawEntries, ctx) {
            const validIds = [...new Set(tabIds)]
                .filter((id) => Number.isInteger(id) && id >= 1 && id <= rawEntries.length)
                .slice(0, 10);
            if (!validIds.length) return [];
            return Promise.all(validIds.map((id) => fetchSingleTabDetail(id, rawEntries[id - 1], ctx)));
        }

        async function runSinglePublicSearch(query, ctx) {
            const q = String(query || "").trim().slice(0, 100);
            if (!q) return null;
            const enc = encodeURIComponent(q);
            const [zhWiki, enWiki, ghSearch, hnSearch, seSearch] = await Promise.all([
                fetchBoundedJson(
                    `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc}&srlimit=2&utf8=1&format=json&origin=*`,
                    { ...ctx, timeoutMs: 4800 }
                ),
                fetchBoundedJson(
                    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc}&srlimit=2&utf8=1&format=json&origin=*`,
                    { ...ctx, timeoutMs: 4800 }
                ),
                fetchBoundedJson(`https://api.github.com/search/repositories?q=${enc}&per_page=3`, {
                    ...ctx,
                    timeoutMs: 4800,
                    headers: { Accept: "application/vnd.github+json" },
                }),
                fetchBoundedJson(`https://hn.algolia.com/api/v1/search?query=${enc}&hitsPerPage=3`, {
                    ...ctx,
                    timeoutMs: 4800,
                }),
                fetchBoundedJson(
                    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${enc}&site=stackoverflow&pagesize=2`,
                    { ...ctx, timeoutMs: 4800 }
                ),
            ]);

            const hits = [];
            for (const item of zhWiki?.query?.search || []) {
                const snippet = stripHtmlTags(item?.snippet || "").slice(0, 180);
                if (item?.title) hits.push({ source: "Wikipedia-ZH", title: item.title, snippet });
            }
            for (const item of enWiki?.query?.search || []) {
                const snippet = stripHtmlTags(item?.snippet || "").slice(0, 180);
                if (item?.title) hits.push({ source: "Wikipedia-EN", title: item.title, snippet });
            }
            for (const repo of ghSearch?.items || []) {
                if (repo?.full_name) {
                    const desc = [
                        repo.description ? String(repo.description).slice(0, 160) : "",
                        Array.isArray(repo.topics) && repo.topics.length ? `topics: ${repo.topics.slice(0, 6).join(", ")}` : "",
                        repo.language ? `lang: ${repo.language}` : "",
                    ]
                        .filter(Boolean)
                        .join(" | ");
                    hits.push({ source: "GitHub", title: repo.full_name, snippet: desc, url: compactReadableUrl(repo.html_url || "") });
                }
            }
            for (const hit of hnSearch?.hits || []) {
                if (hit?.title) {
                    const text = stripHtmlTags(hit.story_text || hit.comment_text || "").slice(0, 140);
                    hits.push({
                        source: "HackerNews",
                        title: String(hit.title).slice(0, 120),
                        ...(text ? { snippet: text } : {}),
                        ...(hit.url ? { url: compactReadableUrl(hit.url) } : {}),
                    });
                }
            }
            for (const qItem of seSearch?.items || []) {
                if (qItem?.title) {
                    hits.push({
                        source: "StackOverflow",
                        title: decodeHtmlEntities(qItem.title).slice(0, 120),
                        ...(Array.isArray(qItem.tags) && qItem.tags.length ? { snippet: `tags: ${qItem.tags.slice(0, 5).join(", ")}` } : {}),
                    });
                }
            }
            return { query: q, results: hits.slice(0, 7) };
        }

        async function executePublicWebSearches(queries, ctx) {
            const unique = [];
            const seen = new Set();
            for (const raw of queries || []) {
                const q = String(raw || "").trim().slice(0, 100);
                const key = q.toLowerCase();
                if (q && !seen.has(key)) {
                    seen.add(key);
                    unique.push(q);
                    if (unique.length >= 6) break;
                }
            }
            if (!unique.length) return [];
            const settled = await Promise.all(unique.map((q) => runSinglePublicSearch(q, ctx)));
            return settled.filter(Boolean);
        }

        function extractInvestigationRequest(parsed, maxId) {
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
            if (
                Array.isArray(parsed.groups) ||
                Array.isArray(parsed.newGroups) ||
                Array.isArray(parsed.existingAssignments) ||
                Array.isArray(parsed.assign) ||
                Array.isArray(parsed.assignments) ||
                (typeof parsed.name === "string" && parsed.name.trim())
            ) {
                return null;
            }
            const inv =
                parsed.investigate && typeof parsed.investigate === "object"
                    ? parsed.investigate
                    : Array.isArray(parsed.readTabIds) || Array.isArray(parsed.search)
                      ? parsed
                      : null;
            if (!inv) return null;
            const rawIds = inv.readTabIds ?? inv.tabIds ?? inv.tabs ?? [];
            const rawQueries = inv.search ?? inv.queries ?? inv.webSearch ?? [];
            const readTabIds = [...new Set(
                (Array.isArray(rawIds) ? rawIds : [])
                    .map((v) => Number.parseInt(String(v ?? "").trim(), 10))
                    .filter((id) => Number.isInteger(id) && id >= 1 && id <= maxId)
            )].slice(0, 10);
            const search = [];
            const seenQ = new Set();
            for (const q of Array.isArray(rawQueries) ? rawQueries : []) {
                const clean = String(q || "").trim().slice(0, 100);
                if (clean && !seenQ.has(clean.toLowerCase())) {
                    seenQ.add(clean.toLowerCase());
                    search.push(clean);
                    if (search.length >= 6) break;
                }
            }
            if (!readTabIds.length && !search.length) return null;
            return { readTabIds, search };
        }

        async function runInvestigativeSession(
            cfg,
            {
                system,
                initialUserObj,
                rawEntries,
                signal = null,
                onStatus = null,
                maxRounds = MAX_INVESTIGATE_ROUNDS,
                initialTimeoutMs = STREAM_INITIAL_TIMEOUT_MS,
                idleTimeoutMs = STREAM_IDLE_TIMEOUT_MS,
            }
        ) {
            const fetchFn = resolveFetchFn();
            const AbortCtor = resolveAbortCtor();
            const messages = [{ role: "user", content: JSON.stringify(initialUserObj) }];

            for (let round = 0; round <= maxRounds; round++) {
                throwIfAborted(signal);
                const res = await postChat(
                    cfg,
                    { system, messages, stream: true },
                    { signal, initialTimeoutMs, idleTimeoutMs }
                );
                if (round >= maxRounds || !fetchFn) {
                    return res;
                }
                const parsed = extractBalancedJson(res.text);
                const inv = extractInvestigationRequest(parsed, rawEntries.length);
                if (!inv) {
                    return res;
                }
                onStatus?.({
                    phase: "investigating",
                    round: round + 1,
                    readCount: inv.readTabIds.length,
                    searchCount: inv.search.length,
                });
                const toolCtx = { fetchFn, AbortCtor, signal };
                const [pages, search] = await Promise.all([
                    inv.readTabIds.length ? fetchTabDetails(inv.readTabIds, rawEntries, toolCtx) : Promise.resolve([]),
                    inv.search.length ? executePublicWebSearches(inv.search, toolCtx) : Promise.resolve([]),
                ]);
                onStatus?.({ phase: "analyzing", round: round + 1 });
                messages.push({
                    role: "assistant",
                    content: JSON.stringify({ investigate: inv }),
                });
                messages.push({
                    role: "user",
                    content: JSON.stringify({
                        investigationResults: {
                            ...(pages.length ? { pages } : {}),
                            ...(search.length ? { search } : {}),
                        },
                        instruction:
                            round + 1 >= maxRounds
                                ? "Information gathering complete. Now deduce every tab's intent and output ONLY the final result JSON."
                                : "Use this retrieved context to understand unfamiliar tabs. Only request one more `investigate` turn if critical unknowns remain; otherwise output ONLY the final result JSON.",
                    }),
                });
            }
            throw createAiError("invalidResponse", "Exceeded investigation rounds");
        }

        let cachedPromptPacks = null;
        let cachedPromptCompareList = null;

        const PROMPT_LOCALE_ALIASES = Object.freeze({
            zh: "zh-CN",
            "zh-hans": "zh-CN",
            "zh-cn": "zh-CN",
            "zh-sg": "zh-CN",
            "zh-my": "zh-CN",
            "zh-hant": "zh-TW",
            "zh-tw": "zh-TW",
            "zh-hk": "zh-TW",
            "zh-mo": "zh-TW",
            "zh-hant-hk": "zh-TW",
            "zh-hant-mo": "zh-TW",
            "zh-hant-tw": "zh-TW",
            en: "en-US",
            "en-us": "en-US",
            "en-ca": "en-US",
            "en-gb": "en-GB",
            "en-au": "en-GB",
            "en-nz": "en-GB",
            "en-ie": "en-GB",
            "en-za": "en-GB",
            "en-in": "en-GB",
            es: "es-ES",
            "es-es": "es-ES",
            "es-mx": "es-ES",
            "es-ar": "es-ES",
            "es-cl": "es-ES",
            "es-co": "es-ES",
            "es-pe": "es-ES",
            "es-419": "es-ES",
            pt: "pt-PT",
            "pt-pt": "pt-PT",
            "pt-br": "pt-BR",
            nb: "nb",
            "nb-no": "nb",
            no: "nb",
            nn: "nn-NO",
            "nn-no": "nn-NO",
            sv: "sv-SE",
            "sv-se": "sv-SE",
            "sv-fi": "sv-SE",
            ga: "ga-IE",
            "ga-ie": "ga-IE",
            iw: "he",
            in: "id",
        });

        function escapeRegExpLiteral(str) {
            return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        }

        function getBuiltInPromptPacks() {
            if (cachedPromptPacks) return cachedPromptPacks;
            cachedPromptPacks = {
                "zh-CN": {
                    langDesc: "Simplified Chinese (简体中文)",
                    depthBounded: "最多支持 {n} 级分支",
                    depthUnlimited: "支持多级分支（当前不限级数）",
                    build: (depthSpec) => [
                        "请代入这些标签页的有整理强迫症的使用者视角，按真实使用脉络将当前网页整理为主题聚焦、层次克制、顺手好用的浏览器标签树：",
                        "1. 洞察真实意图：综合网页标题、URL、站点与正文摘要（excerpt）、浏览脉络（from / openedFrom / prevPage / split）、容器与书签状态（container / bookmarked）以及近期点击与活跃信号（recentClicks / lastActive / openedAgo / active / playingMedia），判断每个标签页服务于哪项具体任务、研究课题或操作流程。",
                        "2. 未知必先查证：若仅凭现有元数据无法确认某页面的具体主题、专有术语、项目用途，或未加载页面（unloaded）语义不明，切勿按字面猜测；必须先调用调查指令抓取页面详情或联网检索，待上下文明确后再归类。",
                        "3. 实质主题优先，理性对待域名：按页面探讨或服务的实质课题归类，绝不按内容体裁、媒介形式或空泛的兜底大类建树；服务于同一具体课题的跨站点、跨体裁页面应聚入同一棵树。域名仅作辅助信号：在优先完成具体课题聚类后，若剩余页面同属某一垂直工具、工作台或产品后台且聚合后顺手自然，可归入同一棵树；但通用内容社区、代码托管、资讯或搜索平台上主题互不相关的页面，绝不因同域名而强行合并。与其他页面均无共同具体课题的独立页面或分屏组，直接保留在 ungrouped，宁缺毋滥。",
                        `4. 聚焦粒度与克制的分支层次（${depthSpec}）：边界清晰的不同课题应拆分为各自独立的标签树，避免合并成宽泛大树。每个顶层分组（group）会自动生成顶层「虚拟分支」作为根标签，items 即为树内第 1 级节点：① 默认同级平铺：彼此并列、互不隶属的页面直接在 items 中同级平铺，切勿挑树内某个普通标签充当伪根节点去包裹同级页面；② 真实上下级挂载：仅当某真实网页确系另一批页面的目录总览、主帖或直接打开来源（from）时，才将下级页面挂入其 children；③ 克制使用「子虚拟分支」：绝大多数标签树无需子虚拟分支；仅当单棵树体量较大、内部确有边界清晰且成簇的子专题、不拆分便显杂乱时，才按需建立子虚拟分支（自动继承上级虚拟分支颜色，无需指定 color），且只需将成簇子专题收入子虚拟分支，其余同主题页面保持在上级虚拟分支内同级平铺，切勿为追求对称而强拆零散页面。`,
                        "5. 自然凝练命名：顶层虚拟分支与子虚拟分支名称须直指具体核心主题，不带括号备注或修饰前缀，篇幅控制在 15 个字以内（外文词汇按词自然计入）；以简体中文为基底，专有名词、技术标识、软硬件与品牌名称及通行术语自然保留原名与规范大小写，不作生硬音译或强行意译；为顶层虚拟分支分配易于区分的颜色。",
                        "6. 全局协同排序：完成分组后，以最新创建时间（openedAgo）与最多访问次数（recentClicks）为最优先排序依据，辅以近期活跃状态（lastActive / active）与课题内在逻辑顺序，统一排定：① 各棵标签树之间的先后顺序；② 每棵树内部各级分支与同级标签页的顺序；③ ungrouped 中独立标签页或分屏组的顺序。",
                    ].join("\n"),
                },
                "zh-TW": {
                    langDesc: "Traditional Chinese (繁體中文)",
                    depthBounded: "最多支援 {n} 級分支",
                    depthUnlimited: "支援多級分支（目前不限級數）",
                    build: (depthSpec) => [
                        "請代入這些分頁的有整理強迫症的使用者視角，按真實使用脈絡將目前網頁整理為主題聚焦、層次克制、順手好用的瀏覽器分頁樹：",
                        "1. 洞察真實意圖：綜合網頁標題、URL、站點與內文摘要（excerpt）、瀏覽脈絡（from / openedFrom / prevPage / split）、容器與書籤狀態（container / bookmarked）以及近期點擊與活躍訊號（recentClicks / lastActive / openedAgo / active / playingMedia），判斷每個分頁服務於哪項具體任務、研究課題或操作流程。",
                        "2. 未知必先查證：若僅憑現有元資料無法確認某頁面的具體主題、專有術語、專案用途，或未載入頁面（unloaded）語義不明，切勿按字面猜測；必須先呼叫調查指令抓取頁面詳情或連網檢索，待上下文明確後再歸類。",
                        "3. 實質主題優先，理性對待網域：按頁面探討或服務的實質課題歸類，絕不按內容體裁、媒介形式或空泛的兜底大類建樹；服務於同一具體課題的跨站點、跨體裁頁面應聚入同一棵樹。網域僅作輔助訊號：在優先完成具體課題聚類後，若剩餘頁面同屬某一垂直工具、工作台或產品後台且聚合後順手自然，可歸入同一棵樹；但通用內容社群、程式碼託管、資訊或搜尋平台上主題互不相關的頁面，絕不因同網域而強行合併。與其他頁面均無共同具體課題的獨立頁面或分屏組，直接保留在 ungrouped，寧缺毋濫。",
                        `4. 聚焦粒度與克制的分支層次（${depthSpec}）：邊界清晰的不同課題應拆分為各自獨立的分頁樹，避免合併成寬泛大樹。每個頂層群組（group）會自動產生頂層「虛擬分支」作為根分頁，items 即為樹內第 1 級節點：① 預設同級平鋪：彼此並列、互不隸屬的頁面直接在 items 中同級平鋪，切勿挑樹內某個普通分頁充當偽根節點去包裹同級頁面；② 真實上下級掛載：僅當某真實網頁確係另一批頁面的目錄總覽、主帖或直接開啟來源（from）時，才將下級頁面掛入其 children；③ 克制使用「子虛擬分支」：絕大多數分頁樹無需子虛擬分支；僅當單棵樹體量較大、內部確有邊界清晰且成簇的子專題、不拆分便顯雜亂時，才按需建立子虛擬分支（自動繼承上級虛擬分支顏色，無需指定 color），且只需將成簇子專題收入子虛擬分支，其餘同主題頁面保持在上級虛擬分支內同級平鋪，切勿為追求對稱而強拆零散頁面。`,
                        "5. 自然凝練命名：頂層虛擬分支與子虛擬分支名稱須直指具體核心主題，不帶括號備註或修飾前綴，篇幅控制在 15 個字以內（外文詞彙按詞自然計入）；以繁體中文為基底，專有名詞、技術標識、軟硬體與品牌名稱及通行術語自然保留原名與規範大小寫，不作生硬音譯或強行意譯；為頂層虛擬分支分配易於區分的顏色。",
                        "6. 全局協同排序：完成分組後，以最新建立時間（openedAgo）與最多造訪次數（recentClicks）為最優先排序依據，輔以近期活躍狀態（lastActive / active）與課題內在邏輯順序，統一排定：① 各棵分頁樹之間的先後順序；② 每棵樹內部各級分支與同級分頁的順序；③ ungrouped 中獨立分頁或分屏組的順序。",
                    ].join("\n"),
                },
                "en-US": {
                    langDesc: "English",
                    depthBounded: "supporting up to {n} branch levels",
                    depthUnlimited: "supporting multi-level branches (unlimited depth)",
                    build: (depthSpec) => [
                        "Adopt the mindset of a meticulous, organization-obsessed owner of these browser tabs, and structure them into focused, restrained, intuitive browser tab trees aligned with real workflows:",
                        "1. Infer Underlying Intent: Synthesize each tab's title, URL, `site`, `excerpt`, browsing lineage (`from`, `openedFrom`, `prevPage`, `split`), identity/persistence (`container`, `bookmarked`), and engagement signals (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) to identify the concrete task, research question, or workflow it serves.",
                        "2. Verify Before Classifying: Whenever a page's purpose, domain term, project identity, or `unloaded` state cannot be determined with confidence from existing metadata, never guess from surface tokens—invoke the investigation step first to inspect page content or search public knowledge before deciding.",
                        "3. Substantive Topic Over Format or Domain: Group by concrete subject matter or functional goal, never by content medium, document format, or vague catch-all umbrella categories; cross-site and cross-format tabs serving the same specific topic belong in one tree. Treat domain as a secondary cue: after topic-first clustering, tabs within a single-purpose tool, workspace, or product console may form a tree when cohesive, whereas unrelated tabs on multi-topic content, community, code-hosting, or search platforms must never be merged merely by shared domain. Leave standalone tabs or split-view groups that share no concrete topic with others cleanly in `ungrouped`.",
                        `4. Focused Granularity & Restrained Hierarchy (${depthSpec}): Keep distinct, clearly bounded topics as separate trees rather than merging them into broad super-trees. Each top-level \`group\` automatically creates a top-level Virtual Branch root tab whose \`items\` are level-1 nodes: (a) keep peer tabs flat by default—never wrap peers under an arbitrary regular tab acting as a fake root; (b) nest under a real webpage (\`children\`) only when it is genuinely the index, hub, thread root, or direct opener (\`from\`) of those sub-pages; (c) introduce nested Sub-Virtual Branches (which omit \`color\` and inherit their parent branch's color) only when a large tree contains a substantial, self-contained sub-cluster that would otherwise feel cluttered—most trees need none, and flat peer tabs should naturally coexist alongside any sub-virtual branch without forcing remaining tabs into artificial sub-branches.`,
                        "5. Natural, Concise Naming: Name the specific core topic directly without parenthetical notes or meta-prefixes, keeping titles concise (within ~15 CJK characters or 2–6 words, counting foreign terms as single lexical units); use the user's UI language as the base register while naturally preserving conventional original spellings and casing for proper nouns, technical identifiers, products, brands, and domain terminology without awkward transliteration or forced literal translation; assign visually distinct colors to top-level virtual branches.",
                        "6. Holistic Ordering: Once grouped, prioritize newest creation time (`openedAgo`) and highest visit count (`recentClicks`) as the primary sorting criteria—supplemented by `lastActive`, `active`, and logical workflow progression—to order (a) top-level tab trees, (b) sub-branches and sibling tabs within each tree, and (c) standalone items in `ungrouped`.",
                    ].join("\n"),
                },
                "en-GB": {
                    langDesc: "British English (English — UK)",
                    depthBounded: "supporting up to {n} branch levels",
                    depthUnlimited: "supporting multi-level branches (unlimited depth)",
                    build: (depthSpec) => [
                        "Adopt the mindset of a meticulous, organisation-focused owner of these browser tabs, and structure them into sharp, restrained, intuitive browser tab trees aligned with real workflows:",
                        "1. Infer Underlying Intent: Synthesise each tab's title, URL, `site`, `excerpt`, browsing lineage (`from`, `openedFrom`, `prevPage`, `split`), identity/persistence (`container`, `bookmarked`), and engagement signals (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) to establish the concrete task, research question, or workflow it serves.",
                        "2. Verify Before Classifying: Whenever a page's purpose, specialist term, project identity, or `unloaded` state cannot be determined with confidence from existing metadata, never guess from surface wording—invoke the investigation step first to inspect page details or search public sources before deciding.",
                        "3. Substantive Topic Over Format or Domain: Organise by concrete subject matter or practical objective, never by content medium, file format, or vague catch-all categories; cross-site and cross-format tabs serving the same specific topic belong in a single tree. Treat domain as a secondary cue: once specific topics are grouped, remaining tabs belonging to a dedicated single-purpose tool, workspace, or admin console may form a tree if genuinely cohesive, whereas unrelated tabs on general community, code-hosting, publishing, or search platforms must never be merged merely because they share a domain. Leave standalone tabs or split-view pairs with no shared concrete topic cleanly in `ungrouped`.",
                        `4. Focused Granularity & Restrained Hierarchy (${depthSpec}): Keep distinct, well-bounded topics in separate trees rather than rolling them into sprawling umbrella trees. Each top-level \`group\` automatically creates a top-level Virtual Branch root tab whose \`items\` are level-1 nodes: (a) keep peer tabs flat by default—never place peers beneath an arbitrary regular tab acting as a pseudo-root; (b) nest under a real webpage (\`children\`) only when it genuinely serves as the index, overview hub, thread root, or direct opener (\`from\`) of those sub-pages; (c) introduce nested Sub-Virtual Branches (omitting \`color\` so they inherit the parent branch's colour) only when a larger tree contains a substantial, self-contained sub-cluster that would otherwise feel cluttered—most trees need none, and remaining peer tabs should stay flat alongside any sub-virtual branch rather than being forced into artificial symmetry.`,
                        "5. Natural, Concise Naming: State the core subject directly in 2–6 words without parenthetical remarks or meta-prefixes; use British English spelling and phrasing as the base register whilst naturally retaining canonical original spellings and casing for proper nouns, technical identifiers, software, products, brands, and established domain terminology; assign visually distinct colours (`color`) to top-level virtual branches.",
                        "6. Holistic Ordering: Once grouped, prioritise newest creation time (`openedAgo`) and highest visit count (`recentClicks`) as the primary sorting criteria—supplemented by `lastActive`, `active`, and logical workflow progression—to order (a) top-level tab trees, (b) sub-branches and sibling tabs within each tree, and (c) standalone entries in `ungrouped`.",
                    ].join("\n"),
                },
                ja: {
                    langDesc: "Japanese (日本語)",
                    depthBounded: "最大 {n} 階層のブランチに対応",
                    depthUnlimited: "多階層ブランチ対応（階層数制限なし）",
                    build: (depthSpec) => [
                        "このブラウザタブ群を徹底的に整理したい几帳面な本人の視点に立ち、実際の作業文脈に沿って、テーマが明確で階層に無駄がなく直感的に扱えるタブツリーへと整理してください：",
                        "1. 本来の利用意図を見極める：タイトル、URL、`site`、本文抜粋（`excerpt`）、遷移・展開の文脈（`from` / `openedFrom` / `prevPage` / `split`）、コンテナやブックマーク状態（`container` / `bookmarked`）、直近の操作・アクティブ信号（`recentClicks` / `lastActive` / `openedAgo` / `active` / `playingMedia`）を総合し、各タブがどの具体的な作業・調査テーマ・業務フローに使われているかを特定します。",
                        "2. 不明な点は必ず先に裏を取る：手元のメタデータだけではページの主題、専門用語、プロジェクトの正体、あるいは未読み込みタブ（`unloaded`）の内容を確信できない場合、字面だけで推測してはいけません。必ず先に調査コマンドを実行してページ内容の取得や公開情報の検索を行い、文脈を確かめてから分類してください。",
                        "3. 形式やドメインより実質的な主題を優先：記事・動画・ドキュメントといった媒体形式や曖昧な寄せ集めカテゴリではなく、扱っている具体的な課題・トピック単位でまとめます。同じ具体的テーマに関わるページであれば、サイトや形式をまたいで同一ツリーに集約してください。ドメインはあくまで補助情報です。具体的な主題ごとの整理を終えた後、単一用途のツール・ワークスペース・管理画面に属する残りのタブがまとまって自然な場合に限り同一ツリーにできますが、総合コミュニティ、コードホスティング、ニュース、検索サイト上の無関係なページを同じドメインという理由だけで束ねてはいけません。他と具体的な主題を共有しない単独タブやスプリットビューは無理にまとめず `ungrouped` に残してください。",
                        `4. 絞られた粒度と抑制の効いた階層構造（${depthSpec}）：境界のはっきりした別テーマは大きなツリーに混ぜず、それぞれ独立したタブツリーに分けてください。各トップレベル \`group\` は自動的にルートの「仮想ブランチ」タブとなり、\`items\` が第 1 階層ノードになります：① 基本は同階層のフラット配置：対等なページ同士は \`items\` 直下に並列で並べ、通常のタブを擬似的な親に仕立てて同格ページをぶら下げないでください。② 実ページ配下へのネスト：ある実ページが他のページ群の目次・ハブ・スレッド元・直接の開き元（\`from\`）である場合に限り、その \`children\` に格納します。③ 「サブ仮想ブランチ」は最小限に：大半のツリーにサブ仮想ブランチは不要です。ツリーが大きく、内部に明確なまとまりを持つサブテーマがあり分けないと煩雑になる場合のみサブ仮想ブランチ（親の色を継承するため \`color\` は省略）を作り、該当サブテーマだけを収めて残りのページは親ブランチ直下にフラットに共存させてください。対称性のために端数のタブまで無理に小分けしてはいけません。`,
                        "5. 自然で簡潔な命名：仮想ブランチおよびサブ仮想ブランチの名前は、括弧付きの補足やメタな接頭辞を省き、核心のテーマを端的に表してください（目安として15文字以内、欧文単語は1語単位で自然にカウント）。日本語を基調としつつ、固有名詞、技術識別子、ソフトウェア・ハードウェア・ブランド名、定着した専門用語は不自然なカタカナ音訳や無理な直訳をせず原語綴りと正式な大文字・小文字をそのまま活かし、トップレベル仮想ブランチには見分けやすい異なる色を割り当ててください。",
                        "6. 全体を見渡した並び順：グループ化完了後の並び替えでは、作成日時が新しいこと（`openedAgo`）と訪問回数が多いこと（`recentClicks`）を最優先の基準とし、`lastActive`・`active` や作業の論理的な順序を補助基準として、① タブツリー同士の並び順、② 各ツリー内のブランチおよび同階層タブの並び順、③ `ungrouped` 内の単独タブ・スプリットビューの並び順を一貫して整えてください。",
                    ].join("\n"),
                },
                ko: {
                    langDesc: "Korean (한국어)",
                    depthBounded: "최대 {n}단계 분기 지원",
                    depthUnlimited: "다단계 분기 지원(단계 제한 없음)",
                    build: (depthSpec) => [
                        "탭 정리에 철저한 실제 사용자의 시선에서, 현재 열려 있는 탭들을 실제 작업 흐름에 맞춰 주제가 또렷하고 계층이 절제되어 있으며 손쉽게 다룰 수 있는 브라우저 탭 트리로 정리하세요:",
                        "1. 실제 사용 의도 파악: 제목, URL, `site`, 본문 발췌(`excerpt`), 탐색 맥락(`from` / `openedFrom` / `prevPage` / `split`), 컨테이너·북마크 상태(`container` / `bookmarked`), 최근 클릭 및 활성 신호(`recentClicks` / `lastActive` / `openedAgo` / `active` / `playingMedia`)를 종합해 각 탭이 어떤 구체적인 작업, 조사 주제, 또는 업무 흐름에 쓰이고 있는지 판단합니다.",
                        "2. 불확실할 때는 먼저 검증: 주어진 메타데이터만으로 페이지의 핵심 주제, 전문 용어, 프로젝트 성격이나 미로딩 탭(`unloaded`)의 맥락을 확신할 수 없다면 표면적인 단어만 보고 추측하지 마세요. 반드시 먼저 조사 명령을 호출해 페이지 세부 정보를 가져오거나 공개 정보를 검색한 뒤 정확히 분류하세요.",
                        "3. 형식·도메인보다 실질적 주제 우선: 문서 형식, 미디어 유형이나 모호한 기타 범주가 아니라 페이지가 다루는 구체적인 주제와 목적을 기준으로 묶으세요. 같은 구체적 주제를 위한 탭이라면 사이트나 형식이 달라도 하나의 트리로 모아야 합니다. 도메인은 보조 신호로만 활용하세요. 구체적 주제별 묶기를 마친 뒤 단일 목적의 도구, 워크스페이스, 제품 콘솔에 속한 탭들이 자연스럽게 한 흐름을 이룰 때만 묶을 수 있으며, 종합 커뮤니티·코드 호스팅·포털·검색 플랫폼의 서로 무관한 탭을 도메인이 같다는 이유만으로 합치지 마세요. 다른 탭과 구체적인 주제를 공유하지 않는 단독 탭이나 분할 화면 그룹은 억지로 묶지 말고 `ungrouped`에 그대로 두세요.",
                        `4. 선명한 단위와 절제된 분기 계층(${depthSpec}): 경계가 분명한 서로 다른 주제는 포괄적인 대형 트리로 합치지 말고 각각 독립된 탭 트리로 나누세요. 최상위 \`group\`마다 루트 역할을 하는 최상위 ‘가상 분기’ 탭이 자동 생성되며 \`items\`가 1단계 노드가 됩니다: ① 기본은 동급 평면 배치: 서로 대등한 탭들은 \`items\`에 나란히 배치하고, 일반 탭 하나를 임의로 가짜 상위 노드 삼아 동급 탭을 하위에 넣지 마세요. ② 실제 웹페이지 하위 중첩: 특정 페이지가 실제로 다른 탭들의 목차·허브·원글이거나 직접 열어 준 출처(\`from\`)일 때만 \`children\` 아래에 배치하세요. ③ ‘하위 가상 분기’의 절제된 사용: 대부분의 트리에는 하위 가상 분기가 필요하지 않습니다. 트리 규모가 크고 내부에 경계가 뚜렷한 하위 주제가 군집을 이루어 분리하지 않으면 산만할 때만 하위 가상 분기(상위 색상을 상속하므로 \`color\` 생략)를 만들고, 나머지 탭은 상위 가상 분기 안에서 자연스럽게 평면으로 공존시키세요. 모양을 맞추려고 낱개 탭까지 억지로 쪼개지 마세요.`,
                        "5. 자연스럽고 간결한 이름 짓기: 가상 분기와 하위 가상 분기 이름은 괄호 설명이나 불필요한 접두어 없이 핵심 주제를 곧바로 드러내도록 간결하게(15자 안팎 이내, 외국어 단어는 단어 단위로 자연스럽게 계산) 작성하세요. 한국어를 기본으로 하되 고유명사, 기술 식별자, 소프트웨어·하드웨어·브랜드명 및 통용 전문 용어는 어색한 음차나 억지 직역 없이 원래 철자와 표준 대소문자를 그대로 살리고, 최상위 가상 분기마다 구분하기 쉬운 색상을 배정하세요.",
                        "6. 전체 맥락을 아우르는 정렬: 그룹화를 마친 뒤의 정렬에서는 가장 최근의 생성 시각(`openedAgo`)과 가장 많은 방문 횟수(`recentClicks`)를 최우선 기준으로 삼고 `lastActive`, `active` 및 작업의 논리적 흐름을 보조 기준으로 반영해 ① 최상위 탭 트리 간의 순서, ② 각 트리 내부의 분기 및 동급 탭 순서, ③ `ungrouped` 내 단독 탭·분할 화면 그룹의 순서를 일관되게 정돈하세요.",
                    ].join("\n"),
                },
                vi: {
                    langDesc: "Vietnamese (Tiếng Việt)",
                    depthBounded: "hỗ trợ tối đa {n} cấp nhánh",
                    depthUnlimited: "hỗ trợ nhánh đa cấp (không giới hạn số cấp)",
                    build: (depthSpec) => [
                        "Hãy đặt mình vào góc nhìn của chính người dùng kỹ tính, cầu toàn trong việc sắp xếp thẻ trình duyệt để tổ chức các trang đang mở theo đúng mạch làm việc thực tế thành những cây thẻ có chủ đề sắc nét, phân cấp tiết chế và thuận tay khi sử dụng:",
                        "1. Nắm bắt đúng mục đích thực sự: Kết hợp tiêu đề, URL, `site`, đoạn trích nội dung (`excerpt`), mạch duyệt web (`from`, `openedFrom`, `prevPage`, `split`), trạng thái ngăn chứa và dấu trang (`container`, `bookmarked`) cùng các tín hiệu tương tác gần đây (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) để xác định mỗi thẻ đang phục vụ tác vụ, chủ đề nghiên cứu hay quy trình cụ thể nào.",
                        "2. Chưa rõ phải xác minh trước: Khi dữ liệu hiện có chưa đủ để khẳng định chắc chắn chủ đề của trang, thuật ngữ chuyên ngành, mục đích dự án hoặc ngữ cảnh của thẻ chưa tải (`unloaded`), tuyệt đối không đoán mò theo mặt chữ; hãy gọi bước điều tra trước để đọc chi tiết trang hoặc tra cứu thông tin công khai rồi mới phân loại.",
                        "3. Ưu tiên chủ đề thực chất hơn định dạng hay tên miền: Gom nhóm theo đề tài hoặc mục tiêu công việc cụ thể, không bao giờ gom theo định dạng nội dung, loại phương tiện hay các nhóm chung chung kiểu “khác/tổng hợp”; các thẻ khác trang web hoặc khác định dạng nhưng cùng phục vụ một đề tài cụ thể phải nằm chung một cây thẻ. Tên miền chỉ là tín hiệu phụ: sau khi đã gom theo đề tài cụ thể, những thẻ còn lại cùng thuộc một công cụ chuyên biệt, không gian làm việc hoặc bảng điều khiển sản phẩm có thể gom thành một cây nếu thực sự liền mạch; ngược lại, tuyệt đối không gộp các trang không liên quan trên mạng xã hội, diễn đàn, nền tảng lưu trữ mã nguồn, trang tin hay công cụ tìm kiếm chỉ vì trùng tên miền. Các thẻ lẻ hoặc nhóm chia đôi màn hình không có chung đề tài cụ thể với thẻ nào khác thì giữ nguyên trong `ungrouped`.",
                        `4. Độ mịn tập trung và phân cấp tiết chế (${depthSpec}): Tách các đề tài có ranh giới rõ ràng thành từng cây thẻ riêng thay vì gộp chung thành một cây quá rộng. Mỗi \`group\` cấp cao nhất sẽ tự động tạo một thẻ gốc “Nhánh ảo”, trong đó \`items\` là các nút cấp 1: (a) mặc định xếp ngang hàng trong \`items\` đối với các thẻ đồng cấp — không chọn bừa một thẻ thường làm nút gốc giả để bọc các thẻ ngang hàng; (b) chỉ lồng vào \`children\` của một trang web thật khi trang đó thực sự là mục lục tổng quan, bài gốc hoặc nguồn mở trực tiếp (\`from\`) của các trang con; (c) dùng “Nhánh ảo con” thật tiết chế (bỏ qua \`color\` để tự kế thừa màu của nhánh cha): đa số cây thẻ không cần nhánh ảo con; chỉ tạo khi một cây lớn có cụm chủ đề con rõ nét, đủ dày mà để phẳng sẽ rối, đồng thời chỉ đưa cụm con đó vào nhánh ảo con và giữ các thẻ cùng chủ đề còn lại nằm phẳng ngay dưới nhánh cha, không chia nhỏ gượng ép cho cân đối hình thức.`,
                        "5. Đặt tên tự nhiên, cô đọng: Tên nhánh ảo và nhánh ảo con phải chỉ thẳng vào chủ đề cốt lõi trong khoảng 2–6 từ (hoặc gọn tương đương), không thêm ghi chú trong ngoặc hay tiền tố mô tả; lấy tiếng Việt làm ngôn ngữ nền nhưng giữ nguyên cách viết gốc và chữ hoa/thường chuẩn xác của danh từ riêng, định danh kỹ thuật, tên phần mềm, sản phẩm, thương hiệu và thuật ngữ chuyên môn quen thuộc, tránh phiên âm hay dịch nghĩa máy móc; gán màu dễ phân biệt cho các nhánh ảo cấp cao nhất.",
                        "6. Sắp xếp tổng thể hài hòa: Sau khi gom nhóm, lấy thời gian tạo mới nhất (`openedAgo`) và số lượt truy cập nhiều nhất (`recentClicks`) làm tiêu chí ưu tiên hàng đầu — kết hợp thêm `lastActive`, `active` cùng trình tự logic của công việc — để sắp xếp nhất quán: (a) thứ tự giữa các cây thẻ, (b) thứ tự nhánh con và thẻ đồng cấp trong từng cây, và (c) thứ tự các mục độc lập trong `ungrouped`.",
                    ].join("\n"),
                },
                id: {
                    langDesc: "Indonesian (Bahasa Indonesia)",
                    depthBounded: "mendukung hingga {n} tingkat cabang",
                    depthUnlimited: "mendukung cabang bertingkat (tanpa batas kedalaman)",
                    build: (depthSpec) => [
                        "Tempatkan diri Anda sebagai pemilik tab yang sangat rapi dan teliti terhadap keteraturan ruang kerja, lalu susun tab-tab browser ini mengikuti alur kerja nyata menjadi pohon tab yang fokus, hemat hierarki, dan intuitif digunakan:",
                        "1. Pahami Tujuan Sebenarnya: Padukan judul halaman, URL, `site`, cuplikan isi (`excerpt`), jejak penelusuran (`from`, `openedFrom`, `prevPage`, `split`), status kontainer serta markah (`container`, `bookmarked`), dan sinyal keaktifan (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) untuk mengenali tugas konkret, topik riset, atau alur kerja yang dilayani setiap tab.",
                        "2. Verifikasi Sebelum Mengelompokkan: Bila tujuan halaman, istilah teknis, identitas proyek, atau konteks tab yang belum dimuat (`unloaded`) belum dapat dipastikan dari metadata yang ada, jangan pernah menebak dari potongan kata di permukaan—jalankan langkah investigasi terlebih dahulu untuk memeriksa isi halaman atau menelusuri referensi publik sebelum memutuskan.",
                        "3. Utamakan Topik Substantif di Atas Format atau Domain: Kelompokkan berdasarkan pokok bahasan atau sasaran kerja yang spesifik, jangan pernah berdasarkan format dokumen, jenis media, atau kategori sapu jagat yang kabur; tab lintas situs dan lintas format yang melayani satu topik konkret yang sama harus berada dalam satu pohon tab. Jadikan domain sekadar sinyal pendukung: setelah pengelompokan berbasis topik selesai, sisa tab pada satu alat khusus, ruang kerja, atau konsol produk tunggal boleh disatukan bila memang menyatu secara alami, tetapi tab-tab yang tidak berkaitan di platform komunitas umum, repositori kode, portal berita, atau mesin pencari tidak boleh digabung hanya karena berbagi domain. Biarkan tab mandiri atau grup tampilan terpisah yang tidak memiliki kesamaan topik konkret tetap bersih di `ungrouped`.",
                        `4. Granularitas Terfokus & Hierarki Terkendali (${depthSpec}): Pisahkan topik-topik yang batasnya jelas menjadi pohon tab tersendiri daripada meleburnya ke dalam satu pohon raksasa yang terlalu umum. Setiap \`group\` tingkat atas otomatis membentuk tab induk Cabang Virtual dengan \`items\` sebagai simpul tingkat 1: (a) secara bawaan susun tab-tab setara secara datar di dalam \`items\`—jangan menjadikan tab biasa secara sembarang sebagai induk semu bagi tab setara lainnya; (b) sarangkan ke dalam \`children\` milik halaman web nyata hanya jika halaman tersebut benar-benar menjadi daftar isi, halaman induk/ringkasan, utas utama, atau pembuka langsung (\`from\`) dari subhalaman terkait; (c) gunakan Subcabang Virtual secara hemat (tanpa \`color\` agar mewarisi warna cabang induknya) hanya ketika sebuah pohon besar memiliki subklaster yang padat dan jelas sehingga akan tampak berantakan bila dibiarkan datar—sebagian besar pohon tidak memerlukannya, dan tab setara lainnya harus tetap berdampingan secara datar tanpa dipaksa masuk ke subcabang buatan.`,
                        "5. Penamaan Alami & Ringkas: Sebutkan inti topik secara langsung dalam 2–6 kata tanpa catatan dalam tanda kurung atau awalan meta; gunakan bahasa Indonesia sebagai bahasa dasar sambil tetap mempertahankan ejaan asli serta kapitalisasi baku untuk nama diri, pengenal teknis, perangkat lunak, produk, merek, dan istilah bidang yang sudah lazim tanpa transliterasi kaku atau terjemahan harfiah yang dipaksakan; berikan warna yang mudah dibedakan pada setiap cabang virtual tingkat atas.",
                        "6. Pengurutan Menyeluruh: Setelah pengelompokan selesai, utamakan waktu pembuatan terbaru (`openedAgo`) dan jumlah kunjungan terbanyak (`recentClicks`) sebagai dasar pengurutan paling utama—didukung oleh `lastActive`, `active`, serta urutan logis alur kerja—untuk menata (a) urutan antarpohon tab tingkat atas, (b) urutan subcabang dan tab sejajar di dalam tiap pohon, serta (c) urutan tab mandiri di `ungrouped`.",
                    ].join("\n"),
                },
                th: {
                    langDesc: "Thai (ไทย)",
                    depthBounded: "รองรับความลึกสูงสุด {n} ระดับกิ่ง",
                    depthUnlimited: "รองรับกิ่งหลายระดับ (ไม่จำกัดความลึก)",
                    build: (depthSpec) => [
                        "สวมบทบาทเป็นเจ้าของแท็บที่พิถีพิถันและรักความเป็นระเบียบอย่างยิ่ง แล้วจัดระเบียบแท็บเบราว์เซอร์เหล่านี้ตามบริบทการทำงานจริงให้เป็นโครงสร้างแท็บที่ชัดเจนตามหัวข้อ ลำดับชั้นกระชับไม่ซับซ้อน และหยิบใช้งานได้คล่องมือ:",
                        "1. อ่านเจตนาการใช้งานจริงให้ออก: ประมวลผลร่วมกันทั้งชื่อหน้าเว็บ, URL, `site`, เนื้อหาสังเขป (`excerpt`), เส้นทางการเปิดหน้า (`from`, `openedFrom`, `prevPage`, `split`), สถานะคอนเทนเนอร์และบุ๊กมาร์ก (`container`, `bookmarked`) ตลอดจนสัญญาณการใช้งานล่าสุด (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) เพื่อระบุให้ได้ว่าแต่ละแท็บกำลังรับใช้ภารกิจ หัวข้อค้นคว้า หรือขั้นตอนการทำงานใดอย่างแท้จริง",
                        "2. ไม่แน่ใจต้องตรวจสอบก่อนเสมอ: หากข้อมูลเมตาที่มีอยู่ยังไม่เพียงพอจะระบุหัวข้อของหน้าเว็บ ศัพท์เฉพาะทาง ตัวตนของโปรเจกต์ หรือความหมายของแท็บที่ยังไม่ได้โหลด (`unloaded`) ได้อย่างมั่นใจ ห้ามเดาจากคำผิวเผินเด็ดขาด ต้องเรียกขั้นตอนสืบค้นข้อมูลเพื่อดึงรายละเอียดของหน้าเว็บหรือค้นหาข้อมูลสาธารณะให้ชัดเจนก่อนจัดกลุ่ม",
                        "3. ยึดเนื้อหาสาระสำคัญเหนือรูปแบบไฟล์หรือโดเมน: จัดกลุ่มตามประเด็นหรือเป้าหมายงานที่เป็นรูปธรรม ห้ามจัดกลุ่มตามประเภทสื่อ รูปแบบเอกสาร หรือหมวดหมู่กว้างๆ แบบเหมารวม แท็บที่อยู่คนละเว็บไซต์หรือคนละรูปแบบแต่ทำหน้าที่เพื่อหัวข้อเฉพาะเรื่องเดียวกันควรรวมอยู่ในต้นไม้เดียวกัน ใช้โดเมนเป็นเพียงสัญญาณเสริมเท่านั้น กล่าวคือหลังจากจัดกลุ่มตามหัวข้อเฉพาะเสร็จแล้ว หากแท็บที่เหลืออยู่ในเครื่องมือเฉพาะทาง เวิร์กสเปซ หรือคอนโซลของระบบเดียวกันและรวมกันแล้วใช้งานต่อเนื่องเป็นธรรมชาติ จึงค่อยรวมเป็นต้นไม้เดียวกันได้ แต่ห้ามนำหน้าเว็บที่ไม่เกี่ยวข้องกันบนแพลตฟอร์มชุมชนทั่วไป แหล่งเก็บโค้ด เว็บข่าว หรือเว็บค้นหามารวมกันเพียงเพราะโดเมนเดียวกัน ส่วนแท็บเดี่ยวหรือกลุ่มมุมมองแบ่งหน้าจอที่ไม่มีหัวข้อร่วมกับแท็บอื่น ให้คงไว้ใน `ungrouped` อย่างตรงไปตรงมา",
                        `4. ขอบเขตคมชัดและลำดับชั้นที่พอดี (${depthSpec}): แยกหัวข้อที่มีขอบเขตต่างกันชัดเจนออกเป็นโครงสร้างแท็บคนละต้น ไม่ยุบรวมเป็นต้นไม้ใหญ่ที่กว้างเกินไป แต่ละ \`group\` ระดับบนสุดจะสร้างแท็บราก “กิ่งเสมือน” โดยอัตโนมัติซึ่งมี \`items\` เป็นโหนดระดับที่ 1: (ก) ค่าเริ่มต้นคือวางแท็บระดับเดียวกันแบบแบนราบใน \`items\` ห้ามหยิบแท็บปกติแท็บใดแท็บหนึ่งมาเป็นรากเทียมเพื่อครอบแท็บระดับเดียวกัน (ข) ซ้อนไว้ใต้ \`children\` ของหน้าเว็บจริงเฉพาะเมื่อหน้านั้นเป็นหน้าสารบัญ หน้าภาพรวม กระทู้ต้นทาง หรือหน้าต้นทางที่เปิดแท็บลูกโดยตรง (\`from\`) เท่านั้น (ค) ใช้ “กิ่งเสมือนย่อย” อย่างประหยัด (ไม่ต้องระบุ \`color\` เพื่อสืบทอดสีจากกิ่งแม่โดยอัตโนมัติ) เฉพาะเมื่อต้นไม้ขนาดใหญ่มีกลุ่มหัวข้อย่อยที่ชัดเจนและมีจำนวนมากจนหากวางเรียงชั้นเดียวแล้วจะดูรก โดยต้นไม้ส่วนใหญ่ไม่จำเป็นต้องมีกิ่งเสมือนย่อย และแท็บอื่นในหัวข้อหลักเดียวกันให้วางแบนราบอยู่ร่วมกับกิ่งเสมือนย่อยได้ตามธรรมชาติโดยไม่ต้องฝืนแยกทุกแท็บให้สมมาตรกัน`,
                        "5. ตั้งชื่ออย่างเป็นธรรมชาติและกระชับ: ชื่อกิ่งเสมือนและกิ่งเสมือนย่อยต้องระบุแก่นของหัวข้อโดยตรง ไม่ใส่วงเล็บหมายเหตุหรือคำนำหน้าฟุ่มเฟือย ความยาวกระชับไม่เกินราว 15–20 ตัวอักษร (คำภาษาต่างประเทศนับตามหน่วยคำตามธรรมชาติ) ใช้ภาษาไทยเป็นภาษาหลักควบคู่กับการคงรูปสะกดเดิมและตัวพิมพ์ใหญ่-เล็กตามมาตรฐานสำหรับชื่อเฉพาะ ตัวระบุทางเทคนิค ชื่อซอฟต์แวร์ ฮาร์ดแวร์ แบรนด์ และศัพท์เทคนิคที่นิยมใช้ทับศัพท์ โดยไม่ถอดเสียงแปลกหูหรือแปลตรงตัวแบบฝืนธรรมชาติ พร้อมกำหนดสีที่แยกแยะง่ายให้กิ่งเสมือนระดับบนสุดแต่ละกิ่ง",
                        "6. จัดลำดับภาพรวมอย่างสอดคล้องกัน: หลังจัดกลุ่มเสร็จแล้ว ให้ยึดเวลาสร้างล่าสุด (`openedAgo`) และจำนวนครั้งที่เข้าชมสูงสุด (`recentClicks`) เป็นเกณฑ์สำคัญอันดับแรก โดยเสริมด้วย `lastActive`, `active` และลำดับขั้นตอนตามตรรกะของงาน เพื่อจัดเรียง (ก) ลำดับระหว่างโครงสร้างแท็บระดับบนสุดแต่ละต้น (ข) ลำดับกิ่งย่อยและแท็บระดับเดียวกันภายในแต่ละต้น และ (ค) ลำดับแท็บเดี่ยวหรือกลุ่มแบ่งหน้าจอใน `ungrouped`",
                    ].join("\n"),
                },
                de: {
                    langDesc: "German (Deutsch)",
                    depthBounded: "maximal {n} Zweigebenen",
                    depthUnlimited: "mehrstufige Zweige (ohne Tiefenbegrenzung)",
                    build: (depthSpec) => [
                        "Versetze dich in die Perspektive eines akribischen, ordnungsliebenden Besitzers dieser Browser-Tabs und strukturiere sie entlang realer Arbeitsabläufe in thematisch fokussierte, schlank gegliederte und intuitiv bedienbare Tab-Bäume:",
                        "1. Wahre Nutzungsabsicht erkennen: Führe Seitentitel, URL, `site`, Textauszug (`excerpt`), Navigationskontext (`from`, `openedFrom`, `prevPage`, `split`), Container- und Lesezeichenstatus (`container`, `bookmarked`) sowie Aktivitätssignale (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) zusammen, um präzise zu bestimmen, welcher konkreten Aufgabe, Fragestellung oder welchem Arbeitsablauf jeder Tab dient.",
                        "2. Unbekanntes vorab klären: Lässt sich das konkrete Thema einer Seite, ein Fachbegriff, der Zweck eines Projekts oder die Bedeutung eines nicht geladenen Tabs (`unloaded`) anhand der vorhandenen Metadaten nicht sicher einordnen, rate niemals anhand oberflächlicher Wortbestandteile – rufe zuerst den Rechercheschritt auf, um Seiteninhalte abzurufen oder öffentlich nachzuschlagen, bevor du entscheidest.",
                        "3. Inhaltliches Thema vor Format oder Domain: Gruppiere nach dem konkreten Sachgebiet oder Arbeitsziel, niemals nach Medienart, Dateiformat oder schwammigen Sammelkategorien; seiten- und formatübergreifende Tabs zum selben konkreten Thema gehören in denselben Tab-Baum. Behandle die Domain nur als nachrangiges Indiz: Erst wenn konkrete Sachthemen gebündelt sind, dürfen verbleibende Tabs eines dedizierten Einzelwerkzeugs, Arbeitsbereichs oder Produkt-Dashboards einen gemeinsamen Baum bilden, sofern das im Alltag stimmig ist; thematisch unabhängige Seiten auf allgemeinen Community-, Code-Hosting-, Nachrichten- oder Suchplattformen dürfen hingegen niemals bloß wegen identischer Domain zusammengelegt werden. Einzelne Tabs oder Gruppen in geteilter Ansicht ohne gemeinsames konkretes Thema bleiben sauber in `ungrouped`.",
                        `4. Präzise Granularität & zurückhaltende Hierarchie (${depthSpec}): Halte klar abgegrenzte Themen als eigenständige Tab-Bäume getrennt, statt sie zu ausufernden Oberbäumen zu verschmelzen. Jede oberste \`group\` erzeugt automatisch einen virtuellen Wurzelzweig, dessen \`items\` die Knoten der Ebene 1 bilden: (a) gleichrangige Tabs standardmäßig flach nebeneinander in \`items\` belassen – niemals einen beliebigen normalen Tab als künstliche Wurzel missbrauchen; (b) echte Webseiten nur dann über \`children\` verschachteln, wenn die übergeordnete Seite tatsächlich Inhaltsverzeichnis, Übersichtsseite, Thread-Ursprung oder direkter Öffner (\`from\`) dieser Unterseiten ist; (c) verschachtelte virtuelle Unterzweige (ohne \`color\`, da sie die Farbe des Elternzweigs erben) äußerst sparsam einsetzen: die meisten Bäume brauchen keinen; lege ihn nur an, wenn ein umfangreicher Baum einen klar umrissenen, substanziellen Teilkomplex enthält, der flach unübersichtlich wäre, und belasse die übrigen Tabs flach auf der übergeordneten Ebene, ohne Einzel-Tabs künstlich aufzuspalten.`,
                        "5. Natürliche, prägnante Benennung: Benenne das konkrete Kernthema direkt in 2–6 Wörtern ohne Klammerzusätze oder Meta-Präfixe; nutze Deutsch als sprachliche Basis und bewahre dabei selbstverständlich die Originalschreibweise sowie korrekte Groß-/Kleinschreibung von Eigennamen, technischen Bezeichnern, Software-, Produkt- und Markennamen sowie etablierten Fachbegriffen ohne gestelzte Eindeutschungen oder erzwungene Wort-für-Wort-Übersetzungen; weise den obersten virtuellen Zweigen klar unterscheidbare Farben zu.",
                        "6. Ganzheitliche Sortierung: Setze nach der Gruppierung die neueste Erstellungszeit (`openedAgo`) und die höchste Aufrufzahl (`recentClicks`) als wichtigste Sortierkriterien an erste Stelle – ergänzt durch `lastActive`, `active` und den logischen Arbeitsablauf –, um (a) die Tab-Bäume untereinander, (b) Unterzweige und Geschwister-Tabs innerhalb jedes Baums sowie (c) alleinstehende Einträge in `ungrouped` stimmig zu ordnen.",
                    ].join("\n"),
                },
                fr: {
                    langDesc: "French (Français)",
                    depthBounded: "jusqu’à {n} niveaux de branches",
                    depthUnlimited: "branches multiniveaux (sans limite de profondeur)",
                    build: (depthSpec) => [
                        "Adoptez le point de vue d’un utilisateur méticuleux, attaché à une organisation irréprochable de ses onglets, et structurez-les selon ses usages réels en arborescences d’onglets ciblées, sobres et intuitives :",
                        "1. Saisir l’intention réelle : Croisez le titre, l’URL, `site`, l’extrait de contenu (`excerpt`), le fil de navigation (`from`, `openedFrom`, `prevPage`, `split`), l’état de conteneur ou de marque-page (`container`, `bookmarked`) ainsi que les signaux d’activité (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) afin d’identifier la tâche précise, le sujet de recherche ou le flux de travail auquel répond chaque onglet.",
                        "2. Vérifier avant de classer : Lorsqu’il est impossible d’établir avec certitude l’objet d’une page, un terme spécialisé, la finalité d’un projet ou le sens d’un onglet non chargé (`unloaded`) à partir des seules métadonnées disponibles, ne devinez jamais au hasard des mots — lancez d’abord l’étape d’investigation pour inspecter la page ou effectuer une recherche publique avant de trancher.",
                        "3. Le sujet de fond avant le format ou le domaine : Regroupez selon la thématique concrète ou l’objectif fonctionnel, jamais selon le type de média, le format de document ou des catégories fourre-tout ; des onglets issus de sites ou de formats différents mais dédiés au même sujet précis vont dans le même arbre. Ne traitez le domaine que comme un indice secondaire : une fois les sujets concrets regroupés, des onglets restants relevant d’un même outil spécialisé, espace de travail ou console produit peuvent former un arbre s’ils constituent un ensemble cohérent, mais ne fusionnez jamais des pages sans lien thématique sur des plateformes généralistes (communautés, hébergement de code, presse, moteurs de recherche) au seul motif qu’elles partagent un domaine. Laissez dans `ungrouped` les onglets isolés ou vues fractionnées qui ne partagent aucun sujet précis avec d’autres.",
                        `4. Granularité ciblée et hiérarchie mesurée (${depthSpec}) : Séparez les sujets clairement distincts en arbres indépendants plutôt que de les fondre dans un arbre fourre-tout. Chaque \`group\` de premier niveau crée automatiquement une « branche virtuelle » racine dont \`items\` contient les nœuds de niveau 1 : (a) gardez par défaut les onglets pairs à plat dans \`items\` — n’utilisez jamais arbitrairement un onglet ordinaire comme fausse racine ; (b) n’imbriquez sous une vraie page web (\`children\`) que lorsqu’elle constitue réellement le sommaire, la page d’ensemble, le fil principal ou la source d’ouverture directe (\`from\`) de ces sous-pages ; (c) recourez aux « sous-branches virtuelles » avec retenue (sans champ \`color\`, afin d’hériter de la couleur parente) uniquement lorsqu’un grand arbre comporte un sous-ensemble dense et autonome qui paraîtrait confus à plat — la plupart des arbres n’en ont pas besoin, et les autres onglets pairs doivent rester à plat à côté de la sous-branche sans découpage artificiel.`,
                        "5. Nommage naturel et concis : Désignez directement le cœur du sujet en 2 à 6 mots, sans parenthèses explicatives ni préfixes méta ; utilisez le français comme langue de base tout en préservant naturellement la graphie d’origine et la casse canonique des noms propres, identifiants techniques, logiciels, produits, marques et termes métiers établis, sans translittération forcée ni traduction littérale maladroite ; attribuez des couleurs bien distinctes aux branches virtuelles de premier niveau.",
                        "6. Ordonnancement global cohérent : Une fois le regroupement effectué, faites de la date de création la plus récente (`openedAgo`) et du nombre de visites le plus élevé (`recentClicks`) les critères prioritaires de tri — complétés par `lastActive`, `active` et la progression logique du travail — pour ordonner (a) les arbres d’onglets entre eux, (b) les sous-branches et onglets de même niveau au sein de chaque arbre, et (c) les éléments indépendants dans `ungrouped`.",
                    ].join("\n"),
                },
                "es-ES": {
                    langDesc: "Spanish (Español)",
                    depthBounded: "admite hasta {n} niveles de ramas",
                    depthUnlimited: "admite ramas multinivel (sin límite de profundidad)",
                    build: (depthSpec) => [
                        "Adopta la mirada del propio dueño de estas pestañas —alguien meticuloso y exigente con el orden— y organízalas según su contexto real de trabajo en árboles de pestañas enfocados, sobrios en jerarquía y cómodos de usar:",
                        "1. Deducir el propósito real: Integra título, URL, `site`, extracto (`excerpt`), trazabilidad de navegación (`from`, `openedFrom`, `prevPage`, `split`), contenedor y marcador (`container`, `bookmarked`), junto con las señales de actividad reciente (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), para determinar a qué tarea concreta, investigación o flujo de trabajo responde cada pestaña.",
                        "2. Verificar antes de clasificar: Si los metadatos actuales no bastan para identificar con seguridad el tema de una página, un término técnico, la función de un proyecto o el contexto de una pestaña sin cargar (`unloaded`), nunca adivines por apariencia superficial: ejecuta primero el paso de investigación para consultar el contenido de la página o buscar referencias públicas antes de clasificar.",
                        "3. Tema sustantivo por encima de formato o dominio: Agrupa por asunto concreto u objetivo práctico, jamás por formato de archivo, medio de contenido ni categorías cajón de sastre; las pestañas de distintos sitios o formatos que sirven al mismo tema específico deben ir en el mismo árbol. Usa el dominio solo como señal secundaria: tras agrupar por temas concretos, las pestañas restantes de una misma herramienta especializada, espacio de trabajo o consola de producto pueden formar un árbol si resulta natural, pero nunca mezcles páginas sin relación temática en comunidades generales, plataformas de código, medios o buscadores solo por compartir dominio. Deja limpiamente en `ungrouped` las pestañas sueltas o vistas divididas que no compartan ningún tema concreto con otras.",
                        `4. Granularidad precisa y jerarquía contenida (${depthSpec}): Mantén los temas con límites claros en árboles independientes en vez de unirlos en macroárboles difusos. Cada \`group\` superior genera automáticamente una «rama virtual» raíz cuyos \`items\` son nodos de nivel 1: (a) mantén por defecto las pestañas equivalentes en plano dentro de \`items\`, sin tomar jamás una pestaña normal al azar como falsa raíz de sus pares; (b) anida bajo una página real (\`children\`) únicamente cuando sea de verdad el índice, página resumen, hilo principal u origen directo de apertura (\`from\`) de esas subpáginas; (c) emplea «subramas virtuales» con suma moderación (omitiendo \`color\` para heredar el color de su rama superior) solo cuando un árbol extenso contenga un subbloque amplio y bien delimitado que en plano resultaría confuso; la mayoría de los árboles no las necesitan, y el resto de pestañas del árbol debe convivir en plano sin forzar subramas artificiales por simetría.`,
                        "5. Nombres naturales y concisos: Nombra el tema central de forma directa en 2–6 palabras, sin aclaraciones entre paréntesis ni prefijos meta; usa el español como idioma base conservando con total naturalidad la grafía original y las mayúsculas canónicas de nombres propios, identificadores técnicos, software, productos, marcas y jerga especializada asentada, sin adaptaciones fonéticas forzadas ni traducciones literales artificiales; asigna colores claramente diferenciados a las ramas virtuales superiores.",
                        "6. Ordenación integral: Una vez completada la agrupación, toma la fecha de creación más reciente (`openedAgo`) y el mayor número de visitas (`recentClicks`) como criterios prioritarios de ordenación —apoyados por `lastActive`, `active` y la secuencia lógica de trabajo— para ordenar (a) los árboles de pestañas entre sí, (b) las subramas y pestañas hermanas dentro de cada árbol y (c) los elementos independientes de `ungrouped`.",
                    ].join("\n"),
                },
                "pt-BR": {
                    langDesc: "Brazilian Portuguese (Português — Brasil)",
                    depthBounded: "suporta até {n} níveis de ramificação",
                    depthUnlimited: "suporta ramificações em múltiplos níveis (sem limite de profundidade)",
                    build: (depthSpec) => [
                        "Assuma o olhar do próprio dono destas abas — alguém criterioso e perfeccionista com organização — e estruture-as conforme o fluxo real de uso em árvores de abas bem focadas, enxutas na hierarquia e práticas de navegar:",
                        "1. Compreender a intenção real: Combine título, URL, `site`, trecho de conteúdo (`excerpt`), histórico de abertura (`from`, `openedFrom`, `prevPage`, `split`), estado de contêiner e favorito (`container`, `bookmarked`) e sinais de engajamento (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) para identificar qual tarefa concreta, pesquisa ou fluxo de trabalho cada aba atende.",
                        "2. Conferir antes de classificar: Sempre que os metadados disponíveis não permitirem identificar com segurança o assunto da página, um termo específico, a finalidade de um projeto ou o conteúdo de uma aba não carregada (`unloaded`), nunca chute pelo nome superficial — acione primeiro a etapa de investigação para inspecionar a página ou pesquisar fontes públicas antes de decidir.",
                        "3. Assunto concreto acima de formato ou domínio: Agrupe pelo tema substantivo ou objetivo prático, nunca por tipo de mídia, formato de arquivo ou categorias genéricas guarda-chuva; abas de sites ou formatos diferentes que atendem ao mesmo assunto específico pertencem à mesma árvore. Trate o domínio apenas como pista complementar: depois de agrupar pelos temas concretos, abas remanescentes de uma mesma ferramenta dedicada, workspace ou painel de produto podem formar uma árvore se fizerem sentido juntas, mas jamais junte páginas sem relação temática em redes comunitárias, plataformas de código, portais de conteúdo ou buscadores só por terem o mesmo domínio. Mantenha em `ungrouped` abas avulsas ou grupos em visualização dividida que não compartilhem um tema concreto com outras.",
                        `4. Granularidade focada e hierarquia contida (${depthSpec}): Separe temas claramente distintos em árvores independentes em vez de misturá-los em superárvores genéricas. Cada \`group\` de topo cria automaticamente uma aba-raiz de “Ramo Virtual” cujos \`items\` são nós de nível 1: (a) mantenha abas equivalentes niveladas por padrão em \`items\` — nunca escolha uma aba comum qualquer como falsa raiz para abrigar abas do mesmo nível; (b) só aninhe em \`children\` de uma página real quando ela for genuinamente o índice, página-guia, tópico principal ou origem direta de abertura (\`from\`) daquelas subpáginas; (c) crie “Sub-ramos Virtuais” com parcimônia (sem \`color\`, herdando a cor do ramo pai) apenas quando uma árvore grande tiver um subconjunto denso e bem delimitado que ficaria poluído se permanecesse plano — a maioria das árvores não precisa disso, e as demais abas devem continuar niveladas ao lado do sub-ramo sem divisões artificiais.`,
                        "5. Nomeação natural e direta: Nomeie o tópico central diretamente em 2–6 palavras, sem observações entre parênteses nem prefixos meta; use o português do Brasil como base, preservando com naturalidade a grafia original e as maiúsculas/minúsculas oficiais de nomes próprios, identificadores técnicos, softwares, produtos, marcas e termos consagrados da área, sem aportuguesamentos forçados nem traduções literais artificiais; atribua cores bem distintas aos ramos virtuais de topo.",
                        "6. Ordenação global coerente: Após concluir o agrupamento, priorize o horário de criação mais recente (`openedAgo`) e a maior contagem de acessos (`recentClicks`) como critérios principais de ordenação — complementados por `lastActive`, `active` e pela progressão lógica do trabalho — para ordenar (a) as árvores de abas de topo, (b) os sub-ramos e abas irmãs dentro de cada árvore e (c) os itens independentes em `ungrouped`.",
                    ].join("\n"),
                },
                "pt-PT": {
                    langDesc: "European Portuguese (Português — Portugal)",
                    depthBounded: "suporta até {n} níveis de ramos",
                    depthUnlimited: "suporta ramos multinível (sem limite de profundidade)",
                    build: (depthSpec) => [
                        "Adote a perspetiva de um utilizador meticuloso e exigente com a arrumação dos seus separadores, estruturando-os segundo o contexto real de trabalho em árvores de separadores focadas, comedidas na hierarquia e intuitivas:",
                        "1. Inferir a intenção real: Conjugue o título, o URL, `site`, o excerto (`excerpt`), o percurso de navegação (`from`, `openedFrom`, `prevPage`, `split`), o estado de contentor e marcador (`container`, `bookmarked`) e os sinais de atividade recente (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) para perceber que tarefa concreta, tema de investigação ou fluxo operacional cada separador serve.",
                        "2. Verificar antes de classificar: Sempre que os metadados existentes não bastem para confirmar com rigor o tema de uma página, um termo especializado, a finalidade de um projeto ou o contexto de um separador não carregado (`unloaded`), nunca adivinhe pela superfície — recorra primeiro ao passo de investigação para obter detalhes da página ou pesquisar informação pública antes de classificar.",
                        "3. Tema substancial acima do formato ou domínio: Agrupe pelo assunto concreto ou finalidade prática, nunca pelo formato documental, tipo de média ou categorias vagas de recurso; separadores de diferentes sítios ou formatos dedicados ao mesmo tema específico devem integrar a mesma árvore. Encare o domínio apenas como indício secundário: concluído o agrupamento por temas concretos, separadores restantes pertencentes a uma mesma ferramenta dedicada, área de trabalho ou consola de produto podem formar uma árvore quando coesos, mas nunca funda páginas sem relação temática em plataformas generalistas de comunidade, alojamento de código, notícias ou pesquisa apenas por partilharem o domínio. Deixe em `ungrouped` os separadores isolados ou grupos em vista dividida sem tema concreto em comum com outros.",
                        `4. Granularidade precisa e hierarquia sóbria (${depthSpec}): Mantenha temas claramente distintos em árvores autónomas em vez de os fundir numa árvore demasiado abrangente. Cada \`group\` de topo gera automaticamente um separador-raiz de «Ramo Virtual» cujos \`items\` constituem os nós de nível 1: (a) por predefinição, disponha separadores equivalentes ao mesmo nível em \`items\` — nunca use arbitrariamente um separador normal como falsa raiz de separadores pares; (b) aninhe em \`children\` de uma página real apenas quando esta for efetivamente o índice, página de síntese, tópico principal ou origem direta de abertura (\`from\`) dessas subpáginas; (c) utilize «Sub-ramos Virtuais» com contenção (omitindo \`color\` para herdar a cor do ramo superior) apenas quando uma árvore extensa contiver um subagrupamento substancial e bem delimitado que de outro modo ficaria confuso — a maioria das árvores não necessita deles, devendo os restantes separadores permanecer ao mesmo nível sem subdivisões artificiais.`,
                        "5. Designação natural e concisa: Indique diretamente o tema nuclear em 2–6 palavras, sem notas entre parênteses nem prefixos meta; utilize o português europeu como língua de base, conservando naturalmente a grafia original e a capitalização canónica de nomes próprios, identificadores técnicos, aplicações, produtos, marcas e terminologia técnica estabelecida, sem transliterações forçadas nem traduções literais artificiais; atribua cores facilmente distinguíveis aos ramos virtuais de topo.",
                        "6. Ordenação global integrada: Concluído o agrupamento, dê prioridade máxima à criação mais recente (`openedAgo`) e ao maior número de visitas (`recentClicks`) como critérios principais de ordenação — complementados por `lastActive`, `active` e pela sequência lógica das tarefas — para ordenar (a) as árvores de separadores entre si, (b) os sub-ramos e separadores de igual nível em cada árvore e (c) os itens autónomos em `ungrouped`.",
                    ].join("\n"),
                },
                it: {
                    langDesc: "Italian (Italiano)",
                    depthBounded: "fino a {n} livelli di ramificazione",
                    depthUnlimited: "ramificazioni multilivello (senza limite di profondità)",
                    build: (depthSpec) => [
                        "Mettiti nei panni del proprietario meticoloso ed esigente di queste schede del browser e organizzale secondo il contesto reale di lavoro in alberi di schede focalizzati, misurati nella gerarchia e intuitivi da usare:",
                        "1. Cogliere l’intento reale: Metti insieme titolo, URL, `site`, estratto (`excerpt`), genealogia di navigazione (`from`, `openedFrom`, `prevPage`, `split`), stato di contenitore e segnalibro (`container`, `bookmarked`) e segnali di attività (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) per individuare l’attività concreta, la ricerca o il flusso operativo a cui risponde ogni scheda.",
                        "2. Verificare prima di classificare: Quando i metadati disponibili non consentono di stabilire con certezza l’argomento di una pagina, un termine specialistico, lo scopo di un progetto o il contesto di una scheda non caricata (`unloaded`), non tirare mai a indovinare dalle parole superficiali: avvia prima il passaggio di indagine per leggere i dettagli della pagina o cercare fonti pubbliche.",
                        "3. Argomento sostanziale prima di formato o dominio: Raggruppa per tema concreto o obiettivo pratico, mai per formato di file, mezzo espressivo o categorie generiche residuali; schede provenienti da siti o formati diversi ma dedicate allo stesso tema specifico appartengono allo stesso albero. Considera il dominio solo un indizio secondario: una volta raggruppati i temi concreti, eventuali schede residue di un medesimo strumento verticale, spazio di lavoro o console di prodotto possono formare un albero se coerenti, ma non unire mai pagine prive di legame tematico su community generaliste, piattaforme di codice, testate o motori di ricerca solo perché condividono il dominio. Lascia in `ungrouped` le schede singole o in vista divisa che non condividono alcun tema concreto con altre.",
                        `4. Granularità mirata e gerarchia sobria (${depthSpec}): Mantieni i temi chiaramente distinti in alberi separati anziché fonderli in maxi-alberi dispersivi. Ogni \`group\` di primo livello genera automaticamente una scheda radice «Ramo virtuale» i cui \`items\` sono i nodi di livello 1: (a) per impostazione predefinita mantieni le schede paritetiche su un unico livello in \`items\`, senza mai promuovere arbitrariamente una scheda ordinaria a finta radice; (b) annida sotto una pagina web reale (\`children\`) solo quando essa costituisce davvero l’indice, la panoramica, la discussione principale o la sorgente diretta di apertura (\`from\`) di quelle sottopagine; (c) introduci «Sottorami virtuali» con estrema parsimonia (omettendo \`color\` per ereditare il colore del ramo padre) solo quando un albero ampio contiene un sottogruppo corposo e ben distinto che altrimenti risulterebbe disordinato — la maggior parte degli alberi non ne ha bisogno, e le restanti schede dello stesso livello devono coesistere in piano senza suddivisioni forzate.`,
                        "5. Denominazione naturale e concisa: Indica direttamente il nucleo tematico in 2–6 parole, senza note tra parentesi né prefissi meta; usa l’italiano come lingua di base conservando con naturalezza la grafia originale e le maiuscole canoniche di nomi propri, identificatori tecnici, software, prodotti, marchi e terminologia di settore consolidata, evitando traslitterazioni forzate o traduzioni letterali innaturali; assegna colori ben distinguibili ai rami virtuali principali.",
                        "6. Ordinamento complessivo coerente: Una volta completato il raggruppamento, dai priorità assoluta alla creazione più recente (`openedAgo`) e al maggior numero di visite (`recentClicks`) come criteri principali di ordinamento — affiancati da `lastActive`, `active` e dalla progressione logica del lavoro — per ordinare (a) gli alberi di schede principali, (b) i sottorami e le schede sorelle all’interno di ciascun albero e (c) gli elementi autonomi in `ungrouped`.",
                    ].join("\n"),
                },
                nl: {
                    langDesc: "Dutch (Nederlands)",
                    depthBounded: "ondersteunt tot {n} takniveaus",
                    depthUnlimited: "ondersteunt meerdere takniveaus (onbeperkte diepte)",
                    build: (depthSpec) => [
                        "Verplaats je in een nauwgezette, op overzicht gestelde eigenaar van deze browsertabbladen en orden ze langs echte werkstromen tot scherpe, overzichtelijke en intuïtief bruikbare tabbladbomen:",
                        "1. Achterhaal de werkelijke bedoeling: Combineer paginatitel, URL, `site`, tekstfragment (`excerpt`), navigatiespoor (`from`, `openedFrom`, `prevPage`, `split`), container- en bladwijzerstatus (`container`, `bookmarked`) en activiteitssignalen (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) om vast te stellen aan welke concrete taak, onderzoeksvraag of workflow elk tabblad bijdraagt.",
                        "2. Eerst verifiëren, dan pas indelen: Wanneer het doel van een pagina, een vakterm, de aard van een project of de inhoud van een ongeladen tabblad (`unloaded`) niet met zekerheid uit de aanwezige metadata blijkt, gok dan nooit op basis van losse woorden — roep eerst de onderzoeksstap aan om pagina-inhoud op te halen of publieke bronnen te raadplegen.",
                        "3. Inhoudelijk onderwerp boven formaat of domein: Groepeer op concreet onderwerp of praktisch doel, nooit op mediatype, bestandsformaat of vage verzamelcategorieën; tabbladen van verschillende websites of formaten die hetzelfde specifieke onderwerp dienen, horen in dezelfde boom. Gebruik het domein uitsluitend als secundaire aanwijzing: nadat concrete onderwerpen zijn gebundeld, mogen overgebleven tabbladen binnen één specifieke tool, werkruimte of productconsole een boom vormen als dat logisch samenhangt, maar voeg nooit ongerelateerde pagina’s op brede community-, codehosting-, nieuws- of zoekplatforms samen louter vanwege hetzelfde domein. Laat losstaande tabbladen of gesplitste weergaven zonder gedeeld concreet onderwerp netjes in `ungrouped` staan.",
                        `4. Scherpe afbakening & terughoudende hiërarchie (${depthSpec}): Houd duidelijk gescheiden onderwerpen in aparte tabbladbomen in plaats van ze samen te vegen tot brede superbomen. Elke \`group\` op het hoogste niveau maakt automatisch een worteltabblad ‘Virtuele tak’ waarvan \`items\` de knopen op niveau 1 vormen: (a) houd gelijkwaardige tabbladen standaard plat naast elkaar in \`items\` en gebruik nooit willekeurig een gewoon tabblad als schijnwortel; (b) nest alleen onder een echte webpagina (\`children\`) wanneer die pagina daadwerkelijk de inhoudsopgave, overzichtspagina, hoofdthread of directe opener (\`from\`) van die subpagina’s is; (c) maak ‘Virtuele subtakken’ (zonder \`color\`, zodat ze de kleur van de bovenliggende tak overnemen) zeer spaarzaam aan: de meeste bomen hebben er geen nodig; doe dit alleen wanneer een grote boom een omvangrijk, duidelijk afgebakend subcluster bevat dat plat onoverzichtelijk zou worden, en laat de overige tabbladen plat ernaast bestaan zonder geforceerde symmetrie.`,
                        "5. Natuurlijke, bondige naamgeving: Benoem rechtstreeks de kern van het onderwerp in 2–6 woorden zonder toelichtingen tussen haakjes of meta-voorvoegsels; gebruik het Nederlands als basis en behoud op natuurlijke wijze de oorspronkelijke schrijfwijze en standaard hoofdletters van eigennamen, technische identifiers, software, producten, merken en gangbaar vakjargon zonder gekunstelde vernederlandsing of letterlijke dwangvertalingen; geef de bovenste virtuele takken duidelijk onderscheidende kleuren.",
                        "6. Samenhangende volgorde: Hanteer na het groeperen de nieuwste aanmaaktijd (`openedAgo`) en het hoogste aantal bezoeken (`recentClicks`) als belangrijkste sorteermaatstaven — aangevuld met `lastActive`, `active` en de logische opbouw van het werkproces — om (a) de tabbladbomen onderling, (b) subtakken en zustertabbladen binnen elke boom en (c) zelfstandige items in `ungrouped` te ordenen.",
                    ].join("\n"),
                },
                pl: {
                    langDesc: "Polish (Polski)",
                    depthBounded: "obsługa do {n} poziomów gałęzi",
                    depthUnlimited: "obsługa wielopoziomowych gałęzi (bez limitu głębokości)",
                    build: (depthSpec) => [
                        "Wejdź w rolę skrupulatnego właściciela tych kart przeglądarki, który ceni wzorowy porządek, i ułóż je zgodnie z rzeczywistym kontekstem pracy w przejrzyste, skupione tematycznie i oszczędne hierarchicznie drzewa kart:",
                        "1. Odczytaj rzeczywisty cel użycia: Połącz tytuł strony, adres URL, `site`, fragment treści (`excerpt`), ścieżkę nawigacji (`from`, `openedFrom`, `prevPage`, `split`), stan kontenera i zakładki (`container`, `bookmarked`) oraz sygnały aktywności (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), aby ustalić, jakiemu konkretnemu zadaniu, zagadnieniu badawczemu lub procesowi służy każda karta.",
                        "2. Najpierw sprawdź, potem klasyfikuj: Jeżeli na podstawie dostępnych metadanych nie da się pewnie określić tematu strony, terminu specjalistycznego, przeznaczenia projektu albo sensu niezaładowanej karty (`unloaded`), nigdy nie zgaduj po powierzchownych słowach — najpierw wywołaj krok rozpoznania, by pobrać szczegóły strony lub wyszukać informacje w otwartych źródłach.",
                        "3. Konkretny temat ponad formatem i domeną: Grupuj według rzeczywistego zagadnienia lub celu pracy, nigdy według formatu pliku, rodzaju medium ani ogólnikowych kategorii-worków; karty z różnych witryn i w różnych formatach dotyczące tego samego konkretnego tematu powinny trafić do jednego drzewa. Domenę traktuj wyłącznie pomocniczo: po pogrupowaniu konkretnych tematów pozostałe karty należące do jednego wyspecjalizowanego narzędzia, przestrzeni roboczej lub konsoli produktu mogą utworzyć wspólne drzewo, jeśli tworzą spójną całość, natomiast nigdy nie łącz niepowiązanych tematycznie stron z ogólnych serwisów społecznościowych, hostingu kodu, portali informacyjnych czy wyszukiwarek tylko ze względu na tę samą domenę. Pojedyncze karty oraz grupy widoku podzielonego bez wspólnego konkretnego tematu pozostaw w `ungrouped`.",
                        `4. Wyraźna ziarnistość i powściągliwa hierarchia (${depthSpec}): Rozdzielaj wyraźnie odrębne zagadnienia na osobne drzewa kart, zamiast zlewać je w rozmyte nad-drzewa. Każda grupa najwyższego poziomu (\`group\`) automatycznie tworzy główną kartę „Wirtualnej gałęzi”, której \`items\` są węzłami poziomu 1: (a) domyślnie układaj równorzędne karty płasko w \`items\` — nigdy nie wybieraj przypadkowej zwykłej karty na sztuczny korzeń dla równorzędnych stron; (b) zagnieżdżaj w \`children\` prawdziwej strony tylko wtedy, gdy rzeczywiście pełni ona funkcję spisu treści, strony zbiorczej, wątku głównego lub bezpośredniego źródła otwarcia (\`from\`) tych podstron; (c) „Wirtualne podgałęzie” (bez pola \`color\`, dziedziczące kolor gałęzi nadrzędnej) twórz z dużym umiarem wyłącznie wtedy, gdy rozbudowane drzewo zawiera wyraźny, liczny podzbiór tematyczny, który na płasko wprowadzałby bałagan — większość drzew ich nie potrzebuje, a pozostałe karty powinny pozostać płasko obok podgałęzi bez sztucznego dzielenia na siłę.`,
                        "5. Naturalne i zwięzłe nazewnictwo: Nazywaj wprost konkretny temat przewodni w 2–6 słowach, bez dopisków w nawiasach ani przedrostków meta; używaj języka polskiego jako bazy, naturalnie zachowując oryginalną pisownię i właściwą wielkość liter nazw własnych, identyfikatorów technicznych, nazw oprogramowania, produktów, marek oraz utrwalonych terminów branżowych bez sztucznego spolszczania i dosłownych kalek; przypisz głównym gałęziom wirtualnym dobrze odróżnialne kolory.",
                        "6. Spójne porządkowanie całości: Po zakończeniu grupowania przyjmij najnowszy czas utworzenia (`openedAgo`) oraz największą liczbę odwiedzin (`recentClicks`) za najważniejsze kryteria sortowania — uzupełnione o `lastActive`, `active` i logiczny ciąg pracy — aby uporządkować (a) kolejność drzew kart względem siebie, (b) podgałęzie i równorzędne karty wewnątrz każdego drzewa oraz (c) niezależne pozycje w `ungrouped`.",
                    ].join("\n"),
                },
                ru: {
                    langDesc: "Russian (Русский)",
                    depthBounded: "поддерживается до {n} уровней веток",
                    depthUnlimited: "поддерживаются многоуровневые ветки (без ограничения глубины)",
                    build: (depthSpec) => [
                        "Взгляни на эти вкладки глазами их педантичного владельца, который любит безупречный порядок, и организуй их по реальному рабочему контексту в сфокусированные, сдержанные по иерархии и удобные деревья вкладок:",
                        "1. Понять подлинный замысел: Сопоставь заголовок, URL, `site`, выдержку со страницы (`excerpt`), цепочку переходов (`from`, `openedFrom`, `prevPage`, `split`), контейнер и статус закладки (`container`, `bookmarked`), а также сигналы вовлечённости (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), чтобы определить, какой конкретной задаче, исследованию или рабочему процессу служит каждая вкладка.",
                        "2. Сначала проверить, потом группировать: Если по имеющимся метаданным нельзя уверенно определить тему страницы, профильный термин, назначение проекта или смысл невыгруженной/незагруженной вкладки (`unloaded`), никогда не гадай по отдельным словам в URL или заголовке — сначала вызови шаг исследования, чтобы получить содержимое страницы или навести справки в открытых источниках.",
                        "3. Конкретная тема важнее формата и домена: Группируй по сути предмета или практической цели, а не по формату документа, типу медиа или размытым категориям-свалкам; вкладки с разных сайтов и разных форматов, относящиеся к одной конкретной теме, должны оказаться в одном дереве. Домен используй лишь как вторичный ориентир: после группировки по конкретным темам оставшиеся вкладки одного специализированного инструмента, рабочего пространства или панели управления продуктом можно объединить в дерево, если это естественно и удобно, но никогда не сливай тематически не связанные страницы с общих сообществ, хостингов кода, новостных сайтов или поисковиков только из-за общего домена. Одиночные вкладки и группы разделённого вида без общей конкретной темы оставляй в `ungrouped`.",
                        `4. Точная гранулярность и сдержанная иерархия (${depthSpec}): Чётко разграниченные темы оформляй отдельными деревьями вкладок, не смешивая их в расплывчатые супердеревья. Каждая верхнеуровневая группа (\`group\`) автоматически создаёт корневую «Виртуальную ветку», где \`items\` — узлы 1-го уровня: (а) по умолчанию размещай равноправные вкладки плоско в \`items\`, никогда не превращая произвольную обычную вкладку в ложный корень для соседних страниц; (б) вкладывай в \`children\` реальной веб-страницы только тогда, когда она действительно выступает оглавлением, обзорным хабом, корневым тредом или прямым источником открытия (\`from\`) этих подстраниц; (в) создавай вложенные «Виртуальные подветки» (без поля \`color\`, чтобы наследовать цвет родительской ветки) предельно экономно — лишь когда внутри крупного дерева есть объёмный, чётко обособленный подкластер, который в плоском виде создавал бы хаос; большинству деревьев подветки не нужны, а остальные вкладки того же дерева должны спокойно оставаться на верхнем уровне рядом с подветкой без искусственного дробления ради симметрии.`,
                        "5. Естественные и ёмкие названия: Называй конкретную суть темы прямо и лаконично (2–6 слов), без скобочных пояснений и мета-префиксов; используй русский язык как основу, естественно сохраняя оригинальное написание и канонический регистр имён собственных, технических идентификаторов, названий ПО, продуктов, брендов и устоявшихся профессиональных терминов без неуклюжей транслитерации или натянутого буквального перевода; назначай верхним виртуальным веткам хорошо различимые цвета.",
                        "6. Целостная сортировка: После завершения группировки сделай новейшее время создания (`openedAgo`) и наибольшее число посещений (`recentClicks`) главными приоритетными критериями сортировки — дополняя их `lastActive`, `active` и логической последовательностью работы, — чтобы выстроить порядок (а) между деревьями вкладок верхнего уровня, (б) между подветками и соседними вкладками внутри каждого дерева и (в) среди самостоятельных элементов в `ungrouped`.",
                    ].join("\n"),
                },
                uk: {
                    langDesc: "Ukrainian (Українська)",
                    depthBounded: "підтримується до {n} рівнів гілок",
                    depthUnlimited: "підтримуються багаторівневі гілки (без обмеження глибини)",
                    build: (depthSpec) => [
                        "Поглянь на ці вкладки очима їхнього вимогливого до порядку власника та впорядкуй їх за реальним робочим контекстом у сфокусовані, стримані за ієрархією та зручні дерева вкладок:",
                        "1. Зрозуміти справжній намір: Зістав заголовок, URL, `site`, фрагмент вмісту (`excerpt`), ланцюжок переходів (`from`, `openedFrom`, `prevPage`, `split`), стан контейнера й закладки (`container`, `bookmarked`) та сигнали активності (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), щоб визначити, якому конкретному завданню, дослідженню чи робочому процесу слугує кожна вкладка.",
                        "2. Невідоме спершу перевіряй: Якщо наявних метаданих недостатньо, щоб упевнено визначити тему сторінки, фаховий термін, призначення проєкту або зміст незавантаженої вкладки (`unloaded`), ніколи не вгадуй за окремими словами — спершу виклич крок дослідження, щоб отримати деталі сторінки або знайти довідкову інформацію у відкритих джерелах.",
                        "3. Сутнісна тема важливіша за формат чи домен: Групуй за конкретним предметом або практичною метою, ніколи не за форматом документа, типом медіа чи розмитими категоріями «інше/різне»; вкладки з різних сайтів і різних форматів, що стосуються однієї конкретної теми, мають входити до одного дерева. Домен розглядай лише як допоміжний сигнал: після групування за конкретними темами решту вкладок одного спеціалізованого інструмента, робочого простору або консолі продукту можна об’єднати в дерево, якщо це природно й зручно, але ніколи не зливай тематично не пов’язані сторінки із загальних спільнот, хостингів коду, новинних ресурсів чи пошуковиків лише через спільний домен. Поодинокі вкладки та групи розділеного перегляду без спільної конкретної теми залишай у `ungrouped`.",
                        `4. Чітка гранулярність і стримана ієрархія (${depthSpec}): Окремі теми з чіткими межами розводь у незалежні дерева вкладок, не змішуючи їх у розлогі наддерева. Кожна верхньорівнева група (\`group\`) автоматично створює кореневу вкладку «Віртуальна гілка», чиї \`items\` є вузлами 1-го рівня: (а) за замовчуванням розміщуй рівноправні вкладки пласко в \`items\`, не перетворюючи випадкову звичайну вкладку на штучний корінь; (б) вкладай у \`children\` реальної вебсторінки лише тоді, коли вона справді є змістом, оглядовою сторінкою, головним тредом або безпосереднім джерелом відкриття (\`from\`) цих підсторінок; (в) створюй вкладені «Віртуальні підгілки» (без поля \`color\`, щоб успадкувати колір батьківської гілки) вкрай ощадливо — лише коли велике дерево містить об’ємний, виразно окреслений підкластер, який у пласкому вигляді здавався б захаращеним; більшості дерев підгілки не потрібні, а решта вкладок має залишатися пласко поруч із підгілкою без штучного дроблення заради симетрії.`,
                        "5. Природні й лаконічні назви: Називай конкретне ядро теми прямо у 2–6 словах, без уточнень у дужках чи мета-префіксів; використовуй українську мову як основу, природно зберігаючи оригінальне написання та канонічний регістр власних назв, технічних ідентифікаторів, назв програм, продуктів, брендів і усталених галузевих термінів без штучної транслітерації чи вимушеного дослівного перекладу; призначай верхнім віртуальним гілкам добре розрізнювані кольори.",
                        "6. Цілісне впорядкування: Після завершення групування бери найновіший час створення (`openedAgo`) та найбільшу кількість відвідувань (`recentClicks`) за найважливіші пріоритетні критерії сортування — доповнюючи їх `lastActive`, `active` і логічною послідовністю роботи, — щоб узгоджено вибудувати порядок (а) між деревами вкладок верхнього рівня, (б) між підгілками й сусідніми вкладками всередині кожного дерева та (в) серед окремих елементів у `ungrouped`.",
                    ].join("\n"),
                },
                cs: {
                    langDesc: "Czech (Čeština)",
                    depthBounded: "podpora až {n} úrovní větví",
                    depthUnlimited: "podpora víceúrovňových větví (bez omezení hloubky)",
                    build: (depthSpec) => [
                        "Vžij se do role pečlivého majitele těchto panelů prohlížeče, který si potrpí na dokonalý pořádek, a uspořádej je podle skutečného pracovního kontextu do tematicky soustředěných, hierarchicky střídmých a přehledných stromů panelů:",
                        "1. Rozpoznej skutečný záměr: Propoj titulek stránky, URL, `site`, výtah obsahu (`excerpt`), kontext otevření a navigace (`from`, `openedFrom`, `prevPage`, `split`), stav kontejneru a záložky (`container`, `bookmarked`) i signály aktivity (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), abys určil konkrétní úkol, výzkumné téma nebo pracovní postup, kterému každý panel slouží.",
                        "2. Nejasnosti nejprve ověř: Pokud z dostupných metadat nelze s jistotou určit téma stránky, odborný pojem, účel projektu nebo význam nenačteného panelu (`unloaded`), nikdy nehádej podle povrchních slov — nejprve vyvolej krok průzkumu pro načtení detailů stránky nebo vyhledání ve veřejných zdrojích.",
                        "3. Věcné téma nad formátem a doménou: Seskupuj podle konkrétního předmětu či pracovního cíle, nikdy podle formátu souboru, typu média nebo vágních sběrných kategorií; panely z různých webů i různých formátů sloužící témuž konkrétnímu tématu patří do jednoho stromu. Doménu ber jen jako podpůrné vodítko: po seskupení konkrétních témat mohou zbývající panely jednoho jednoúčelového nástroje, pracovního prostoru či produktové konzole tvořit strom, pokud spolu přirozeně souvisejí, nikdy však neslučuj tematicky nesouvisející stránky na obecných komunitních, kódových, zpravodajských nebo vyhledávacích platformách jen kvůli shodné doméně. Samostatné panely či skupiny rozděleného zobrazení bez společného konkrétního tématu ponech čistě v `ungrouped`.",
                        `4. Přesná granularita a střídmá hierarchie (${depthSpec}): Jasně ohraničená témata drž v samostatných stromech panelů, místo abys je sléval do rozbředlých vele-stromů. Každá nejvyšší \`group\` automaticky vytvoří kořenový panel „Virtuální větev“, jehož \`items\` tvoří uzly 1. úrovně: (a) rovnocenné panely ponechávej standardně ploše vedle sebe v \`items\` a nikdy nepoužívej náhodný běžný panel jako falešný kořen; (b) pod skutečnou webovou stránku (\`children\`) zanořuj jen tehdy, je-li prokazatelně rozcestníkem, přehledem, hlavním vláknem nebo přímým zdrojem otevření (\`from\`) daných podstránek; (c) vnořené „Virtuální podvětve“ (bez \`color\`, dědící barvu nadřazené větve) vytvářej jen výjimečně, když rozsáhlý strom obsahuje početný a jasně vymezený podcelek, který by ploše působil nepřehledně — většina stromů je nepotřebuje a zbývající panely mají zůstat ploše vedle podvětve bez umělého dělení kvůli symetrii.`,
                        "5. Přirozené a stručné pojmenování: Pojmenuj přímo konkrétní jádro tématu ve 2–6 slovech bez poznámek v závorkách a meta-předpon; používej češtinu jako základní jazyk a přirozeně zachovávej původní pravopis i standardní velikost písmen vlastních jmen, technických identifikátorů, názvů softwaru, produktů, značek a zavedených oborových termínů bez kostrbatého počešťování či nucených doslovných překladů; nejvyšším virtuálním větvím přiřaď snadno rozlišitelné barvy.",
                        "6. Promyšlené celkové řazení: Po dokončení seskupení upřednostni jako nejdůležitější kritéria řazení nejnovější čas vytvoření (`openedAgo`) a nejvyšší počet návštěv (`recentClicks`) — doplněné o `lastActive`, `active` a logickou návaznost práce — a jednotně seřaď (a) stromy panelů mezi sebou, (b) podvětve a sourozenecké panely uvnitř každého stromu i (c) samostatné položky v `ungrouped`.",
                    ].join("\n"),
                },
                sk: {
                    langDesc: "Slovak (Slovenčina)",
                    depthBounded: "podpora až {n} úrovní vetiev",
                    depthUnlimited: "podpora viacúrovňových vetiev (bez obmedzenia hĺbky)",
                    build: (depthSpec) => [
                        "Vži sa do pohľadu dôsledného majiteľa týchto kariet prehliadača, ktorý si potrpí na poriadok, a usporiadaj ich podľa reálneho pracovného kontextu do tematicky sústredených, hierarchicky striedmych a prehľadných stromov kariet:",
                        "1. Odhaľ skutočný zámer: Prepoj titulok stránky, URL, `site`, výňatok obsahu (`excerpt`), kontext prehliadania (`from`, `openedFrom`, `prevPage`, `split`), stav kontajnera a záložky (`container`, `bookmarked`) aj signály aktivity (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), aby si určil konkrétnu úlohu, výskumnú tému alebo pracovný postup, ktorému každá karta slúži.",
                        "2. Neznáme najprv over: Ak z dostupných metadát nemožno s istotou určiť tému stránky, odborný pojem, účel projektu či kontext nenačítanej karty (`unloaded`), nikdy nehádaj podľa povrchných slov — najprv vyvolaj krok prieskumu na načítanie detailov stránky alebo vyhľadanie vo verejných zdrojoch.",
                        "3. Vecná téma nad formátom a doménou: Zoskupuj podľa konkrétnej témy alebo praktického cieľa, nikdy nie podľa formátu súboru, typu média či vágnych zberných kategórií; karty z rôznych webov a v rôznych formátoch slúžiace tej istej konkrétnej téme patria do jedného stromu. Doménu ber iba ako pomocný signál: po zoskupení konkrétnych tém môžu zvyšné karty jedného špecializovaného nástroja, pracovného priestoru alebo produktovej konzoly tvoriť strom, ak prirodzene patria k sebe, nikdy však nespájaj tematicky nesúvisiace stránky na všeobecných komunitných, kódových, spravodajských či vyhľadávacích platformách len pre rovnakú doménu. Samostatné karty alebo skupiny rozdeleného zobrazenia bez spoločnej konkrétnej témy ponechaj v `ungrouped`.",
                        `4. Presná granularita a striedma hierarchia (${depthSpec}): Jasne ohraničené témy oddeľ do samostatných stromov kariet namiesto ich zlievania do širokých nadstromov. Každá najvyššia \`group\` automaticky vytvorí koreňovú kartu „Virtuálna vetva“, ktorej \`items\` sú uzly 1. úrovne: (a) rovnocenné karty nechávaj predvolene plocho v \`items\` a nikdy nevyberaj bežnú kartu ako falošný koreň pre rovnocenné stránky; (b) pod skutočnú webovú stránku (\`children\`) vnáraj len vtedy, ak je naozaj obsahom, prehľadovým rázcestníkom, hlavným vláknom alebo priamym zdrojom otvorenia (\`from\`) daných podstránok; (c) vnorenú „Virtuálnu podvetvu“ (bez \`color\`, dediacu farbu nadradenej vetvy) použi iba striedmo, keď rozsiahly strom obsahuje početný a jasne vymedzený podcelok, ktorý by plocho pôsobil neprehľadne — väčšina stromov ju nepotrebuje a zvyšné karty majú zostať plocho vedľa podvetvy bez umelého delenia.`,
                        "5. Prirodzené a výstižné pomenovanie: Pomenuj priamo jadro konkrétnej témy v 2–6 slovách bez poznámok v zátvorkách a meta-predpôn; používaj slovenčinu ako základný jazyk a prirodzene zachovávaj pôvodný pravopis aj štandardnú veľkosť písmen vlastných mien, technických identifikátorov, názvov softvéru, produktov, značiek a zaužívaných odborných termínov bez kostrbatého poslovenčovania či nútených doslovných prekladov; najvyšším virtuálnym vetvám priraď dobre odlíšiteľné farby.",
                        "6. Ucelené zoradenie: Po dokončení zoskupenia uprednostni ako najdôležitejšie kritériá zoradenia najnovší čas vytvorenia (`openedAgo`) a najvyšší počet návštev (`recentClicks`) — doplnené o `lastActive`, `active` a logickú postupnosť práce — a zoraď (a) stromy kariet navzájom, (b) podvetvy a súrodenecké karty vnútri každého stromu aj (c) samostatné položky v `ungrouped`.",
                    ].join("\n"),
                },
                hu: {
                    langDesc: "Hungarian (Magyar)",
                    depthBounded: "legfeljebb {n} ágszint támogatása",
                    depthUnlimited: "többszintű ágak támogatása (mélységkorlát nélkül)",
                    build: (depthSpec) => [
                        "Helyezkedj bele ezeknek a böngészőlapoknak a rendszerezésben maximalista, aprólékos tulajdonosának nézőpontjába, és rendezd őket a valós munkafolyamatok mentén fókuszált, visszafogott hierarchiájú, kézre álló lapfákba:",
                        "1. A valódi szándék felismerése: Vezesd össze a lap címét, az URL-t, a `site` és `excerpt` mezőt, a böngészési előzményeket (`from`, `openedFrom`, `prevPage`, `split`), a konténer- és könyvjelzőállapotot (`container`, `bookmarked`), valamint az aktivitási jeleket (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), hogy megállapítsd, mely konkrét feladatot, kutatási kérdést vagy munkafolyamatot szolgál az adott lap.",
                        "2. Ellenőrzés besorolás előtt: Ha a meglévő metaadatok alapján nem dönthető el biztosan egy oldal témája, egy szakkifejezés, egy projekt rendeltetése vagy egy be nem töltött lap (`unloaded`) szerepe, soha ne találgass felszíni szótöredékekből — előbb hívd meg a vizsgálati lépést az oldal adatainak lekéréséhez vagy nyilvános kereséshez.",
                        "3. Tartalmi téma a formátum és a domain felett: Konkrét tárgykör vagy gyakorlati cél szerint csoportosíts, soha ne médiaforma, fájltípus vagy semmitmondó gyűjtőkategóriák alapján; az ugyanazon konkrét témát szolgáló, különböző oldalakról vagy formátumokból származó lapok egyetlen lapfába tartoznak. A domaint csak másodlagos jelzésként kezeld: a konkrét témák szerinti csoportosítás után egyetlen célú eszköz, munkaterület vagy termékkonzol fennmaradó lapjai alkothatnak közös fát, ha természetes egységet képeznek, de általános közösségi, kódtárhely-, hír- vagy keresőplatformok egymástól független lapjait soha ne vond össze pusztán az azonos domain miatt. A más lapokkal közös konkrét témát nem alkotó önálló lapokat vagy osztott nézeteket hagyd tisztán az `ungrouped` alatt.",
                        `4. Pontos fókusz és visszafogott hierarchia (${depthSpec}): Az egyértelműen elkülönülő témákat tartsd külön lapfákban, ne olvaszd őket parttalan gyűjtőfákba. Minden legfelső szintű \`group\` automatikusan létrehoz egy gyökér „Virtuális ág” lapot, amelynek \`items\` elemei az 1. szintű csomópontok: (a) az egyenrangú lapokat alapértelmezésben laposan, egymás mellett tartsd az \`items\` listában — soha ne emelj ki önkényesen egy hétköznapi lapot álgyökérnek; (b) valódi weboldal \`children\` ágába csak akkor ágyazz be aloldalakat, ha az ténylegesen tartalomjegyzéke, áttekintő gyűjtőoldala, nyitóbejegyzése vagy közvetlen megnyitási forrása (\`from\`) azoknak; (c) beágyazott „Virtuális alágat” (\`color\` nélkül, a szülőág színét örökölve) csak kivételesen hozz létre, ha egy nagyobb fa olyan terjedelmes, jól körülhatárolt részegységet tartalmaz, amely laposan áttekinthetetlen lenne — a legtöbb fának nincs rá szüksége, a többi lap pedig maradjon laposan az alág mellett erőltetett szimmetria nélkül.`,
                        "5. Természetes, tömör elnevezés: Nevezd meg közvetlenül a konkrét magtémát 2–6 szóban, zárójeles megjegyzések és meta-előtagok nélkül; használd a magyart alapnyelvként, miközben természetesen megőrzöd a tulajdonnevek, technikai azonosítók, szoftver-, termék- és márkanevek, valamint a meghonosodott szakszavak eredeti írásmódját és szabványos kis-/nagybetűit erőltetett fonetikus átírás vagy művi tükörfordítás nélkül; rendelj jól elkülönülő színeket a legfelső szintű virtuális ágakhoz.",
                        "6. Átfogó rendezés: A csoportosítás befejezése után a legfrissebb létrehozási időt (`openedAgo`) és a legtöbb látogatást (`recentClicks`) kezeld a legfontosabb elsődleges rendezési szempontként — a `lastActive`, az `active` és a munkafolyamat logikai sorrendjével kiegészítve —, és egységesen rendezd sorba (a) a legfelső szintű lapfákat, (b) az egyes fákon belüli alágakat és testvérlapokat, valamint (c) az `ungrouped` önálló elemeit.",
                    ].join("\n"),
                },
                ro: {
                    langDesc: "Romanian (Română)",
                    depthBounded: "acceptă până la {n} niveluri de ramificare",
                    depthUnlimited: "acceptă ramificări pe mai multe niveluri (fără limită de adâncime)",
                    build: (depthSpec) => [
                        "Adoptă perspectiva proprietarului meticulos al acestor file de browser, exigent cu ordinea spațiului său de lucru, și structurează-le după fluxul real de utilizare în arbori de file bine focalizați, cumpătați ca ierarhie și intuitivi:",
                        "1. Înțelege intenția reală: Coroborează titlul, URL-ul, `site`, extrasul (`excerpt`), firul de navigare (`from`, `openedFrom`, `prevPage`, `split`), starea de container și marcaj (`container`, `bookmarked`), precum și semnalele de activitate (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) pentru a identifica sarcina concretă, subiectul de cercetare sau fluxul operațional deservit de fiecare filă.",
                        "2. Verifică înainte de a clasifica: Ori de câte ori metadatele existente nu permit stabilirea cu certitudine a subiectului paginii, a unui termen de specialitate, a rolului unui proiect sau a contextului unei file neîncărcate (`unloaded`), nu ghici niciodată după cuvinte de suprafață — apelează mai întâi pasul de investigare pentru a inspecta pagina sau a căuta în surse publice.",
                        "3. Subiectul concret înaintea formatului sau domeniului: Grupează după tema de fond sau obiectivul practic, niciodată după formatul fișierului, tipul de conținut ori categorii generale reziduale; filele de pe site-uri sau în formate diferite care servesc același subiect precis aparțin aceluiași arbore. Tratează domeniul doar ca indiciu secundar: după gruparea pe subiecte concrete, filele rămase dintr-o unealtă dedicată, spațiu de lucru sau consolă de produs pot forma un arbore dacă alcătuiesc un tot firesc, dar nu comasa niciodată pagini fără legătură tematică de pe platforme comunitare, de găzduire de cod, de știri sau de căutare doar fiindcă împart același domeniu. Lasă în `ungrouped` filele individuale sau grupurile în vizualizare divizată fără un subiect concret comun cu altele.",
                        `4. Granularitate clară și ierarhie reținută (${depthSpec}): Păstrează subiectele clar delimitate în arbori de file separați, în loc să le contopești în supra-arbori vagi. Fiecare \`group\` de nivel superior creează automat o filă-rădăcină „Ramură virtuală” ale cărei \`items\` sunt noduri de nivelul 1: (a) păstrează implicit filele egale la același nivel în \`items\`, fără a transforma arbitrar o filă obișnuită într-o falsă rădăcină; (b) imbrică în \`children\` sub o pagină web reală numai atunci când aceasta este cu adevărat cuprinsul, pagina-sinteză, firul principal sau sursa directă de deschidere (\`from\`) a acelor subpagini; (c) folosește „Subramuri virtuale” (fără \`color\`, moștenind culoarea ramurii părinte) cu maximă parcimonie, doar când un arbore amplu conține un subgrup consistent și bine conturat care altfel ar părea aglomerat — majoritatea arborilor nu au nevoie de ele, iar restul filelor trebuie să rămână pe același nivel fără divizări artificiale.`,
                        "5. Denumire naturală și concisă: Numește direct nucleul subiectului în 2–6 cuvinte, fără explicații în paranteze sau prefixe meta; folosește limba română ca bază, păstrând firesc grafia originală și majusculele canonice pentru nume proprii, identificatori tehnici, aplicații, produse, mărci și terminologie consacrată în domeniu, fără adaptări fonetice forțate sau traduceri literale nenaturale; alocă culori ușor de distins ramurilor virtuale superioare.",
                        "6. Ordonare globală coerentă: După finalizarea grupării, prioritizează cel mai recent moment al creării (`openedAgo`) și cel mai mare număr de accesări (`recentClicks`) drept criterii principale de ordonare — completate de `lastActive`, `active` și succesiunea logică a activității — pentru a ordona (a) arborii de file între ei, (b) subramurile și filele surori din fiecare arbore și (c) elementele independente din `ungrouped`.",
                    ].join("\n"),
                },
                bg: {
                    langDesc: "Bulgarian (Български)",
                    depthBounded: "поддържа до {n} нива на разклоняване",
                    depthUnlimited: "поддържа многостепенни клонове (без ограничение на дълбочината)",
                    build: (depthSpec) => [
                        "Постави се на мястото на педантичния собственик на тези браузърни раздели, който държи на безупречния ред, и ги подреди според реалния работен контекст във фокусирани, умерени по йерархия и удобни дървета на разделите:",
                        "1. Вникни в реалното намерение: Съпостави заглавието, URL адреса, `site`, извадката от текста (`excerpt`), контекста на отваряне (`from`, `openedFrom`, `prevPage`, `split`), състоянието на контейнера и отметката (`container`, `bookmarked`), както и сигналите за активност (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), за да установиш коя конкретна задача, проучване или работен процес обслужва всеки раздел.",
                        "2. Проверявай преди класифициране: Когато наличните метаданни не са достатъчни, за да определиш със сигурност темата на страницата, специализиран термин, ролята на проект или смисъла на незареден раздел (`unloaded`), никога не гадай по повърхностни думи — първо извикай стъпката за проучване, за да извлечеш детайли за страницата или да потърсиш в публични източници.",
                        "3. Конкретната тема пред формата и домейна: Групирай по същински предмет или практическа цел, никога по файлов формат, вид медия или общи остатъчни категории; раздели от различни сайтове и формати, обслужващи една и съща конкретна тема, принадлежат към едно дърво. Използвай домейна само като вторичен ориентир: след групиране по конкретни теми останалите раздели от един специализиран инструмент, работно пространство или продуктова конзола могат да образуват дърво, ако са естествено свързани, но никога не обединявай тематично несвързани страници от общи общности, платформи за код, новинарски сайтове или търсачки само заради общия домейн. Самостоятелните раздели и групите в разделен изглед без обща конкретна тема остави в `ungrouped`.",
                        `4. Точна детайлност и сдържана йерархия (${depthSpec}): Дръж ясно разграничените теми в отделни дървета на разделите, вместо да ги сливаш в размити супердървета. Всяка група от най-горно ниво (\`group\`) автоматично създава коренов раздел „Виртуален клон“, чиито \`items\` са възли от ниво 1: (а) по подразбиране подреждай равнопоставените раздели плоско в \`items\`, без никога да превръщаш произволен обикновен раздел във фалшив корен; (б) влагай в \`children\` под реална уеб страница само когато тя наистина е съдържание, обзорна страница, начална нишка или пряк източник на отваряне (\`from\`) на тези подстраници; (в) използвай „Виртуални подклонове“ (без \`color\`, наследяващи цвета на родителския клон) крайно пестеливо — само когато голямо дърво съдържа плътен и ясно обособен подклъстер, който на едно ниво би изглеждал претрупан; повечето дървета нямат нужда от тях, а останалите раздели трябва да останат плоско редом с подклона без изкуствено раздробяване.`,
                        "5. Естествени и стегнати имена: Назовавай конкретното ядро на темата директно в 2–6 думи, без бележки в скоби и мета-префикси; използвай българския език за основа, като естествено запазваш оригиналния правопис и стандартния регистър на собствени имена, технически идентификатори, софтуер, продукти, марки и утвърдени професионални термини без тромава транслитерация или буквален превод на всяка цена; задавай ясно различими цветове на горните виртуални клонове.",
                        "6. Цялостно подреждане: След приключване на групирането постави най-скорошното време на създаване (`openedAgo`) и най-големия брой посещения (`recentClicks`) като най-важни приоритетни критерии за подреждане — допълнени от `lastActive`, `active` и логическата последователност на работата, — за да подредиш (а) дърветата от най-горно ниво, (б) подклоновете и съседните раздели във всяко дърво и (в) самостоятелните елементи в `ungrouped`.",
                    ].join("\n"),
                },
                bs: {
                    langDesc: "Bosnian (Bosanski)",
                    depthBounded: "podržava do {n} nivoa grana",
                    depthUnlimited: "podržava višenivoske grane (bez ograničenja dubine)",
                    build: (depthSpec) => [
                        "Stavi se u ulogu pedantnog vlasnika ovih kartica preglednika koji insistira na urednosti i organizuj ih prema stvarnom radnom kontekstu u fokusirana, hijerarhijski odmjerena i intuitivna stabla kartica:",
                        "1. Prepoznaj stvarnu namjeru: Poveži naslov stranice, URL, `site`, isječak sadržaja (`excerpt`), tok navigacije (`from`, `openedFrom`, `prevPage`, `split`), status kontejnera i zabilješke (`container`, `bookmarked`) te signale aktivnosti (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) kako bi utvrdio kojem konkretnom zadatku, istraživanju ili radnom procesu služi svaka kartica.",
                        "2. Provjeri prije klasifikacije: Kada postojeći metapodaci nisu dovoljni da sa sigurnošću utvrdiš temu stranice, stručni pojam, svrhu projekta ili kontekst neučitane kartice (`unloaded`), nikada ne nagađaj na osnovu površnih riječi — najprije pokreni korak istraživanja radi uvida u stranicu ili pretrage javnih izvora.",
                        "3. Suštinska tema ispred formata i domene: Grupiši prema konkretnom predmetu ili radnom cilju, nikada prema formatu dokumenta, vrsti medija ili neodređenim svaštarskim kategorijama; kartice s različitih sajtova i u različitim formatima koje služe istoj konkretnoj temi pripadaju istom stablu. Domenu posmatraj samo kao sporedni trag: nakon grupisanja po konkretnim temama, preostale kartice istog namjenskog alata, radnog prostora ili konzole proizvoda mogu činiti stablo ako prirodno idu zajedno, ali nikada ne spajaj tematski nepovezane stranice na općim zajednicama, servisima za kod, portalima ili pretraživačima samo zbog iste domene. Pojedinačne kartice i grupe podijeljenog prikaza bez zajedničke konkretne teme ostavi uredno u `ungrouped`.",
                        `4. Fokusirana granularnost i odmjerena hijerarhija (${depthSpec}): Jasno odvojene teme drži u zasebnim stablima kartica umjesto da ih spajaš u preširoka nadstabla. Svaki vršni \`group\` automatski stvara korijensku karticu „Virtuelna grana“ čiji su \`items\` čvorovi 1. nivoa: (a) ravnopravne kartice standardno drži ravno u \`items\` i nikada ne uzimaj proizvoljnu običnu karticu kao lažni korijen; (b) ugnijezdi u \`children\` stvarne web stranice samo kada je ona zaista sadržaj, pregledna stranica, izvorna objava ili direktni pokretač otvaranja (\`from\`) tih podstranica; (c) ugniježđene „Virtuelne podgrane“ (bez polja \`color\`, kako bi naslijedile boju nadređene grane) uvodi krajnje štedljivo, samo kada veliko stablo ima obiman i jasno izdvojen podskup koji bi ravno djelovao nepregledno — većini stabala nisu potrebne, a preostale kartice trebaju ostati ravno uz podgranu bez vještačkog dijeljenja.`,
                        "5. Prirodno i sažeto imenovanje: Imenuj konkretnu suštinu teme direktno u 2–6 riječi, bez napomena u zagradama ili meta-prefiksa; koristi bosanski jezik kao osnovu uz prirodno očuvanje izvornog pisanja i standardne upotrebe velikih i malih slova za vlastita imena, tehničke identifikatore, softver, proizvode, brendove i ustaljene stručne termine bez neprirodne fonetske prilagodbe ili doslovnog prevođenja; dodijeli vršnim virtuelnim granama jasno različite boje.",
                        "6. Cjelovito redanje: Nakon završenog grupisanja postavi najnovije vrijeme kreiranja (`openedAgo`) i najveći broj posjeta (`recentClicks`) kao najvažnije prioritetne kriterije redanja — uz dopunu `lastActive`, `active` i logičkog redoslijeda rada — kako bi poredao (a) vršna stabla kartica, (b) podgrane i srodne kartice unutar svakog stabla te (c) samostalne stavke u `ungrouped`.",
                    ].join("\n"),
                },
                tr: {
                    langDesc: "Turkish (Türkçe)",
                    depthBounded: "en fazla {n} dal düzeyini destekler",
                    depthUnlimited: "çok düzeyli dalları destekler (derinlik sınırı yok)",
                    build: (depthSpec) => [
                        "Bu tarayıcı sekmelerinin düzen konusunda son derece titiz sahibinin bakış açısını benimse ve sekmeleri gerçek çalışma akışına göre odaklanmış, hiyerarşisi ölçülü, kullanımı sezgisel sekme ağaçlarına dönüştür:",
                        "1. Gerçek Kullanım Amacını Çözümle: Her sekmenin hangi somut göreve, araştırma konusuna veya iş akışına hizmet ettiğini belirlemek için başlık, URL, `site`, içerik özeti (`excerpt`), gezinme bağlamı (`from`, `openedFrom`, `prevPage`, `split`), kapsayıcı ve yer imi durumu (`container`, `bookmarked`) ile yakın etkileşim sinyallerini (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) birlikte değerlendir.",
                        "2. Sınıflandırmadan Önce Doğrula: Mevcut üst verilerle bir sayfanın konusu, alan terimi, proje amacı ya da yüklenmemiş (`unloaded`) sekmenin bağlamı kesin olarak anlaşılamıyorsa yüzeydeki kelimelerden tahmin yürütme; karar vermeden önce sayfa ayrıntılarını çekmek veya açık kaynaklarda arama yapmak için araştırma adımını çağır.",
                        "3. Biçim veya Alan Adından Önce Asıl Konu: Dosya biçimine, medya türüne ya da belirsiz torba kategorilere göre değil, somut konuya veya işlevsel hedefe göre grupla; aynı özgül konuya hizmet eden farklı sitelerdeki ve farklı biçimlerdeki sekmeler tek ağaçta buluşmalıdır. Alan adını yalnızca ikincil bir ipucu olarak gör: somut konulara göre gruplama tamamlandıktan sonra tek amaçlı bir araç, çalışma alanı veya ürün konsoluna ait kalan sekmeler doğal bir bütün oluşturuyorsa bir ağaçta toplanabilir; ancak genel topluluk, kod barındırma, haber veya arama platformlarındaki birbiriyle ilgisiz sayfaları sırf aynı alan adını paylaşıyorlar diye asla birleştirme. Başka hiçbir sekmeyle somut konu paylaşmayan tekil sekmeleri veya bölünmüş görünüm gruplarını olduğu gibi `ungrouped` içinde bırak.",
                        `4. Odaklı Ayrıntı Düzeyi ve Ölçülü Hiyerarşi (${depthSpec}): Sınırları net biçimde ayrılan konuları geniş üst ağaçlarda eritmek yerine ayrı sekme ağaçları olarak tut. Her üst düzey \`group\` otomatik olarak kök “Sanal Dal” sekmesini oluşturur ve \`items\` bunun 1. düzey düğümleridir: (a) eş düzey sekmeleri varsayılan olarak \`items\` içinde düz biçimde yan yana tut; rastgele normal bir sekmeyi sahte kök yapıp eş sekmeleri altına alma; (b) yalnızca gerçek bir web sayfası alt sayfaların gerçekten içindekiler dizini, genel bakış merkezi, ana konusu veya doğrudan açılış kaynağı (\`from\`) olduğunda onları \`children\` altına yerleştir; (c) iç içe “Alt Sanal Dalları” (üst dalın rengini devralması için \`color\` belirtmeden) son derece tutumlu kullan: çoğu ağacın buna ihtiyacı yoktur; yalnızca büyük bir ağaçta düz bırakıldığında karmaşa yaratacak dolgun ve kendi içinde bütünlüklü bir alt küme varsa oluştur, kalan sekmeleri ise simetri uğruna yapay alt dallara bölmeden üst dalda düz biçimde bir arada tut.`,
                        "5. Doğal ve Özlü Adlandırma: Parantez içi açıklamalar veya üst-ön ekler kullanmadan doğrudan çekirdek konuyu 2–6 kelimeyle adlandır; Türkçeyi temel dil olarak kullanırken özel adların, teknik tanımlayıcıların, yazılım, ürün ve marka adlarının ve yerleşik alan terimlerinin özgün yazılışlarını ve standart büyük/küçük harf kullanımını zorlama okunuş uyarlamaları veya yapay bire bir çevirilere başvurmadan doğal biçimde koru; üst düzey sanal dallara kolay ayırt edilir renkler ata.",
                        "6. Bütüncül Sıralama: Gruplama tamamlandıktan sonra en yeni oluşturulma zamanını (`openedAgo`) ve en yüksek ziyaret sayısını (`recentClicks`) en öncelikli sıralama ölçütleri olarak esas al; bunları `lastActive`, `active` ve mantıksal iş akışı sırasıyla destekleyerek (a) üst düzey sekme ağaçlarının kendi arasındaki sırasını, (b) her ağaç içindeki alt dalların ve kardeş sekmelerin sırasını ve (c) `ungrouped` içindeki bağımsız öğelerin sırasını tutarlı biçimde düzenle.",
                    ].join("\n"),
                },
                el: {
                    langDesc: "Greek (Ελληνικά)",
                    depthBounded: "υποστήριξη έως {n} επιπέδων κλάδων",
                    depthUnlimited: "υποστήριξη κλάδων πολλαπλών επιπέδων (χωρίς όριο βάθους)",
                    build: (depthSpec) => [
                        "Υιοθέτησε τη ματιά του σχολαστικού κατόχου αυτών των καρτελών περιήγησης, που θέλει απόλυτη τάξη, και οργάνωσέ τες σύμφωνα με την πραγματική ροή εργασίας σε εστιασμένα, λιτά στην ιεραρχία και εύχρηστα δέντρα καρτελών:",
                        "1. Κατανόηση πραγματικής πρόθεσης: Συνδύασε τίτλο, URL, `site`, απόσπασμα περιεχομένου (`excerpt`), ιστορικό προέλευσης (`from`, `openedFrom`, `prevPage`, `split`), κατάσταση περιέκτη και σελιδοδείκτη (`container`, `bookmarked`) καθώς και σήματα δραστηριότητας (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), για να εντοπίσεις σε ποια συγκεκριμένη εργασία, έρευνα ή διαδικασία εξυπηρετεί κάθε καρτέλα.",
                        "2. Επαλήθευση πριν από την ταξινόμηση: Όταν τα υπάρχοντα μεταδεδομένα δεν αρκούν για να προσδιοριστεί με βεβαιότητα το θέμα μιας σελίδας, ένας ειδικός όρος, ο σκοπός ενός έργου ή το περιεχόμενο μιας μη φορτωμένης καρτέλας (`unloaded`), μην εικάζεις ποτέ από επιφανειακές λέξεις — κάλεσε πρώτα το βήμα διερεύνησης για ανάκτηση στοιχείων σελίδας ή αναζήτηση σε δημόσιες πηγές.",
                        "3. Ουσιαστικό θέμα πάνω από μορφή ή τομέα: Ομαδοποίησε με βάση το συγκεκριμένο αντικείμενο ή τον πρακτικό στόχο, ποτέ με βάση τη μορφή αρχείου, το μέσο περιεχομένου ή αόριστες γενικές κατηγορίες· καρτέλες από διαφορετικούς ιστοτόπους ή μορφές που υπηρετούν το ίδιο συγκεκριμένο θέμα ανήκουν στο ίδιο δέντρο. Αντιμετώπισε το domain μόνο ως δευτερεύουσα ένδειξη: αφού ολοκληρωθεί η ομαδοποίηση ανά συγκεκριμένο θέμα, τυχόν εναπομείνασες καρτέλες ενός εξειδικευμένου εργαλείου, χώρου εργασίας ή κονσόλας προϊόντος μπορούν να αποτελέσουν δέντρο αν συνδέονται φυσικά, αλλά ποτέ μην ενώνεις άσχετες θεματικά σελίδες σε γενικές κοινότητες, πλατφόρμες κώδικα, ειδησεογραφικά μέσα ή μηχανές αναζήτησης μόνο επειδή μοιράζονται το ίδιο domain. Άφησε στο `ungrouped` μεμονωμένες καρτέλες ή ομάδες διαιρεμένης προβολής χωρίς κοινό συγκεκριμένο θέμα.",
                        `4. Εστιασμένη ανάλυση & μετρημένη ιεραρχία (${depthSpec}): Κράτησε τα σαφώς διακριτά θέματα σε ξεχωριστά δέντρα καρτελών αντί να τα συγχωνεύεις σε πλατιά υπερ-δέντρα. Κάθε ανώτερο \`group\` δημιουργεί αυτόματα μια ριζική καρτέλα «Εικονικού κλάδου» της οποίας τα \`items\` είναι κόμβοι επιπέδου 1: (α) κράτησε από προεπιλογή τις ισότιμες καρτέλες επίπεδα στο \`items\`, χωρίς να μετατρέπεις αυθαίρετα μια απλή καρτέλα σε ψευδο-ρίζα· (β) εμφώλευσε στο \`children\` μιας πραγματικής ιστοσελίδας μόνο όταν αυτή αποτελεί πράγματι ευρετήριο, κεντρική επισκόπηση, αρχικό νήμα ή άμεση πηγή ανοίγματος (\`from\`) αυτών των υποσελίδων· (γ) δημιούργησε «Εικονικούς υποκλάδους» (χωρίς \`color\`, ώστε να κληρονομούν το χρώμα του γονικού κλάδου) με μεγάλη φειδώ, μόνο όταν ένα μεγάλο δέντρο περιέχει μια εκτενή, αυτοτελή υποενότητα που διαφορετικά θα φαινόταν ακατάστατη — τα περισσότερα δέντρα δεν τους χρειάζονται, ενώ οι υπόλοιπες καρτέλες πρέπει να συνυπάρχουν επίπεδα δίπλα στον υποκλάδο χωρίς τεχνητό κατακερματισμό.`,
                        "5. Φυσική, περιεκτική ονοματοδοσία: Ονόμασε απευθείας τον πυρήνα του θέματος σε 2–6 λέξεις χωρίς επεξηγήσεις σε παρενθέσεις ή μετα-προθέματα· χρησιμοποίησε τα ελληνικά ως γλώσσα βάσης διατηρώντας φυσικά την πρωτότυπη γραφή και την κανονική χρήση κεφαλαίων-πεζών για κύρια ονόματα, τεχνικά αναγνωριστικά, λογισμικό, προϊόντα, επωνυμίες και καθιερωμένους όρους του πεδίου χωρίς αμήχανες μεταγραφές ή βεβιασμένες κατά λέξη μεταφράσεις· απόδωσε ευδιάκριτα χρώματα στους ανώτερους εικονικούς κλάδους.",
                        "6. Συνολική ταξινόμηση: Μετά την ολοκλήρωση της ομαδοποίησης, θέσε ως κορυφαία κριτήρια προτεραιότητας τον πιο πρόσφατο χρόνο δημιουργίας (`openedAgo`) και τον μεγαλύτερο αριθμό επισκέψεων (`recentClicks`) — συμπληρωμένα από τα `lastActive`, `active` και τη λογική ροή της εργασίας — για να ταξινομήσεις αρμονικά (α) τα ανώτερα δέντρα καρτελών μεταξύ τους, (β) τους υποκλάδους και τις ομότιμες καρτέλες μέσα σε κάθε δέντρο και (γ) τα ανεξάρτητα στοιχεία στο `ungrouped`.",
                    ].join("\n"),
                },
                ca: {
                    langDesc: "Catalan (Català)",
                    depthBounded: "admet fins a {n} nivells de branques",
                    depthUnlimited: "admet branques multinivell (sense límit de profunditat)",
                    build: (depthSpec) => [
                        "Adopta la mirada del propietari meticulós d’aquestes pestanyes, exigent amb l’ordre del seu espai de treball, i estructura-les segons el context real d’ús en arbres de pestanyes enfocats, sobris en jerarquia i intuïtius:",
                        "1. Deduir la intenció real: Combina el títol, l’URL, `site`, l’extracte (`excerpt`), el fil de navegació (`from`, `openedFrom`, `prevPage`, `split`), l’estat de contenidor i adreça d’interès (`container`, `bookmarked`) i els senyals d’activitat (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) per identificar quina tasca concreta, recerca o flux de treball serveix cada pestanya.",
                        "2. Verificar abans de classificar: Quan les metadades disponibles no permetin confirmar amb seguretat el tema d’una pàgina, un terme especialitzat, la finalitat d’un projecte o el sentit d’una pestanya no carregada (`unloaded`), no ho endevinis mai per paraules superficials: activa primer el pas d’investigació per consultar la pàgina o cercar fonts públiques.",
                        "3. Tema substantiu per damunt del format o domini: Agrupa per assumpte concret o objectiu pràctic, mai per format de fitxer, mitjà de contingut ni categories calaix de sastre; les pestanyes de llocs o formats diferents dedicades al mateix tema específic han d’anar al mateix arbre. Tracta el domini només com un indici secundari: un cop agrupats els temes concrets, les pestanyes restants d’una mateixa eina especialitzada, espai de treball o consola de producte poden formar un arbre si tenen cohesió real, però no fusionis mai pàgines sense relació temàtica en comunitats generalistes, plataformes de codi, mitjans o cercadors només per compartir domini. Deixa a `ungrouped` les pestanyes soltes o vistes dividides sense cap tema concret en comú amb altres.",
                        `4. Granularitat precisa i jerarquia continguda (${depthSpec}): Mantén els temes ben delimitats en arbres independents en lloc de barrejar-los en macroarbres difusos. Cada \`group\` superior crea automàticament una pestanya arrel de «Branca virtual» amb \`items\` com a nodes de nivell 1: (a) mantén per defecte les pestanyes equivalents en pla dins d’\`items\`, sense prendre mai una pestanya normal arbitrària com a falsa arrel; (b) imbrica sota una pàgina web real (\`children\`) únicament quan sigui de debò l’índex, la pàgina resum, el fil principal o l’origen directe d’obertura (\`from\`) d’aquelles subpàgines; (c) utilitza «Subbranques virtuals» (ometent \`color\` per heretar el color de la branca mare) amb molta mesura, només quan un arbre gran contingui un subbloc dens i ben definit que en pla resultaria confús — la majoria d’arbres no en necessiten, i la resta de pestanyes han de conviure en pla sense subdivisions artificials.`,
                        "5. Denominació natural i concisa: Anomena directament el nucli del tema en 2–6 paraules, sense notes entre parèntesis ni prefixos meta; empra el català com a llengua base conservant amb naturalitat la grafia original i les majúscules canòniques de noms propis, identificadors tècnics, programari, productes, marques i terminologia especialitzada consolidada, sense adaptacions forçades ni traduccions literals antinaturals; assigna colors clarament diferenciats a les branques virtuals superiors.",
                        "6. Ordenació global coherent: Un cop completada l’agrupació, prioritza la creació més recent (`openedAgo`) i el nombre més alt de visites (`recentClicks`) com a criteris principals d’ordenació — complementats per `lastActive`, `active` i la progressió lògica de la feina — per ordenar (a) els arbres de pestanyes superiors, (b) les subbranques i pestanyes germanes dins de cada arbre i (c) els elements independents a `ungrouped`.",
                    ].join("\n"),
                },
                da: {
                    langDesc: "Danish (Dansk)",
                    depthBounded: "understøtter op til {n} grenniveauer",
                    depthUnlimited: "understøtter grene i flere niveauer (ubegrænset dybde)",
                    build: (depthSpec) => [
                        "Sæt dig i stedet for en omhyggelig og ordensbevidst ejer af disse browserfaner, og organiser dem efter det reelle arbejdsmønster i fokuserede, beherskede og intuitive fanetræer:",
                        "1. Aflæs det reelle formål: Sammenhold titel, URL, `site`, tekstuddrag (`excerpt`), navigationsspor (`from`, `openedFrom`, `prevPage`, `split`), container- og bogmærkestatus (`container`, `bookmarked`) samt aktivitetssignaler (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) for at fastslå, hvilken konkret opgave, undersøgelse eller arbejdsgang hver fane tjener.",
                        "2. Undersøg før du klassificerer: Hvis eksisterende metadata ikke gør det muligt med sikkerhed at afgøre en sides emne, et fagudtryk, et projekts formål eller indholdet af en uindlæst fane (`unloaded`), må du aldrig gætte ud fra overfladiske ord — kald først undersøgelsestrinnet for at hente sidedetaljer eller søge i offentlige kilder.",
                        "3. Konkret emne frem for format eller domæne: Gruppér efter det reelle emne eller praktiske mål, aldrig efter filformat, medietype eller vage opsamlingskategorier; faner på tværs af websteder og formater, der tjener samme specifikke emne, hører hjemme i ét træ. Brug kun domænet som et sekundært fingerpeg: når konkrete emner er samlet, kan resterende faner fra ét dedikeret værktøj, arbejdsområde eller produktpanel danne et træ, hvis de naturligt hører sammen, men slå aldrig urelaterede sider på brede community-, kode-, nyheds- eller søgeplatforme sammen blot på grund af fælles domæne. Lad enkeltstående faner eller opdelte visninger uden fælles konkret emne blive i `ungrouped`.",
                        `4. Skarp afgrænsning & afmålt hierarki (${depthSpec}): Hold tydeligt adskilte emner i hver sit fanetræ frem for at smelte dem sammen til brede supertræer. Hver øverste \`group\` opretter automatisk en rod-fane som »Virtuel gren«, hvor \`items\` er niveau 1-knuder: (a) hold som udgangspunkt sideordnede faner fladt i \`items\` — brug aldrig en tilfældig almindelig fane som falsk rod; (b) indlejr kun under en rigtig webside (\`children\`), når siden reelt er indholdsfortegnelse, oversigtsside, hovedtråd eller direkte åbningskilde (\`from\`) for disse undersider; (c) brug indlejrede »Virtuelle undergrene« (uden \`color\`, så forældregrenens farve arves) yderst sparsomt og kun når et stort træ rummer en væsentlig, velafgrænset underklynge, der ellers ville virke rodet — de fleste træer behøver ingen, og øvrige faner skal blive liggende fladt ved siden af undergrenen uden kunstig opdeling.`,
                        "5. Naturlig og præcis navngivning: Navngiv kernen i emnet direkte på 2–6 ord uden parentesbemærkninger eller meta-præfikser; brug dansk som sproglig base, mens du naturligt bevarer original stavemåde og korrekt brug af store/små bogstaver for egennavne, tekniske identifikatorer, software, produkter, brands og etablerede fagtermer uden klodsede fordanskninger eller tvungne ordrette oversættelser; tildel de øverste virtuelle grene tydeligt adskilte farver.",
                        "6. Helhedsorienteret rækkefølge: Når grupperingen er på plads, skal nyeste oprettelsestidspunkt (`openedAgo`) og højeste antal besøg (`recentClicks`) vægtes som de vigtigste sorteringskriterier — suppleret af `lastActive`, `active` og den logiske arbejdsgang — til at ordne (a) de øverste fanetræer indbyrdes, (b) undergrene og søskendefaner i hvert træ samt (c) enkeltstående elementer i `ungrouped`.",
                    ].join("\n"),
                },
                "sv-SE": {
                    langDesc: "Swedish (Svenska)",
                    depthBounded: "stöder upp till {n} grennivåer",
                    depthUnlimited: "stöder flernivågrenar (obegränsat djup)",
                    build: (depthSpec) => [
                        "Utgå från perspektivet hos en noggrann och ordningsmedveten ägare av dessa webbläsarflikar, och strukturera dem efter verkliga arbetsflöden till fokuserade, återhållsamma och lättanvända flikträd:",
                        "1. Tyd den verkliga avsikten: Växla samman titel, URL, `site`, textutdrag (`excerpt`), navigeringskedja (`from`, `openedFrom`, `prevPage`, `split`), behållar- och bokmärkesstatus (`container`, `bookmarked`) samt aktivitetssignaler (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) för att avgöra vilken konkret uppgift, efterforskning eller arbetsprocess varje flik tillhör.",
                        "2. Kontrollera innan du klassificerar: När befintliga metadata inte räcker för att säkert fastställa en sidas ämne, en fackterm, ett projekts syfte eller sammanhanget för en oladdad flik (`unloaded`), gissa aldrig utifrån ytliga ord — anropa först undersökningssteget för att hämta siddetaljer eller söka i öppna källor.",
                        "3. Sakämne före format och domän: Gruppera efter konkret ämne eller praktiskt mål, aldrig efter filformat, medietyp eller svepande restkategorier; flikar från olika webbplatser och i olika format som rör samma specifika ämne hör hemma i samma träd. Behandla domänen enbart som en sekundär ledtråd: när konkreta ämnen har grupperats kan kvarvarande flikar i ett dedikerat verktyg, en arbetsyta eller en produktkonsol bilda ett träd om de naturligt hör ihop, men slå aldrig ihop orelaterade sidor på breda community-, kod-, nyhets- eller sökplattformar bara för att de delar domän. Lämna fristående flikar och grupper i delad vy utan gemensamt konkret ämne i `ungrouped`.",
                        `4. Skarp avgränsning & återhållsam hierarki (${depthSpec}): Håll tydligt skilda ämnen i separata flikträd i stället för att slå samman dem till spretiga superträd. Varje översta \`group\` skapar automatiskt en rotflik för ”Virtuell gren” där \`items\` utgör nivå 1-noder: (a) behåll som standard jämbördiga flikar platt i \`items\` — använd aldrig en godtycklig vanlig flik som falsk rot; (b) kapsla under en riktig webbsida (\`children\`) endast när den faktiskt är innehållsförteckning, översiktssida, huvudtråd eller direkt öppningskälla (\`from\`) för dessa undersidor; (c) skapa kapslade ”Virtuella undergrenar” (utan \`color\`, så att föräldragrenens färg ärvs) mycket återhållsamt, enbart när ett stort träd rymmer ett tydligt, omfattande delkluster som annars skulle bli rörigt — de flesta träd behöver inga, och övriga flikar ska ligga kvar platt bredvid undergrenen utan konstlad uppdelning.`,
                        "5. Naturlig, koncis namngivning: Namnge kärnämnet rakt på sak med 2–6 ord utan parenteser eller meta-prefix; använd svenska som basspråk och behåll naturligt originalskrivning samt korrekt skiftläge för egennamn, tekniska identifierare, programvara, produkter, varumärken och etablerade fackuttryck utan krystade försvenskningar eller tvungna direktöversättningar; tilldela väl urskiljbara färger till de översta virtuella grenarna.",
                        "6. Helhetsmässig sortering: Efter grupperingen ska nyaste skapandetid (`openedAgo`) och högsta besöksantal (`recentClicks`) prioriteras som de viktigaste sorteringskriterierna — kompletterade med `lastActive`, `active` och arbetsflödets logiska ordning — för att ordna (a) flikträden sinsemellan, (b) undergrenar och syskonflikar inom varje träd samt (c) fristående poster i `ungrouped`.",
                    ].join("\n"),
                },
                nb: {
                    langDesc: "Norwegian Bokmål (Norsk bokmål)",
                    depthBounded: "støtter opptil {n} grennivåer",
                    depthUnlimited: "støtter grener på flere nivåer (ubegrenset dybde)",
                    build: (depthSpec) => [
                        "Sett deg inn i perspektivet til en nøye og ordensbevisst eier av disse nettleserfanene, og strukturer dem etter reell arbeidsflyt i fokuserte, nøkterne og intuitive fanetrær:",
                        "1. Forstå den egentlige hensikten: Sammenhold tittel, URL, `site`, tekstutdrag (`excerpt`), navigasjonsspor (`from`, `openedFrom`, `prevPage`, `split`), beholder- og bokmerkestatus (`container`, `bookmarked`) samt aktivitetssignaler (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) for å fastslå hvilken konkret oppgave, undersøkelse eller arbeidsprosess hver fane tjener.",
                        "2. Undersøk før du klassifiserer: Når eksisterende metadata ikke er nok til å fastslå en sides tema, et faguttrykk, et prosjekts formål eller innholdet i en uinnlastet fane (`unloaded`) med sikkerhet, må du aldri gjette ut fra overflatiske ord — bruk undersøkelsessteget først for å hente sidedetaljer eller søke i åpne kilder.",
                        "3. Konkret tema fremfor format eller domene: Grupper etter faktisk fagtema eller praktisk mål, aldri etter filformat, medietype eller vage samlekategorier; faner på tvers av nettsteder og formater som tjener samme spesifikke tema, hører hjemme i ett tre. Bruk domenet kun som et sekundært hint: etter at konkrete temaer er samlet, kan gjenværende faner i ett dedikert verktøy, arbeidsområde eller produktpanel danne et tre dersom de naturlig hører sammen, men slå aldri sammen urelaterte sider på brede fellesskaps-, kode-, nyhets- eller søkeplattformer bare fordi de deler domene. La frittstående faner og grupper i delt visning uten felles konkret tema ligge i `ungrouped`.",
                        `4. Presis avgrensning & nøktern hierarki (${depthSpec}): Hold tydelig adskilte temaer i egne fanetrær i stedet for å slå dem sammen til vide supertrær. Hver øverste \`group\` oppretter automatisk en rotfane for «Virtuell gren» der \`items\` er nivå 1-noder: (a) behold som standard sideordnede faner flatt i \`items\` — bruk aldri en tilfeldig vanlig fane som falsk rot; (b) nøst under en faktisk nettside (\`children\`) kun når den reelt er innholdsfortegnelse, oversiktsside, hovedtråd eller direkte åpningskilde (\`from\`) for undersidene; (c) opprett «Virtuelle undergrener» (uten \`color\`, slik at foreldregrenens farge arves) svært sparsomt, bare når et stort tre har en omfattende og tydelig avgrenset underklynge som ellers ville virket rotete — de fleste trær trenger ingen, og øvrige faner skal ligge flatt ved siden av undergrenen uten kunstig oppdeling.`,
                        "5. Naturlig og konsis navngiving: Navngi kjernetemaet direkte med 2–6 ord uten parenteser eller meta-prefikser; bruk norsk bokmål som grunnspråk mens du naturlig beholder original skrivemåte og riktig bruk av store/små bokstaver for egennavn, tekniske identifikatorer, programvare, produkter, merkevarer og etablerte fagtermer uten kunstig fornorsking eller tvungne ordrette oversettelser; gi de øverste virtuelle grenene tydelig adskilte farger.",
                        "6. Helhetlig rekkefølge: Etter grupperingen skal nyeste opprettelsestidspunkt (`openedAgo`) og høyeste antall besøk (`recentClicks`) prioriteres som de viktigste sorteringskriteriene — supplert med `lastActive`, `active` og naturlig arbeidsrekkefølge — for å ordne (a) fanetrærne på toppnivå, (b) undergrener og søskenfaner i hvert tre og (c) enkeltstående elementer i `ungrouped`.",
                    ].join("\n"),
                },
                "nn-NO": {
                    langDesc: "Norwegian Nynorsk (Norsk nynorsk)",
                    depthBounded: "støttar opptil {n} greinnivå",
                    depthUnlimited: "støttar greiner på fleire nivå (uavgrensa djupn)",
                    build: (depthSpec) => [
                        "Set deg inn i synsvinkelen til ein nøyen og ordensmedviten eigar av desse nettlesarfanene, og organiser dei etter den faktiske arbeidsflyten i fokuserte, nøkterne og lettbrukte fanetre:",
                        "1. Tolke det verkelege føremålet: Hald saman tittel, URL, `site`, tekstutdrag (`excerpt`), navigasjonslinje (`from`, `openedFrom`, `prevPage`, `split`), behaldar- og bokmerkestatus (`container`, `bookmarked`) og aktivitetssignal (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) for å finne ut kva konkret oppgåve, undersøking eller arbeidsprosess kvar fane høyrer til.",
                        "2. Undersøk før du grupperer: Når metadata som ligg føre ikkje er nok til å slå fast emnet for ei side, eit fagomgrep, føremålet med eit prosjekt eller innhaldet i ei uinnlasta fane (`unloaded`), skal du aldri gisse ut frå einskilde ord på overflata — kall først undersøkingssteget for å hente sidedetaljar eller søkje i opne kjelder.",
                        "3. Konkret emne framfor format eller domene: Grupper etter det reelle saksemnet eller det praktiske målet, aldri etter filformat, medietype eller uklare samlekategoriar; faner frå ulike nettstader og i ulike format som gjeld det same konkrete emnet, høyrer heime i eitt og same tre. Bruk domenet berre som eit sekundært spor: når konkrete emne er samla, kan attståande faner i eitt særskilt verktøy, arbeidsområde eller produktpanel danne eit tre dersom dei naturleg høyrer i hop, men slå aldri saman urelaterte sider på breie fellesskaps-, kode-, nyheits- eller søkjeplattformer berre fordi dei deler domene. Lat frittståande faner og grupper i delt vising utan felles konkret emne liggje i `ungrouped`.",
                        `4. Skarp avgrensing & måtehalden struktur (${depthSpec}): Hald tydeleg skilde emne i eigne fanetre i staden for å slå dei saman til vidfemnande supertre. Kvar øvste \`group\` lagar automatisk ei rotfane som «Virtuell grein» der \`items\` er nodar på nivå 1: (a) hald som standard jamstilte faner flatt i \`items\` — bruk aldri ei tilfeldig vanleg fane som falsk rot; (b) legg under ei faktisk nettside (\`children\`) berre når ho reelt er innhaldsliste, oversynsside, hovudtråd eller direkte opningskjelde (\`from\`) for undersidene; (c) lag «Virtuelle undergreiner» (utan \`color\`, slik at fargen frå foreldregreina vert arva) svært varsamt, berre når eit stort tre inneheld ei omfattande og klårt avgrensa underklyngje som elles ville verke uoversiktleg — dei fleste tre treng det ikkje, og dei andre fanene skal liggje flatt ved sida av undergreina utan kunstig oppdeling.`,
                        "5. Naturleg og konsis namngjeving: Namngje kjerneemnet direkte med 2–6 ord utan parentesar eller meta-prefiks; bruk norsk nynorsk som grunnspråk medan du naturleg tek vare på original skrivemåte og rett bruk av store og små bokstavar for eigennamn, tekniske identifikatorar, programvare, produkt, merkevarer og innarbeidde faguttrykk utan kunstig omskriving eller tvungne ordrette omsetjingar; tildel tydeleg ulike fargar til dei øvste virtuelle greinene.",
                        "6. Heilskapleg rekkjefølgje: Etter grupperinga skal nyaste opprettingstidspunkt (`openedAgo`) og høgaste tal på besøk (`recentClicks`) prioriterast som dei viktigaste sorteringskriteria — supplerte med `lastActive`, `active` og logisk arbeidsgang — for å ordne (a) fanetrea på toppnivå, (b) undergreiner og syskenfaner i kvart tre og (c) frittståande element i `ungrouped`.",
                    ].join("\n"),
                },
                is: {
                    langDesc: "Icelandic (Íslenska)",
                    depthBounded: "styður allt að {n} greinarþrep",
                    depthUnlimited: "styður margþrepa greinar (ótakmörkuð dýpt)",
                    build: (depthSpec) => [
                        "Settu þig í spor vandvirks eiganda þessara vafraflipa sem gerir miklar kröfur um skipulag, og raðaðu þeim samkvæmt raunverulegu vinnusamhengi í markviss, hófstillt og þægileg flipatré:",
                        "1. Greindu raunverulegan tilgang: Samþættu titil, slóð (URL), `site`, efnisútdrátt (`excerpt`), vafraferil (`from`, `openedFrom`, `prevPage`, `split`), stöðu gáms og bókamerkis (`container`, `bookmarked`) ásamt virknimerkjum (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) til að ákvarða hvaða tiltekna verkefni, rannsókn eða vinnuferli hver flipi þjónar.",
                        "2. Sannreyndu áður en þú flokkar: Ef tiltæk lýsigögn duga ekki til að skera úr um viðfangsefni síðu, fagorð, hlutverk verkefnis eða samhengi óhlaðins flipa (`unloaded`) af öryggi skaltu aldrei giska út frá yfirborðsorðum — kallaðu fyrst á rannsóknarskrefið til að sækja upplýsingar af síðunni eða leita í opinberum heimildum.",
                        "3. Efnislegt viðfangsefni framar sniði eða léni: Flokkaðu eftir raunverulegu yrkisefni eða hagnýtu markmiði, aldrei eftir skráarsniði, miðlunarformi eða óljósum safnflokkum; flipar af ólíkum vefsvæðum og í ólíku sniði sem snúa að sama afmarkaða viðfangsefninu eiga heima í sama tré. Líttu á lén eingöngu sem aukavísbendingu: þegar búið er að flokka eftir tilteknum viðfangsefnum mega eftirstandandi flipar í einu sérhæfðu verkfæri, vinnusvæði eða stjórnborði mynda tré ef þeir hanga eðlilega saman, en sameinaðu aldrei óskyldar síður á almennum samfélags-, kóðahýsingar-, frétta- eða leitarvefjum eingöngu vegna sama léns. Skildu staka flipa og hópa í skiptri sýn án sameiginlegs viðfangsefnis eftir í `ungrouped`.",
                        `4. Skýr afmörkun og hófstillt stigveldi (${depthSpec}): Haltu skýrt aðgreindum viðfangsefnum í aðskildum flipatrjám í stað þess að renna þeim saman í víðfeðm yfirtré. Hver efsti \`group\` býr sjálfkrafa til rótarflipa fyrir „Sýndargrein“ þar sem \`items\` eru hnútar á 1. þrepi: (a) hafðu jafnsetta flipa sjálfgefið flata í \`items\` og notaðu aldrei handahófskenndan venjulegan flipa sem gervirót; (b) faldaðu aðeins undir raunverulega vefsíðu (\`children\`) þegar hún er í raun efnisyfirlit, yfirlitssíða, upphafsþráður eða beinn opnunaruppruni (\`from\`) þeirra undirsíðna; (c) búðu til „Undirsýndargreinar“ (án \`color\`, svo þær erfi lit foreldrisgreinar) af mikilli sparsemi, eingöngu þegar stórt tré inniheldur umfangsmikinn og skýrt afmarkaðan undirklasa sem annars yrði óreiðukenndur — flest tré þurfa þær ekki og aðrir flipar eiga að liggja flatir við hlið undirgreinarinnar án tilbúinnar skiptingar.`,
                        "5. Eðlileg og hnitmiðuð nafngift: Nefndu kjarna viðfangsefnisins beint í 2–6 orðum án svigaskýringa eða lýsiforskeyta; notaðu íslensku sem grunnmál en haltu eðlilega upprunalegri stafsetningu og hefðbundinni há- og lágstafanotkun á sérnöfnum, tæknilegum auðkennum, hugbúnaði, vörum, vörumerkjum og rótgrónum fagorðum án stirðrar hljóðritunar eða þvingaðra bókstafsþýðinga; úthlutaðu vel aðgreinanlegum litum á efstu sýndargreinar.",
                        "6. Heildstæð röðun: Að lokinni flokkun skaltu láta nýjasta stofntíma (`openedAgo`) og hæsta fjölda heimsókna (`recentClicks`) ganga fyrir sem mikilvægustu röðunarviðmiðin — studd af `lastActive`, `active` og rökréttri framvindu vinnunnar — til að raða (a) efstu flipatrjám innbyrðis, (b) undirgreinum og systkinaflipum innan hvers trés og (c) stökum liðum í `ungrouped`.",
                    ].join("\n"),
                },
                fi: {
                    langDesc: "Finnish (Suomi)",
                    depthBounded: "tukee enintään {n} haarautumistasoa",
                    depthUnlimited: "tukee monitasoisia haaroja (rajoittamaton syvyys)",
                    build: (depthSpec) => [
                        "Asetu näiden selainvälilehtien huolellisen, järjestystä arvostavan omistajan asemaan ja jäsennä ne todellisen työskentelykontekstin mukaisesti selkeiksi, hierarkialtaan hillityiksi ja luontevasti käytettäviksi välilehtipuiksi:",
                        "1. Tunnista todellinen käyttötarkoitus: Yhdistä otsikko, URL, `site`, sisältöote (`excerpt`), selauspolku (`from`, `openedFrom`, `prevPage`, `split`), eristystilan ja kirjanmerkin tila (`container`, `bookmarked`) sekä aktiivisuussignaalit (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) selvittääksesi, mitä konkreettista tehtävää, selvitystä tai työnkulkua kukin välilehti palvelee.",
                        "2. Tarkista ennen luokittelua: Jos sivun aihetta, erikoistermiä, projektin tarkoitusta tai lataamattoman välilehden (`unloaded`) sisältöä ei voi päätellä varmasti olemassa olevista metatiedoista, älä koskaan arvaa pintapuolisten sanojen perusteella — kutsu ensin selvitysvaihetta hakeaksesi sivun tiedot tai etsiäksesi julkisista lähteistä.",
                        "3. Varsinainen aihe ennen muotoa tai verkkotunnusta: Ryhmittele konkreettisen aiheen tai käytännön tavoitteen mukaan, älä koskaan tiedostomuodon, mediatyypin tai epämääräisten kaatoluokkien perusteella; eri sivustoilta ja eri muodoista peräisin olevat samaa täsmällistä aihetta palvelevat välilehdet kuuluvat samaan puuhun. Käsittele verkkotunnusta vain toissijaisena vihjeenä: kun konkreettiset aiheet on koottu, yhden erikoistyökalun, työtilan tai tuotteen hallintanäkymän jäljelle jääneet välilehdet voivat muodostaa puun jos ne kuuluvat luontevasti yhteen, mutta älä koskaan yhdistä yleisten yhteisö-, koodi-, uutis- tai hakualustojen toisiinsa liittymättömiä sivuja pelkän yhteisen verkkotunnuksen vuoksi. Jätä yksittäiset välilehdet ja jaetun näkymän ryhmät, joilla ei ole yhteistä konkreettista aihetta muiden kanssa, siististi `ungrouped`-listaan.",
                        `4. Tarkka rajaus ja hillitty hierarkia (${depthSpec}): Pidä selvästi erilliset aiheet omina välilehtipuinaan sen sijaan, että sulauttaisit ne laajoiksi yläpuiksi. Jokainen ylimmän tason \`group\` luo automaattisesti juureksi ”Virtuaalihaara”-välilehden, jonka \`items\` ovat tason 1 solmuja: (a) pidä samanarvoiset välilehdet oletuksena rinnakkain \`items\`-listassa — älä koskaan tee satunnaisesta tavallisesta välilehdestä keinotekoista juurta; (b) sijoita todellisen verkkosivun \`children\`-alipuuhun vain silloin, kun kyseinen sivu on aidosti sisällysluettelo, koontisivu, ketjun aloitus tai suora avaaja (\`from\`) näille alasivuille; (c) käytä sisäkkäisiä ”Virtuaalisia alahaaroja” (ilman \`color\`-kenttää, jolloin ne perivät ylähaaran värin) erittäin säästeliäästi vain silloin, kun suuressa puussa on laaja ja selvärajainen alaryhmä, joka olisi litteänä sekava — useimmat puut eivät tarvitse niitä, ja muiden välilehtien tulee jäädä litteästi alahaaran rinnalle ilman väkinäistä pilkkomista.`,
                        "5. Luonteva ja ytimekäs nimeäminen: Nimeä ydinteema suoraan 2–6 sanalla ilman sulkuhuomautuksia tai meta-etuliitteitä; käytä suomea pohjakielenä säilyttäen luontevasti erisnimien, teknisten tunnisteiden, ohjelmistojen, tuotteiden, brändien ja vakiintuneen ammattisanaston alkuperäinen kirjoitusasu ja kirjainkoko ilman kömpelöitä väännöksiä tai väkinäisiä sanasanaisia käännöksiä; anna ylimmän tason virtuaalihaaroille selvästi erottuvat värit.",
                        "6. Kokonaisvaltainen järjestys: Aseta ryhmittelyn jälkeen uusin luontiaika (`openedAgo`) ja suurin käyntimäärä (`recentClicks`) tärkeimmiksi ensisijaisiksi järjestämiskriteereiksi — täydennettyinä `lastActive`- ja `active`-signaaleilla sekä työnkulun loogisella etenemisellä — järjestääksesi johdonmukaisesti (a) ylimmän tason välilehtipuut, (b) kunkin puun sisäiset alahaarat ja sisarusvälilehdet sekä (c) `ungrouped`-listan itsenäiset kohteet.",
                    ].join("\n"),
                },
                et: {
                    langDesc: "Estonian (Eesti)",
                    depthBounded: "toetab kuni {n} harutaset",
                    depthUnlimited: "toetab mitmetasemelisi harusid (piiramatu sügavus)",
                    build: (depthSpec) => [
                        "Võta nende brauserikaartide põhjaliku ja korda armastava omaniku vaatenurk ning korrasta need tegeliku töökonteksti järgi fookustatud, vaoshoitud hierarhiaga ja käepärasteks kaardipuudeks:",
                        "1. Tuvasta tegelik kasutusotstarve: Seo lehe pealkiri, URL, `site`, sisulõik (`excerpt`), sirvimisahel (`from`, `openedFrom`, `prevPage`, `split`), konteineri ja järjehoidja olek (`container`, `bookmarked`) ning aktiivsussignaalid (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), et teha kindlaks, millist konkreetset ülesannet, uurimisteemat või töövoogu iga kaart teenib.",
                        "2. Kontrolli enne liigitamist: Kui olemasolevate metaandmete põhjal ei saa kindlalt määrata lehe teemat, erialaterminit, projekti olemust või laadimata kaardi (`unloaded`) sisu, ära kunagi oleta pealiskaudsete sõnade järgi — käivita esmalt uurimissamm lehe üksikasjade pärimiseks või avalikest allikatest otsimiseks.",
                        "3. Sisuline teema vormingust ja domeenist ettepoole: Rühmita konkreetse teema või praktilise eesmärgi järgi, mitte kunagi failivormingu, meediatüübi ega ähmaste kogumiskategooriate kaupa; eri saitidelt ja eri vormingutes kaardid, mis teenivad sama konkreetset teemat, kuuluvad ühte puusse. Käsitle domeeni vaid teisejärgulise vihjena: pärast konkreetsete teemade koondamist võivad ühe kindla tööriista, tööruumi või tootekonsooli ülejäänud kaardid moodustada puu, kui need kuuluvad loomulikult kokku, ent ära kunagi ühenda üldiste kogukonna-, koodimajutus-, uudise- või otsinguplatvormide seosetuid lehti pelgalt sama domeeni tõttu. Teiste kaartidega ühist konkreetset teemat mitteomavad üksikkaardid ja poolitatud vaate rühmad jäta puhtalt `ungrouped` alla.",
                        `4. Täpne detailsus ja vaoshoitud hierarhia (${depthSpec}): Hoia selgelt eristuvad teemad eraldi kaardipuudes, selle asemel et sulatada need laiadeks ülempuudeks. Iga kõrgeima taseme \`group\` loob automaatselt juurkaardiks „Virtuaalharu”, mille \`items\` on 1. taseme sõlmed: (a) hoia samaväärsed kaardid vaikimisi lamedalt \`items\` sees — ära kunagi kasuta suvalist tavakaarti kunstliku juurena; (b) pesasta päris veebilehe \`children\` alla vaid siis, kui see leht on päriselt nende alamlehtede sisukord, koondülevaade, algne arutelulõim või otsene avamisallikas (\`from\`); (c) loo pesastatud „Virtuaalseid alamharusid” (ilma \`color\` väljata, et pärida ülemharu värv) väga säästlikult — ainult siis, kui suures puus on mahukas ja selgepiiriline alateema, mis lamedana muutuks segaseks; enamik puid neid ei vaja ning ülejäänud kaardid peavad jääma lamedalt alamharu kõrvale ilma kunstliku tükeldamiseta.`,
                        "5. Loomulik ja lakooniline nimetamine: Nimeta konkreetne tuumteema otse 2–6 sõnaga ilma sulgudes märkuste ja meta-eesliideteta; kasuta eesti keelt põhikeelena, säilitades loomulikult pärisnimede, tehniliste identifikaatorite, tarkvara-, toote- ja brändinimede ning juurdunud erialaterminite originaalkirjapildi ja suurtähestuse ilma kohmaka hääldusmuganduse või sunnitud sõnasõnalise tõlketa; määra ülemistele virtuaalharudele selgelt eristuvad värvid.",
                        "6. Terviklik järjestamine: Sea pärast rühmitamist uusim loomisaeg (`openedAgo`) ja suurim külastuste arv (`recentClicks`) kõige olulisemateks esmasteks järjestamiskriteeriumideks — täiendatuna `lastActive`, `active` ja töövoo loogilise kuluga —, et järjestada (a) kõrgeima taseme kaardipuud omavahel, (b) alamharud ja sõsarkaardid iga puu sees ning (c) iseseisvad üksused `ungrouped` loendis.",
                    ].join("\n"),
                },
                lt: {
                    langDesc: "Lithuanian (Lietuvių)",
                    depthBounded: "palaiko iki {n} šakų lygių",
                    depthUnlimited: "palaiko kelių lygių šakas (neribotas gylis)",
                    build: (depthSpec) => [
                        "Įsijausk į kruopštaus, tvarkai itin reiklaus šių naršyklės kortelių savininko požiūrį ir pagal realų darbo kontekstą sudėliok jas į kryptingus, santūrios hierarchijos ir patogius kortelių medžius:",
                        "1. Perprask tikrąją paskirtį: Susiek antraštę, URL, `site`, turinio ištrauką (`excerpt`), naršymo kilmę (`from`, `openedFrom`, `prevPage`, `split`), konteinerio ir adresyno būseną (`container`, `bookmarked`) bei aktyvumo signalus (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), kad nustatytum, kokiai konkrečiai užduočiai, tyrimo temai ar darbo eigai tarnauja kiekviena kortelė.",
                        "2. Pirmiausia patikrink, paskui grupuok: Jei vien iš turimų metaduomenų negalima užtikrintai nustatyti puslapio temos, profesinio termino, projekto paskirties ar neįkeltos kortelės (`unloaded`) esmės, niekada nespėliok iš paviršinių žodžių — pirmiausia iškviesk tyrimo žingsnį puslapio duomenims gauti arba paieškai viešuose šaltiniuose atlikti.",
                        "3. Esminė tema svarbiau už formatą ar domeną: Grupuok pagal konkretų dalyką ar praktinį tikslą, niekada pagal failo formatą, medijos tipą ar miglotas bendrines kategorijas; skirtingų svetainių ir skirtingų formatų kortelės, skirtos tai pačiai konkrečiai temai, turi patekti į vieną medį. Domeną laikyk tik antraeiliu ženklu: sujungus konkrečias temas, likusios vieno specializuoto įrankio, darbo erdvės ar produkto pulto kortelės gali sudaryti medį, jei natūraliai dera tarpusavyje, tačiau niekada nejunk nesusijusių puslapių bendrose bendruomenių, kodo talpinimo, naujienų ar paieškos platformose vien dėl bendro domeno. Pavienes korteles ir padalinto rodinio grupes, neturinčias bendros konkrečios temos su kitomis, palik `ungrouped` sąraše.",
                        `4. Tikslus detalumas ir santūri hierarchija (${depthSpec}): Aiškiai atskiras temas laikyk atskiruose kortelių medžiuose, o ne suliek į plačius supermedžius. Kiekviena aukščiausio lygio \`group\` automatiškai sukuria šakninę „Virtualios šakos“ kortelę, kurios \`items\` yra 1 lygio mazgai: (a) lygiavertes korteles pagal nutylėjimą išdėstyk plokščiai \`items\` sąraše — niekada nepaversk atsitiktinės įprastos kortelės dirbtine šaknimi; (b) į tikro tinklalapio \`children\` įdėk tik tada, kai tas puslapis iš tiesų yra tų polapių turinys, apžvalgos centras, pradinė gija ar tiesioginis atidarymo šaltinis (\`from\`); (c) įdėtines „Virtualias pošakes“ (be \`color\`, paveldinčias tėvinės šakos spalvą) kurk itin taupiai — tik kai dideliame medyje yra gausus ir aiškiai apibrėžtas potemių telkinys, kuris plokščias atrodytų chaotiškai; daugumai medžių jų nereikia, o likusios kortelės turi likti plokščiai greta pošakės be dirbtinio smulkinimo.`,
                        "5. Natūralus ir glaustas įvardijimas: Konkrečią temos šerdį įvardyk tiesiogiai 2–6 žodžiais be pastabų skliaustuose ar meta-priešdėlių; naudok lietuvių kalbą kaip pagrindą, natūraliai išsaugodamas tikrinių vardų, techninių identifikatorių, programinės įrangos, produktų, prekių ženklų ir nusistovėjusių srities terminų originalią rašybą bei didžiąsias/mažąsias raides be dirbtinio sulietuvinimo ar pažodinio vertimo per prievartą; viršutinėms virtualioms šakoms priskirk lengvai atskiriamas spalvas.",
                        "6. Visuminis rikiavimas: Užbaigus grupavimą, naujausią sukūrimo laiką (`openedAgo`) ir didžiausią apsilankymų skaičių (`recentClicks`) laikyk svarbiausiais prioritetiniais rikiavimo kriterijais — papildytais `lastActive`, `active` ir logiška darbo eiga —, kad nuosekliai išrikiuotum (a) aukščiausio lygio kortelių medžius, (b) pošakes ir lygiavertes korteles kiekvieno medžio viduje bei (c) savarankiškus elementus `ungrouped` sąraše.",
                    ].join("\n"),
                },
                eu: {
                    langDesc: "Basque (Euskara)",
                    depthBounded: "gehienez {n} adar-maila onartzen ditu",
                    depthUnlimited: "maila anitzeko adarrak onartzen ditu (sakonera-mugarik gabe)",
                    build: (depthSpec) => [
                        "Jarri nabigatzaileko fitxa hauen jabe zorrotz eta txukunaren ikuspegian, eta antolatu itzazu benetako lan-testuinguruaren arabera gai zehatzeko, hierarkia neurtuko eta erabilerrazenak diren fitxen zuhaitzetan:",
                        "1. Benetako asmoa antzeman: Uztartu izenburua, URLa, `site`, eduki-pasartea (`excerpt`), nabigazio-arrastoa (`from`, `openedFrom`, `prevPage`, `split`), edukiontziaren eta laster-markaren egoera (`container`, `bookmarked`) eta jarduera-seinaleak (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`), fitxa bakoitzak zein zeregin zehatz, ikerketa-gai edo lan-fluxuri erantzuten dion jakiteko.",
                        "2. Sailkatu aurretik egiaztatu: Dauden metadatuekin ezin bada ziurtasunez zehaztu orri baten gaia, termino berezitu bat, proiektu baten xedea edo kargatu gabeko fitxa baten (`unloaded`) esanahia, inoiz ez asmatu azaleko hitzetatik — deitu lehenik ikerketa-urratsari orriaren xehetasunak eskuratzeko edo iturri publikoetan bilatzeko.",
                        "3. Mamizko gaia formatuaren edo domeinuaren gainetik: Taldekatu gai zehatzaren edo helburu praktikoaren arabera, inoiz ez fitxategi-formatuaren, euskarri-motaren edo saski-naski kategoria lausoen arabera; gai jakin berari erantzuten dioten gune eta formatu ezberdinetako fitxak zuhaitz berean bildu behar dira. Erabili domeinua bigarren mailako zantzu gisa soilik: gai zehatzak taldekatu ondoren, helburu bakarreko tresna, lan-eremu edo produktu-kontsola bereko gainerako fitxek zuhaitz bat osa dezakete berezko batasuna badute, baina inoiz ez batu loturarik gabeko orriak komunitate orokor, kode-biltegi, albistegi edo bilatzaileetan domeinu bera izateagatik bakarrik. Utzi `ungrouped` barruan besteekin gai zehatzik partekatzen ez duten fitxa solteak edo ikuspegi zatituko taldeak.",
                        `4. Xehetasun fokatua eta hierarkia neurtua (${depthSpec}): Mantendu muga argiko gaiak fitxen zuhaitz bereizietan, zuhaitz erraldoi lausoetan nahastu beharrean. Goi-mailako \`group\` bakoitzak automatikoki sortzen du erroko «Adar birtual» fitxa bat, non \`items\` 1. mailako nodoak diren: (a) lehenespenez utzi pareko fitxak lau \`items\` barruan, inoiz ez hartu fitxa arrunt bat ausaz sasierro gisa; (b) habiaratu benetako web-orri baten \`children\` barruan soilik orri hori azpiorri horien benetako aurkibidea, laburpen-gunea, hari nagusia edo irekiera-iturri zuzena (\`from\`) denean; (c) erabili «Azpiadar birtualak» (\`color\` gabe, guraso-adarraren kolorea heredatzeko) oso neurriz, soilik zuhaitz handi batek multzo trinko eta ongi bereizia duenean eta bestela nahasia geratuko litzatekeenean — zuhaitz gehienek ez dute halakorik behar, eta gainerako fitxek lau jarraitu behar dute azpiadarraren ondoan zatiketa artifizialik gabe.`,
                        "5. Izendapen natural eta laburra: Izendatu zuzenean gaiaren muina 2–6 hitzetan, parentesi arteko oharrik eta meta-aurrizkirik gabe; erabili euskara oinarrizko hizkuntza gisa, izen berezien, identifikatzaile teknikoen, software-, produktu- eta marka-izenen zein finkatutako arloko terminoen jatorrizko idazkera eta letra larri/xehe estandarrak naturaltasunez mantenduz, egokitzapen fonetiko beharturik edo hitzez hitzeko itzulpen artifizialik gabe; esleitu erraz bereizteko moduko koloreak goi-mailako adar birtualei.",
                        "6. Ordenamendu bateratua: Taldekatzea amaitutakoan, lehenetsi sortze-une berriena (`openedAgo`) eta bisita-kopuru handiena (`recentClicks`) ordenatzeko irizpide nagusi gisa — `lastActive`, `active` eta lanaren hurrenkera logikoarekin osatuta — honakoak ordenatzeko: (a) goi-mailako fitxen zuhaitzak, (b) zuhaitz bakoitzaren barruko azpiadarrak eta maila bereko fitxak, eta (c) `ungrouped` barruko elementu solteak.",
                    ].join("\n"),
                },
                cy: {
                    langDesc: "Welsh (Cymraeg)",
                    depthBounded: "yn cefnogi hyd at {n} lefel o ganghennau",
                    depthUnlimited: "yn cefnogi canghennau aml-lefel (dyfnder diderfyn)",
                    build: (depthSpec) => [
                        "Mabwysiada safbwynt perchennog manwl a threfnus y tabiau porwr hyn, a’u strwythuro yn unol â’r llif gwaith gwirioneddol yn goed tabiau pwrpasol, cynnil eu hierarchaeth a greddfol i’w defnyddio:",
                        "1. Deall y Bwriad Gwirioneddol: Cyfuna deitl y dudalen, URL, `site`, dyfyniad (`excerpt`), llwybr pori (`from`, `openedFrom`, `prevPage`, `split`), cyflwr cynhwysydd a nod tudalen (`container`, `bookmarked`), ynghyd â signalau gweithgarwch (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) i adnabod pa dasg benodol, ymchwil neu lif gwaith y mae pob tab yn ei wasanaethu.",
                        "2. Gwirio Cyn Dosbarthu: Os nad yw’r metadata presennol yn ddigon i gadarnhau pwnc tudalen, term arbenigol, pwrpas prosiect neu ystyr tab heb ei lwytho (`unloaded`) gyda sicrwydd, paid byth â dyfalu o eiriau arwynebol — galwa’r cam ymchwilio yn gyntaf i archwilio manylion y dudalen neu chwilio ffynonellau cyhoeddus.",
                        "3. Pwnc Sylweddol Uwchlaw Fformat neu Barth: Grwpia yn ôl pwnc penodol neu amcan ymarferol, byth yn ôl fformat ffeil, cyfrwng cynnwys na chategorïau cyffredinol amwys; mae tabiau ar draws gwahanol wefannau a fformatau sy’n gwasanaethu’r un pwnc penodol yn perthyn i’r un goeden. Trinia’r parth fel awgrym eilaidd yn unig: ar ôl grwpio yn ôl pynciau penodol, gall tabiau sy’n weddill o fewn un teclyn pwrpasol, man gwaith neu gonsol cynnyrch ffurfio coeden os ydynt yn cyd-fynd yn naturiol, ond paid byth â chyfuno tudalennau digyswllt ar lwyfannau cymunedol, cynnal cod, newyddion neu chwilio cyffredinol dim ond am eu bod ar yr un parth. Gadawa dabiau unigol neu grwpiau golwg hollt heb bwnc penodol cyffredin yn lân yn `ungrouped`.",
                        `4. Manylder Ffocysedig a Hierarchaeth Gynnil (${depthSpec}): Cadwa bynciau â ffiniau clir mewn coed tabiau ar wahân yn hytrach na’u cyfuno’n uwch-goed eang. Mae pob \`group\` lefel uchaf yn creu tab gwraidd “Cangen Rithwir” yn awtomatig lle mae \`items\` yn nodau lefel 1: (a) cadwa dabiau cyfartal yn wastad yn \`items\` fel arfer — paid byth â defnyddio tab arferol mympwyol fel gwraidd ffug; (b) nytha o dan dudalen we go iawn (\`children\`) yn unig pan fydd hi wir yn fynegai, yn dudalen drosolwg, yn edefyn gwreiddiol neu’n ffynhonnell agor uniongyrchol (\`from\`) i’r is-dudalennau hynny; (c) defnyddia “Is-ganghennau Rhithwir” (gan hepgor \`color\` er mwyn etifeddu lliw’r gangen rhiant) yn gynnil iawn, dim ond pan fydd coeden fawr yn cynnwys is-glwstwr sylweddol a hunangynhwysol a fyddai fel arall yn edrych yn anniben — nid oes angen hyn ar y rhan fwyaf o goed, a dylai’r tabiau eraill aros yn wastad ochr yn ochr â’r is-gangen heb raniadau artiffisial.`,
                        "5. Enwi Naturiol a Chryno: Enwa graidd y pwnc yn uniongyrchol mewn 2–6 gair heb nodiadau mewn cromfachau na rhagddodiaid meta; defnyddia’r Gymraeg fel iaith sylfaenol gan gadw sillafiad gwreiddiol a phriflythrennau safonol enwau priod, dynodwyr technegol, meddalwedd, cynhyrchion, brandiau a thermau maes sefydledig yn naturiol heb drawslythrennu chwithig na chyfieithu llythrennol gorfodol; neilltua liwiau hawdd eu gwahaniaethu i’r canghennau rhithwir uchaf.",
                        "6. Trefnu Cyfannol: Ar ôl cwblhau’r grwpio, blaenoriaetha’r amser creu diweddaraf (`openedAgo`) a’r nifer uchaf o ymweliadau (`recentClicks`) fel y prif feini prawf trefnu — wedi’u hategu gan `lastActive`, `active` a dilyniant rhesymegol y gwaith — i drefnu (a) coed tabiau’r lefel uchaf, (b) is-ganghennau a thabiau cyfartal o fewn pob coeden ac (c) eitemau annibynnol yn `ungrouped`.",
                    ].join("\n"),
                },
                "ga-IE": {
                    langDesc: "Irish (Gaeilge)",
                    depthBounded: "tacaíonn sé le suas le {n} leibhéal craobhacha",
                    depthUnlimited: "tacaíonn sé le craobhacha il-leibhéil (doimhneacht gan teorainn)",
                    build: (depthSpec) => [
                        "Glac le dearcadh úinéir cúramach eagraithe na gcluaisíní brabhsálaí seo, agus cuir in eagar iad de réir fíor-chomhthéacs na hoibre ina gcrainn chluaisíní dhírithe, mheasartha ó thaobh ordlathais de agus iomasacha le húsáid:",
                        "1. Tuig an Fíorchuspóir: Sintéisigh teideal an leathanaigh, URL, `site`, sliocht ábhair (`excerpt`), rian brabhsála (`from`, `openedFrom`, `prevPage`, `split`), stádas coimeádáin agus leabharmhairc (`container`, `bookmarked`), mar aon le comharthaí gníomhaíochta (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) chun an tasc sonrach, an cheist taighde nó an sreabhadh oibre a fhreastalaíonn gach cluaisín air a aithint.",
                        "2. Fíoraigh Sula ndéantar Rangú: Nuair nach leor na meiteashonraí atá ann chun ábhar leathanaigh, téarma speisialaithe, cuspóir tionscadail nó comhthéacs cluaisín gan lódáil (`unloaded`) a chinntiú, ná buail buille faoi thuairim ó fhocal ar an dromchla riamh — glaoigh ar an gcéim fhiosrúcháin ar dtús chun sonraí an leathanaigh a fháil nó foinsí poiblí a chuardach.",
                        "3. Ábhar Substaintiúil Thar Fhormáid nó Fearann: Grúpáil de réir ábhair nithiúil nó sprioc phraiticiúil, ní de réir formáid comhaid, cineál meán ná catagóirí ginearálta doiléire riamh; baineann cluaisíní ó shuíomhanna agus ó fhormáidí éagsúla a fhreastalaíonn ar an ábhar sonrach céanna leis an gcrann céanna. Caith leis an bhfearann mar leid thánaisteach amháin: tar éis grúpáil de réir ábhar sonrach, féadfaidh cluaisíní fágtha laistigh d’uirlis aonchuspóra, spás oibre nó consól táirge amháin crann a dhéanamh má tá dlúthbhaint nádúrtha eatarthu, ach ná cumaisc leathanaigh neamhghaolmhara ar ardáin phobail, óstála cóid, nuachta nó cuardaigh ghinearálta go deo ar an gcúis amháin go roinneann siad fearann. Fág cluaisíní aonair nó grúpaí amhairc roinnte nach roinneann ábhar sonrach le cinn eile go glan in `ungrouped`.",
                        `4. Miondealú Dírithe & Ordlathas Measartha (${depthSpec}): Coinnigh ábhair a bhfuil teorainneacha soiléire eatarthu ina gcrainn chluaisíní ar leith seachas iad a chumasc i mórchrainn leathana. Cruthaíonn gach \`group\` ar an mbarrleibhéal fréamhchluaisín “Craobh Fhíorúil” go huathoibríoch arb iad a \`items\` nóid leibhéal 1: (a) coinnigh cluaisíní comhchéime cothrom in \`items\` de réir réamhshocraithe — ná húsáid gnáthchluaisín fánach mar fhréamh bhréige riamh; (b) neadaigh faoi fhíorleathanach gréasáin (\`children\`) amháin nuair is é sin an t-innéacs, an mol forbhreathnaithe, an snáithe tosaigh nó foinse oscailte dhíreach (\`from\`) na bhfoleathanach sin i ndáiríre; (c) cruthaigh “Fo-chraobhacha Fíorúla” (gan \`color\`, ionas go bhfaighidh siad dath na máthairchraoibhe le hoidhreacht) go han-spárálach, amháin nuair a bhíonn fo-bhraisle substaintiúil féinchuimsitheach i gcrann mór a bheadh trína chéile murach sin — ní bhíonn gá leo i bhformhór na gcrann, agus ba chóir do na cluaisíní eile fanacht cothrom taobh leis an bhfo-chraobh gan deighilt shaorga.`,
                        "5. Ainmniú Nádúrtha Gonta: Ainmnigh croílár an ábhair go díreach i 2–6 fhocal gan nótaí idir lúibíní ná réimíreanna meitea; úsáid an Ghaeilge mar bhunteanga agus coinnigh litriú bunaidh agus ceannlitriú caighdeánach ainmneacha dílse, aitheantóirí teicniúla, bogearraí, táirgí, brandaí agus téarmaíocht bhunaithe an réimse go nádúrtha gan traslitriú amscaí ná aistriúchán focal ar fhocal éigeantach; sann dathanna soiléire éagsúla do na craobhacha fíorúla barrleibhéil.",
                        "6. Ordú Iomlánaíoch: Nuair a bheidh an grúpáil críochnaithe, tabhair tús áite don am cruthaithe is déanaí (`openedAgo`) agus don líon cuairteanna is airde (`recentClicks`) mar na príomhchritéir ordaithe — arna gcomhlánú ag `lastActive`, `active` agus dul chun cinn loighciúil na hoibre — chun ord a chur ar (a) chrainn chluaisíní an bharrleibhéil, (b) fho-chraobhacha agus chluaisíní deirfiúracha laistigh de gach crann agus (c) mhíreanna neamhspleácha in `ungrouped`.",
                    ].join("\n"),
                },
                ar: {
                    langDesc: "Arabic (العربية)",
                    depthBounded: "يدعم حتى {n} مستويات من التفرع",
                    depthUnlimited: "يدعم تفرعات متعددة المستويات (دون حد للعمق)",
                    build: (depthSpec) => [
                        "تقمّص منظور صاحب هذه التبويبات الحريص كل الحرص على الترتيب والدقة، ونظّمها وفق سياق العمل الفعلي في أشجار تبويبات مركّزة الموضوع، مقتَصدة التدرج، وسلسة الاستخدام:",
                        "1. استنباط القصد الفعلي: اربط بين عنوان الصفحة، والرابط (URL)، و`site`، ومقتطف المحتوى (`excerpt`)، ومسار التصفح (`from` و`openedFrom` و`prevPage` و`split`)، وحالة الحاوية والعلامة المرجعية (`container` و`bookmarked`)، وإشارات التفاعل والنشاط (`recentClicks` و`lastActive` و`openedAgo` و`active` و`playingMedia`) لتحديد المهمة الملموسة أو مسألة البحث أو سير العمل الذي يخدمه كل تبويب.",
                        "2. التثبّت قبل التصنيف: متى تعذّر الجزم بموضوع صفحة أو مصطلح تخصصي أو هوية مشروع أو سياق تبويب غير محمّل (`unloaded`) اعتماداً على البيانات الوصفية المتاحة، إياك والتخمين من الكلمات الظاهرة؛ بل استدعِ خطوة الاستقصاء أولاً لجلب تفاصيل الصفحة أو البحث في المصادر العامة قبل اتخاذ القرار.",
                        "3. وحدة الموضوع الجوهري قبل الصيغة أو النطاق: صنّف بحسب الموضوع المحدد أو الهدف العملي، لا بحسب نوع الوسائط أو صيغة الملفات أو فئات فضفاضة جامعة؛ فالتبويبات الموزعة على مواقع أو صيغ مختلفة وتخدم موضوعاً محدداً واحداً تنتمي إلى شجرة واحدة. عامِل النطاق (Domain) بوصفه قرينة ثانوية فحسب: بعد إتمام التجميع حسب الموضوعات المحددة، يجوز جمع ما تبقى من تبويبات أداة متخصصة واحدة أو مساحة عمل أو لوحة تحكم منتج في شجرة واحدة متى كانت مترابطة طبيعياً، لكن لا تدمج أبداً صفحات لا رابط موضوعي بينها على منصات المجتمعات العامة أو استضافة الشيفرات أو الأخبار أو محركات البحث لمجرد اشتراكها في النطاق. واترك التبويبات المفردة أو مجموعات العرض المقسّم التي لا تشارك غيرها موضوعاً محدداً كما هي في `ungrouped`.",
                        `4. دقة التركيز والاقتصاد في التدرج (${depthSpec}): افصل الموضوعات ذات الحدود الواضحة في أشجار تبويبات مستقلة بدلاً من دمجها في أشجار كبرى فضفاضة. كل مجموعة عليا (\`group\`) تُنشئ تلقائياً تبويب جذر «فرع افتراضي» تكون عناصر \`items\` فيه عقد المستوى الأول: (أ) اجعل الوضع الافتراضي للتبويبات المتكافئة مسطحاً داخل \`items\`، ولا تتخذ تبويباً عادياً عشوائياً جذراً وهمياً لبقية أقرانه؛ (ب) لا تُدرج صفحات تحت \`children\` لصفحة ويب حقيقية إلا حين تكون تلك الصفحة فعلاً فهرساً جامعاً أو صفحة نظرة عامة أو أصل نقاش أو مصدر الفتح المباشر (\`from\`) لتلك الصفحات الفرعية؛ (ج) اقتصد أشد الاقتصاد في إنشاء «فروع افتراضية فرعية» (بإغفال \`color\` لترث لون الفرع الأب)، فلا تُنشئها إلا حين تضم شجرة كبيرة كتلة فرعية وافرة واضحة المعالم يغدو تركها مسطحةً مربكاً — ومعظم الأشجار لا يحتاج إليها، على أن تبقى بقية التبويبات مسطحة بجانب الفرع الفرعي دون تقسيم مصطنع بداعي التماثل.`,
                        "5. تسمية طبيعية مكثفة: سمِّ جوهر الموضوع مباشرةً في 2–6 كلمات دون ملاحظات بين قوسين أو بادئات وصفية؛ واعتمد العربية لغةً أساسية مع الحفاظ الطبيعي على الإملاء الأصلي وحالة الأحرف القياسية لأسماء الأعلام والمعرّفات التقنية وأسماء البرمجيات والمنتجات والعلامات التجارية والمصطلحات التخصصية المتداولة دون نقحرة صوتية متكلّفة أو ترجمة حرفية قسرية؛ وخصّص ألواناً متمايزة بوضوح للفروع الافتراضية العليا.",
                        "6. ترتيب شمولي متسق: بعد إتمام التجميع، اجعل أحدث وقت إنشاء (`openedAgo`) وأكبر عدد زيارات (`recentClicks`) المعيارين الأوليين الأهم في الترتيب — مدعومَين بإشارتَي `lastActive` و`active` والتسلسل المنطقي لسير العمل — لترتيب (أ) أشجار التبويبات العليا فيما بينها، و(ب) الفروع الفرعية والتبويبات الشقيقة داخل كل شجرة، و(ج) العناصر المستقلة في `ungrouped`.",
                    ].join("\n"),
                },
                fa: {
                    langDesc: "Persian (فارسی)",
                    depthBounded: "پشتیبانی تا {n} سطح شاخه",
                    depthUnlimited: "پشتیبانی از شاخه‌های چندسطحی (بدون محدودیت عمق)",
                    build: (depthSpec) => [
                        "از دیدگاه صاحب دقیق و وسواسی همین برگه‌های مرورگر به آن‌ها نگاه کن و بر پایهٔ بافت واقعی کار و مطالعه، آن‌ها را در درخت‌های برگه‌ای متمرکز، کم‌شاخ‌وبرگ و خوش‌دست سامان بده:",
                        "1. درک هدف واقعی: عنوان صفحه، نشانی URL، فیلد `site`، گزیدهٔ محتوا (`excerpt`)، زنجیرهٔ مرور و باز شدن (`from`، `openedFrom`، `prevPage`، `split`)، وضعیت کانتینر و نشانک (`container`، `bookmarked`) و سیگنال‌های تعامل اخیر (`recentClicks`، `lastActive`، `openedAgo`، `active`، `playingMedia`) را کنار هم بگذار تا مشخص شود هر برگه دقیقاً در خدمت کدام کار مشخص، پرسش پژوهشی یا روند کاری است.",
                        "2. راستی‌آزمایی پیش از دسته‌بندی: هرگاه با فرادادهٔ موجود نتوان موضوع دقیق صفحه، اصطلاح تخصصی، ماهیت پروژه یا کاربرد برگهٔ بارگذاری‌نشده (`unloaded`) را با اطمینان تشخیص داد، هرگز از روی واژه‌های ظاهری حدس نزن؛ ابتدا گام بررسی را فراخوانی کن تا جزئیات صفحه واکشی شود یا از منابع عمومی جست‌وجو صورت گیرد.",
                        "3. اولویت موضوع ماهوی بر قالب یا دامنه: بر اساس موضوع ملموس یا هدف کاربردی گروه‌بندی کن، نه بر پایهٔ نوع رسانه، قالب فایل یا دسته‌های کلی و مبهم؛ برگه‌هایی از سایت‌ها یا قالب‌های گوناگون که به یک موضوع مشخص واحد می‌پردازند باید در یک درخت قرار بگیرند. دامنه را صرفاً نشانه‌ای فرعی بدان: پس از خوشه‌بندی بر محور موضوعات مشخص، برگه‌های باقی‌ماندهٔ متعلق به یک ابزار تخصصی تک‌منظوره، محیط کاری یا پیشخوان محصول در صورت انسجام طبیعی می‌توانند یک درخت بسازند، اما صفحات نامرتبط در شبکه‌های اجتماعی و انجمن‌ها، میزبان‌های کد، سایت‌های خبری یا موتورهای جست‌وجو را هرگز صرفاً به خاطر اشتراک دامنه ادغام نکن. برگه‌های تک‌افتاده یا گروه‌های نمای دوپاره را که موضوع مشخص مشترکی با دیگر برگه‌ها ندارند در `ungrouped` نگه دار.",
                        `4. دانه‌بندی متمرکز و سلسله‌مراتب خویشتن‌دارانه (${depthSpec}): موضوعات دارای مرز روشن را به جای ادغام در ابردرخت‌های کلی، در درخت‌های برگهٔ مستقل تفکیک کن. هر \`group\` سطح بالا به‌طور خودکار یک برگهٔ ریشهٔ «شاخهٔ مجازی» می‌سازد که \`items\` گره‌های سطح ۱ آن هستند: (الف) به‌طور پیش‌فرض برگه‌های هم‌تراز را به‌صورت تخت در \`items\` بچین و هرگز یک برگهٔ عادی را به‌عنوان ریشهٔ ساختگی برای برگه‌های هم‌سطح انتخاب نکن؛ (ب) تنها زمانی برگه‌ها را در \`children\` یک صفحهٔ وب واقعی قرار بده که آن صفحه واقعاً فهرست، صفحهٔ نمای کلی، ریشهٔ رشتهٔ گفتگو یا منشأ مستقیم باز شدن (\`from\`) آن زیرصفحه‌ها باشد؛ (ج) از «زیرشاخه‌های مجازی» (بدون فیلد \`color\` تا رنگ شاخهٔ والد را به ارث ببرند) بسیار مقتصدانه استفاده کن و فقط هنگامی بساز که یک درخت بزرگ دارای خوشهٔ فرعی پرحجم و مستقلی باشد که بدون تفکیک شلوغ به نظر برسد — اغلب درخت‌ها نیازی به زیرشاخه ندارند و سایر برگه‌های هم‌موضوع باید بدون تقسیم مصنوعی، تخت در کنار زیرشاخه بمانند.`,
                        "5. نام‌گذاری طبیعی و فشرده: هستهٔ مشخص موضوع را مستقیم و بی‌حاشیه در ۲ تا ۶ واژه، بدون توضیحات داخل پرانتز یا پیشوندهای اضافی نام‌گذاری کن؛ فارسی را زبان پایه قرار بده و در عین حال املای اصلی و حروف بزرگ و کوچک استاندارد نام‌های خاص، شناسه‌های فنی، نام نرم‌افزارها، محصولات، برندها و اصطلاحات جاافتادهٔ تخصصی را بدون آوانویسی ناآشنا یا ترجمهٔ تحت‌اللفظی تحمیلی به‌طور طبیعی حفظ کن؛ برای شاخه‌های مجازی سطح بالا رنگ‌های کاملاً متمایز برگزین.",
                        "6. چیدمان یکپارچهٔ سراسری: پس از تکمیل گروه‌بندی، جدیدترین زمان ایجاد (`openedAgo`) و بیشترین تعداد بازدید (`recentClicks`) را به‌عنوان مهم‌ترین معیارهای اولویت چیدمان قرار بده — همراه با `lastActive`، `active` و توالی منطقی روند کار — تا (الف) ترتیب درخت‌های برگهٔ سطح بالا، (ب) ترتیب زیرشاخه‌ها و برگه‌های هم‌سطح درون هر درخت و (ج) ترتیب موارد مستقل در `ungrouped` یکدست و معنادار چیده شود.",
                    ].join("\n"),
                },
                he: {
                    langDesc: "Hebrew (עברית)",
                    depthBounded: "תמיכה בעד {n} רמות ענפים",
                    depthUnlimited: "תמיכה בענפים רב־שכבתיים (ללא הגבלת עומק)",
                    build: (depthSpec) => [
                        "אמץ את נקודת המבט של בעל הלשוניות הקפדן והמסודר שלהן, וארגן אותן לפי הקשר העבודה האמיתי לעצי לשוניות ממוקדים, מאופקים בהיררכיה ונוחים לשימוש יומיומי:",
                        "1. זיהוי הכוונה האמיתית: שלב בין כותרת העמוד, ה־URL, השדה `site`, תקציר התוכן (`excerpt`), שושלת הגלישה (`from`, `openedFrom`, `prevPage`, `split`), מצב המכל והסימנייה (`container`, `bookmarked`) ואותות המעורבות (`recentClicks`, `lastActive`, `openedAgo`, `active`, `playingMedia`) כדי להבין לאיזו משימה קונקרטית, שאלת מחקר או זרימת עבודה משמשת כל לשונית.",
                        "2. אימות לפני סיווג: כאשר המטא־נתונים הקיימים אינם מאפשרים לקבוע בוודאות את נושא העמוד, מונח מקצועי, מהות פרויקט או הקשר של לשונית שלא נטענה (`unloaded`), לעולם אל תנחש מתוך מילים שטחיות — הפעל תחילה את שלב הבירור כדי לשלוף פרטי עמוד או לחפש במקורות פומביים.",
                        "3. נושא מהותי קודם לפורמט או לדומיין: קבץ לפי הנושא הקונקרטי או היעד המעשי, לעולם לא לפי סוג מדיה, פורמט מסמך או קטגוריות סל מעורפלות; לשוניות מאתרים שונים ובפורמטים שונים המשרתות אותו נושא ספציפי שייכות לעץ אחד. התייחס לדומיין כאל רמז משני בלבד: לאחר קיבוץ לפי נושאים קונקרטיים, לשוניות שנותרו בתוך כלי ייעודי אחד, סביבת עבודה או ממשק ניהול מוצר יכולות ליצור עץ אם הן מתלכדות באופן טבעי, אך לעולם אל תאחד עמודים חסרי קשר נושאי בפלטפורמות קהילה, אירוח קוד, חדשות או חיפוש רק משום שהם חולקים דומיין. השאר לשוניות בודדות או קבוצות תצוגה מפוצלת ללא נושא קונקרטי משותף ב־`ungrouped`.",
                        `4. גרנולריות ממוקדת והיררכיה מאופקת (${depthSpec}): שמור נושאים בעלי גבולות ברורים בעצי לשוניות נפרדים במקום למזג אותם לעצי־על רחבים. כל \`group\` ברמה העליונה יוצר אוטומטית לשונית שורש של "ענף וירטואלי" שבה \`items\` הם צומתי רמה 1: (א) כברירת מחדל השאר לשוניות מקבילות שטוחות בתוך \`items\`, ולעולם אל תהפוך לשונית רגילה אקראית לשורש מדומה; (ב) קנן תחת \`children\` של עמוד אינטרנט אמיתי רק כשהוא באמת תוכן העניינים, עמוד המרכז, שרשור המקור או הפותח הישיר (\`from\`) של תתי־העמודים הללו; (ג) צור "תתי־ענפים וירטואליים" (ללא \`color\`, כדי לרשת את צבע ענף האב) במשורה בלבד — רק כאשר עץ גדול מכיל תת־אשכול מגובש ומשמעותי שללא הפרדה ייראה עמוס; רוב העצים אינם זקוקים לכך, ושאר הלשוניות באותו נושא צריכות להישאר שטוחות לצד תת־הענף בלי פיצול מלאכותי לשם סימטריה.`,
                        "5. שמות טבעיים ותמציתיים: ציין ישירות את ליבת הנושא ב־2–6 מילים ללא הערות בסוגריים או קידומות מטא; השתמש בעברית כשפת הבסיס תוך שמירה טבעית על הכתיב המקורי והרישיות התקנית של שמות פרטיים, מזהים טכניים, שמות תוכנות, מוצרים, מותגים ומונחי מקצוע שגורים, ללא תעתיק מאולץ או תרגום מילולי נוקשה; הקצה צבעים מובחנים היטב לענפים הווירטואליים העליונים.",
                        "6. סידור כולל עקבי: לאחר השלמת הקיבוץ, הצב את זמן היצירה החדש ביותר (`openedAgo`) ואת מספר הביקורים הגבוה ביותר (`recentClicks`) כקריטריוני העדיפות הראשיים לסידור — לצד `lastActive`, `active` וההתקדמות הלוגית של העבודה — כדי לסדר (א) את עצי הלשוניות העליונים, (ב) את תתי־הענפים והלשוניות האחיות בתוך כל עץ, ו־(ג) את הפריטים העצמאיים ב־`ungrouped`.",
                    ].join("\n"),
                },
            };
            return cachedPromptPacks;
        }

        function resolvePromptLocaleKey(locale) {
            const packs = getBuiltInPromptPacks();
            const rawArg = String(locale || "").trim();
            const prefLang = getStringPref("language", "").trim();
            const prefLower = prefLang.toLowerCase().replace(/_/g, "-");

            const candidates = [];
            if (rawArg && rawArg.toLowerCase() !== "auto") candidates.push(rawArg);
            if (prefLang && prefLower !== "auto") candidates.push(prefLang);
            if (i18n?.locale) candidates.push(String(i18n.locale));

            const exactByLower = {};
            for (const key of Object.keys(packs)) {
                exactByLower[key.toLowerCase()] = key;
            }

            for (const cand of candidates) {
                const lower = cand.trim().toLowerCase().replace(/_/g, "-");
                if (!lower) continue;
                if (exactByLower[lower]) return exactByLower[lower];
                if (PROMPT_LOCALE_ALIASES[lower] && packs[PROMPT_LOCALE_ALIASES[lower]]) {
                    return PROMPT_LOCALE_ALIASES[lower];
                }
                const parts = lower.split("-");
                if (parts.length >= 2) {
                    const two = `${parts[0]}-${parts[1]}`;
                    if (exactByLower[two]) return exactByLower[two];
                    if (PROMPT_LOCALE_ALIASES[two] && packs[PROMPT_LOCALE_ALIASES[two]]) {
                        return PROMPT_LOCALE_ALIASES[two];
                    }
                }
                if (exactByLower[parts[0]]) return exactByLower[parts[0]];
                if (PROMPT_LOCALE_ALIASES[parts[0]] && packs[PROMPT_LOCALE_ALIASES[parts[0]]]) {
                    return PROMPT_LOCALE_ALIASES[parts[0]];
                }
            }
            return "zh-CN";
        }

        function formatDepthSpecForLocale(locale, maxDepthVal) {
            const depth = readMaxDepthPref(maxDepthVal);
            const key = resolvePromptLocaleKey(locale);
            const pack = getBuiltInPromptPacks()[key] || getBuiltInPromptPacks()["zh-CN"];
            return depth > 0 ? pack.depthBounded.replace("{n}", String(depth)) : pack.depthUnlimited;
        }

        function applyMaxDepthTemplate(promptText, maxDepthVal) {
            const depth = readMaxDepthPref(maxDepthVal);
            const label = depth > 0 ? String(depth) : "∞";
            return String(promptText || "").replace(/\{\{?\s*maxDepth\s*\}?\}/gi, label);
        }

        function getDefaultPrompt(locale, maxDepthOverride = null) {
            const key = resolvePromptLocaleKey(locale);
            const pack = getBuiltInPromptPacks()[key] || getBuiltInPromptPacks()["zh-CN"];
            const depth = readMaxDepthPref(maxDepthOverride);
            const depthSpec = depth > 0 ? pack.depthBounded.replace("{n}", String(depth)) : pack.depthUnlimited;
            return pack.build(depthSpec);
        }

        function getPromptCanonicalMatchers() {
            if (cachedPromptCompareList) return cachedPromptCompareList;
            const packs = getBuiltInPromptPacks();
            cachedPromptCompareList = Object.values(packs).map((pack) => {
                const normBounded = normalizePromptText(pack.depthBounded);
                const boundedPattern = escapeRegExpLiteral(normBounded).replace(
                    "\\{n\\}",
                    "(?:\\d+|∞|\\{\\{?\\s*maxDepth\\s*\\}?\\})"
                );
                return {
                    boundedRe: new RegExp(boundedPattern, "gi"),
                    unlimitedStr: normalizePromptText(pack.depthUnlimited),
                    canonicalPrompt: normalizePromptText(pack.build("<DEPTH>")),
                };
            });
            return cachedPromptCompareList;
        }

        function isBuiltInDefaultPrompt(raw) {
            const norm = normalizePromptText(raw);
            if (!norm) return false;
            for (const item of getPromptCanonicalMatchers()) {
                let candidate = norm;
                if (item.unlimitedStr && candidate.includes(item.unlimitedStr)) {
                    candidate = candidate.split(item.unlimitedStr).join("<DEPTH>");
                }
                candidate = candidate.replace(item.boundedRe, "<DEPTH>");
                if (candidate === item.canonicalPrompt) {
                    return true;
                }
            }
            return false;
        }

        function resolveLocaleDescription(locale) {
            const key = resolvePromptLocaleKey(locale);
            const pack = getBuiltInPromptPacks()[key];
            return pack?.langDesc || `the user's UI language (${String(locale || key)})`;
        }

        function resolveNamingLanguageRule(locale) {
            const lc = String(locale || "zh-CN").trim();
            const baseLang = resolveLocaleDescription(lc || "en-US");
            return `${baseLang} as the natural base register, preserving conventional original-language spellings and standard casing for proper nouns, technical identifiers, software/product/brand names, and established domain terminology (never force phonetic transliterations or unnatural literal translations)`;
        }

        function formatErrorMessage(err, aiStringsOverride = null) {
            const aiStrings = aiStringsOverride || i18n?.strings?.ai || {};
            const code = err?.ttCode || "";
            const status = Number(err?.httpStatus || 0);
            const serviceCode = sanitizeErrorPreview(err?.serviceCode || "", 48);
            const endpoint = sanitizeErrorPreview(err?.endpoint || "", 120);
            const rawDetail = sanitizeErrorPreview(rawErrorMessage(err), 240);
            const cleanDetail =
                !rawDetail || rawDetail === code || (status > 0 && rawDetail.toUpperCase() === `HTTP ${status}`)
                    ? ""
                    : rawDetail;

            if (
                code === "missingApiKey" ||
                code === "missingBaseUrl" ||
                code === "missingModel" ||
                code === "missingConfig"
            ) {
                return aiStrings[code] || aiStrings.missingConfig || rawDetail || "AI configuration missing";
            }
            if (code === "invalidBaseUrl") {
                const base = aiStrings.invalidBaseUrl || "Invalid AI API endpoint URL";
                return cleanDetail && !cleanDetail.toLowerCase().includes("invalid url")
                    ? `${base}: ${cleanDetail}`
                    : base;
            }

            const metaTokens = [];
            if (status > 0) metaTokens.push(`HTTP ${status}`);
            if (serviceCode && serviceCode !== String(status)) metaTokens.push(serviceCode);
            if (!status && endpoint) metaTokens.push(endpoint);
            const metaText = metaTokens.join(", ");
            const detailText = [cleanDetail, status > 0 && endpoint ? endpoint : ""].filter(Boolean).join(" · ");
            const combinedErr = [metaText ? `[${metaText}]` : "", detailText].filter(Boolean).join(" ");

            const tpl = aiStrings[code] || aiStrings.unexpectedError || aiStrings.networkError || "{err}";
            if (tpl.includes("{err}")) {
                return sanitizeErrorPreview(tpl.replace("{err}", combinedErr || rawDetail || code || "Unknown error"), 320);
            }
            const suffix = combinedErr || rawDetail;
            return sanitizeErrorPreview(suffix ? `${tpl}: ${suffix}` : tpl, 320);
        }

        // =====================================================================
        // 5. 对外接口：连通测试、全局整理、单树命名、单树重整
        // =====================================================================

        return Object.freeze({
            PROVIDER_DEFS,
            GROUP_COLORS,
            isLocalAIHostname,
            normalizeApiKey,
            normalizeModelName,
            normalizePromptText,
            getDefaultPrompt,
            isBuiltInDefaultPrompt,
            sanitizeErrorPreview,
            formatErrorMessage,
            parseAddress,
            readConfig,
            normalizeAiGroups,
            normalizeTreeReorganizeResult,

            isEffectiveReady(override = null) {
                return Boolean(readConfig(override).isConfigured);
            },

            async testConnection({ configOverride = null, signal = null } = {}) {
                const cfg = readConfig(configOverride);
                if (!cfg.isConfigured) {
                    throw createAiError(cfg.missingReason, cfg.missingReason);
                }
                const res = await postChat(
                    cfg,
                    {
                        system: "Reply briefly.",
                        user: "ok",
                        maxTokens: STRICT_COMPLETION_TOKENS_RE.test(cfg.model) ? 512 : 32,
                        stream: false,
                    },
                    { signal, initialTimeoutMs: 25000, idleTimeoutMs: 20000 }
                );
                return {
                    ok: true,
                    provider: cfg.provider,
                    model: res.model,
                    endpoint: res.endpoint,
                    protocol: res.protocol,
                    reply: res.text.slice(0, 80),
                };
            },

            async organizeNodes({
                entries,
                maxDepth = 4,
                locale = "",
                otherGroupLabel = "",
                scope = "workspace",
                signal = null,
                onProgress = null,
                onStatus = null,
            }) {
                const cfg = readConfig();
                if (!cfg.isConfigured) {
                    throw createAiError(cfg.missingReason, cfg.missingReason);
                }
                const list = Array.isArray(entries) ? entries : [];
                if (list.length < 2) {
                    throw createAiError("notEnoughTabs", "Need at least 2 tabs");
                }

                const serialized = serializeTabEntries(list);
                const effectiveLocale = resolvePromptLocaleKey(locale);
                const targetLangRule = resolveNamingLanguageRule(effectiveLocale);
                const configuredDepth = readMaxDepthPref(maxDepth);
                const depthRuleText =
                    configuredDepth > 0
                        ? `up to ${configuredDepth} branch levels (level 1 = top items inside a virtual branch, max branch depth = ${configuredDepth})`
                        : "multi-level branches (unlimited depth)";
                const rawGuidance = cfg.prompt || getDefaultPrompt(effectiveLocale, configuredDepth);
                const guidance = applyMaxDepthTemplate(rawGuidance, configuredDepth);
                const fallbackLabel = otherGroupLabel || i18n?.strings?.ai?.otherGroup || "Other";

                const executeSlice = async (sliceEntries, existingGroups = null) => {
                    const n = sliceEntries.length;
                    const localByOrig = new Map(sliceEntries.map((e, i) => [e.id, i + 1]));
                    const origByLocal = new Map(sliceEntries.map((e, i) => [i + 1, e.id]));
                    const sliceRawEntries = sliceEntries.map((e) => list[e.id - 1] || e);
                    const tabsPayload = sliceEntries.map((e, i) => {
                        const copy = { ...e, id: i + 1 };
                        if (e.from && localByOrig.has(e.from) && localByOrig.get(e.from) !== i + 1) {
                            copy.from = localByOrig.get(e.from);
                        } else {
                            delete copy.from;
                        }
                        return copy;
                    });

                    const investigateRule =
                        '- Investigation tool: Whenever any tab\'s subject, domain terminology, project identity, or `unloaded` state cannot be determined with confidence from provided metadata, do NOT guess—first respond with ONLY `{"investigate":{"readTabIds":[...],"search":["..."]}}` (using 1-based tab ids and/or concise public search queries), then produce the final organization JSON after receiving `investigationResults`.';
                    const structuralContract = [
                        `- Data-model semantics (${depthRuleText}):`,
                        '  * Top-level Virtual Branch (`group`): `{"name":"...","color":"yellow|blue|green|purple|red|cyan|pink|orange|indigo|lime","items":[...]}` — each group object itself materializes as a root Virtual Branch tab, and `items` are its level-1 nodes.',
                        "  * Flat sibling tab: integer `id` — default representation for peer tabs; never wrap peer tabs under an arbitrary regular tab.",
                        '  * Webpage parent node: `{"id":parentTabId,"children":[...]}` — only when `parentTabId` is a genuine hub, overview, thread root, or direct opener (`from`) of `children`.',
                        '  * Nested Sub-Virtual Branch: `{"name":"...","items":[...]}` (omit `id` and `color`) — optional and reserved strictly for substantial, self-contained sub-clusters inside large trees; may coexist alongside flat integer tab ids within the same `items` array.',
                        `- Naming register: Use ${targetLangRule}; name the specific core topic concisely (~15 CJK chars or 2–6 words, counting foreign terms as single lexical units) without parenthetical notes or meta-prefixes.`,
                        "- Post-grouping ordering: Prioritize newest creation time (`openedAgo`) and highest visit count (`recentClicks`) as the primary sorting criteria—supplemented by `lastActive`, `active`, and logical workflow progression—across top-level groups, sibling branches/tabs within each tree, and `ungrouped`.",
                    ].join("\n");

                    if (!existingGroups?.length) {
                        const schemaLine =
                            scope === "workspace"
                                ? '{"groups":[{"name":"...","color":"yellow|blue|green|purple|red|cyan|pink|orange|indigo|lime","items":[1,2,{"id":3,"children":[4]},{"name":"...","items":[5,6]}]},{"name":"...","color":"green","items":[7,8,9]}],"ungrouped":[10]}'
                                : '{"groups":[{"name":"...","color":"yellow|blue|green|purple|red|cyan|pink|orange|indigo|lime","items":[1,2,{"id":3,"children":[4]},{"name":"...","items":[5,6]}]},{"name":"...","color":"green","items":[7,8,9]}]}';
                        const partitionRule =
                            scope === "workspace"
                                ? `- Partition invariant: Account for every tab id \`1..${n}\` exactly once across \`groups\` and \`ungrouped\` (place standalone tabs that share no concrete topic with others in \`ungrouped\`).`
                                : `- Partition invariant: Account for every tab id \`1..${n}\` exactly once across \`groups\`.`;
                        const systemPrompt = [
                            "<guidance>",
                            guidance,
                            "</guidance>",
                            "",
                            "<protocol>",
                            investigateRule,
                            structuralContract,
                            partitionRule,
                            `- Output contract: Return ONLY valid raw JSON matching ${schemaLine} with no markdown fences or surrounding text.`,
                            "</protocol>",
                        ].join("\n");

                        const res = await runInvestigativeSession(cfg, {
                            system: systemPrompt,
                            initialUserObj: { tabs: tabsPayload },
                            rawEntries: sliceRawEntries,
                            signal,
                            onStatus,
                        });
                        const parsed = extractBalancedJson(res.text);
                        const normalized = parsed
                            ? normalizeAiGroups(parsed, n, configuredDepth, fallbackLabel, {
                                  missingToUngrouped: scope === "workspace",
                              })
                            : null;
                        if (!parsed || !normalized) {
                            const preview = sanitizeErrorPreview(res.text, 120);
                            throw createAiError(
                                "invalidResponse",
                                preview ? `Invalid JSON structure: ${preview}` : "Empty model output",
                                200,
                                { endpoint: res.endpoint, model: cfg.model }
                            );
                        }
                        const remap = (items) =>
                            (items || []).map((it) =>
                                it.folder
                                    ? {
                                          folder: true,
                                          name: it.name,
                                          children: remap(it.children),
                                      }
                                    : {
                                          id: origByLocal.get(it.id),
                                          children: remap(it.children),
                                      }
                            );
                        return {
                            groups: normalized.groups.map((g) => ({ ...g, items: remap(g.items) })),
                            ungrouped: normalized.ungrouped.map((u) => ({
                                id: origByLocal.get(u.id),
                                children: remap(u.children),
                            })),
                            model: res.model,
                        };
                    }

                    // 超大规模（>300）或小模型输出受限时的增量汇入模式
                    const collectIds = (items, out = []) => {
                        for (const it of items || []) {
                            if (!it.folder && Number.isInteger(it.id)) out.push(it.id);
                            if (it.children?.length) collectIds(it.children, out);
                        }
                        return out;
                    };
                    const catalog = existingGroups.map((g, gi) => ({
                        key: `G${gi + 1}`,
                        name: g.name,
                        samples: collectIds(g.items)
                            .slice(0, 6)
                            .map((oid) => serialized[oid - 1]?.title)
                            .filter(Boolean),
                    }));
                    const incSchema =
                        scope === "workspace"
                            ? '{"assign":[{"to":"G1","items":[1,2]}],"newGroups":[{"name":"...","color":"blue","items":[3,{"id":4,"children":[5]},6]}],"ungrouped":[7]}'
                            : '{"assign":[{"to":"G1","items":[1,2]}],"newGroups":[{"name":"...","color":"blue","items":[3,{"id":4,"children":[5]},6]}]}';
                    const incSystem = [
                        "<guidance>",
                        guidance,
                        "</guidance>",
                        "",
                        "<protocol>",
                        investigateRule,
                        structuralContract,
                        `- Incremental routing: Route tabs (\`1..${n}\`) whose concrete topic matches an entry in \`existingGroups\` via \`assign\` (by \`to\` key), create focused \`newGroups\` for distinct new topics, ${scope === "workspace" ? "and leave isolated standalone tabs in `ungrouped`," : "covering every tab id `1..${n}`"} accounting for each id \`1..${n}\` exactly once.`,
                        `- Output contract: Return ONLY valid raw JSON matching ${incSchema} with no markdown fences or surrounding text.`,
                        "</protocol>",
                    ].join("\n");

                    const incRes = await runInvestigativeSession(cfg, {
                        system: incSystem,
                        initialUserObj: { existingGroups: catalog, tabs: tabsPayload },
                        rawEntries: sliceRawEntries,
                        signal,
                        onStatus,
                    });
                    const incParsed = extractBalancedJson(incRes.text);
                    if (!incParsed || typeof incParsed !== "object") {
                        throw createAiError("invalidResponse", "Invalid incremental JSON output", 200, {
                            endpoint: incRes.endpoint,
                            model: cfg.model,
                        });
                    }
                    const seenLocal = new Set();
                    const normLocal = createTreeItemNormalizer(n, configuredDepth, seenLocal);
                    const toOrig = (items) =>
                        (items || []).map((it) =>
                            it.folder
                                ? {
                                      folder: true,
                                      name: it.name,
                                      children: toOrig(it.children),
                                  }
                                : {
                                      id: origByLocal.get(it.id),
                                      children: toOrig(it.children),
                                  }
                        );
                    const keyMap = new Map(catalog.map((c, gi) => [c.key, existingGroups[gi]]));
                    const nameMap = new Map(existingGroups.map((g) => [g.name.toLowerCase(), g]));
                    const usedColors = new Set(existingGroups.map((g) => g.color));

                    for (const a of incParsed.assign ?? incParsed.existingAssignments ?? incParsed.assignments ?? []) {
                        if (!a || typeof a !== "object") continue;
                        const targetKey = String(a.to ?? a.key ?? a.treeKey ?? a.group ?? "").trim();
                        const targetGroup = keyMap.get(targetKey) || nameMap.get(targetKey.toLowerCase());
                        const overflow = [];
                        const localItems = normLocal(a.items ?? a.ids ?? a.tabs ?? [], 1, overflow);
                        const mapped = toOrig([...localItems, ...overflow]);
                        if (!mapped.length) continue;
                        if (targetGroup) {
                            targetGroup.items.push(...mapped);
                        } else {
                            const title = cleanStructuralTitle(a.name || targetKey);
                            const gObj = {
                                name: title || `${fallbackLabel} ${existingGroups.length + 1}`,
                                color: pickGroupColorName(a.color, usedColors, existingGroups.length),
                                items: mapped,
                            };
                            existingGroups.push(gObj);
                            nameMap.set(gObj.name.toLowerCase(), gObj);
                        }
                    }

                    const ungroupedOut = [];
                    for (const ng of incParsed.newGroups ?? incParsed.groups ?? []) {
                        if (!ng || typeof ng !== "object") continue;
                        const overflow = [];
                        const localItems = normLocal(ng.items ?? ng.ids ?? ng.tabs ?? [], 1, overflow);
                        const mapped = toOrig([...localItems, ...overflow]);
                        if (!mapped.length) continue;
                        const gName = cleanStructuralTitle(ng.name ?? ng.title ?? ng.label ?? "") || `${fallbackLabel} ${existingGroups.length + 1}`;
                        const same = nameMap.get(gName.toLowerCase());
                        if (same) {
                            same.items.push(...mapped);
                        } else {
                            const gObj = {
                                name: gName,
                                color: pickGroupColorName(ng.color, usedColors, existingGroups.length),
                                items: mapped,
                            };
                            existingGroups.push(gObj);
                            nameMap.set(gName.toLowerCase(), gObj);
                        }
                    }

                    const rawUng = incParsed.ungrouped ?? [];
                    if (Array.isArray(rawUng)) {
                        const overflow = [];
                        for (const u of flattenNormalizedFolders(toOrig([...normLocal(rawUng, 1, overflow), ...overflow]))) {
                            ungroupedOut.push(u);
                        }
                    }
                    for (let lid = 1; lid <= n; lid++) {
                        if (!seenLocal.has(lid)) {
                            ungroupedOut.push({ id: origByLocal.get(lid), children: [] });
                        }
                    }
                    return { groups: existingGroups, ungrouped: ungroupedOut, model: incRes.model };
                };

                // 默认单次全局视野推理；若模型自身输出窗口不足（截断/超时且 >=32 标签），自动对半降维兜底
                const runAdaptive = async (slice, liveGroups = null) => {
                    try {
                        return await executeSlice(slice, liveGroups);
                    } catch (err) {
                        if (
                            signal?.aborted ||
                            err?.name === "AbortError" ||
                            slice.length < 32 ||
                            (err?.ttCode !== "invalidResponse" && err?.ttCode !== "timeout")
                        ) {
                            throw err;
                        }
                        const mid = Math.ceil(slice.length / 2);
                        const first = await runAdaptive(slice.slice(0, mid), liveGroups);
                        const sharedGroups = liveGroups || first.groups;
                        const second = await runAdaptive(slice.slice(mid), sharedGroups);
                        return {
                            groups: sharedGroups,
                            ungrouped: [...first.ungrouped, ...second.ungrouped],
                            model: second.model || first.model,
                        };
                    }
                };

                if (serialized.length <= GLOBAL_BATCH_LIMIT) {
                    const result = await runAdaptive(serialized, null);
                    return {
                        groups: result.groups,
                        ungrouped: result.ungrouped,
                        model: result.model,
                        provider: cfg.provider,
                    };
                }

                const totalBatches = Math.ceil(serialized.length / GLOBAL_BATCH_LIMIT);
                const liveGroups = [];
                const allUngrouped = [];
                let activeModel = cfg.model;

                for (let b = 0; b < totalBatches; b++) {
                    throwIfAborted(signal);
                    const start = b * GLOBAL_BATCH_LIMIT;
                    const chunk = serialized.slice(start, start + GLOBAL_BATCH_LIMIT);
                    onProgress?.({
                        batchIndex: b + 1,
                        totalBatches,
                    });
                    const res = await runAdaptive(chunk, b === 0 ? null : liveGroups);
                    if (b === 0) liveGroups.push(...res.groups);
                    allUngrouped.push(...res.ungrouped);
                    activeModel = res.model || activeModel;
                }

                if (scope !== "workspace" && allUngrouped.length) {
                    liveGroups.push({
                        name: fallbackLabel,
                        color: pickGroupColorName("", new Set(liveGroups.map((g) => g.color)), liveGroups.length),
                        items: allUngrouped,
                    });
                    allUngrouped.length = 0;
                }

                return {
                    groups: liveGroups,
                    ungrouped: allUngrouped,
                    model: activeModel,
                    provider: cfg.provider,
                };
            },

            async renameTree({
                entries,
                locale = "",
                signal = null,
                onStatus = null,
            }) {
                const cfg = readConfig();
                if (!cfg.isConfigured) {
                    throw createAiError(cfg.missingReason, cfg.missingReason);
                }
                const list = Array.isArray(entries) ? entries : [];
                if (!list.length) {
                    throw createAiError("notEnoughTabs", "Need at least 1 tab");
                }

                const slicedList = list.slice(0, 200);
                const serialized = serializeTabEntries(slicedList);
                const effectiveLocale = resolvePromptLocaleKey(locale);
                const targetLangRule = resolveNamingLanguageRule(effectiveLocale);
                const systemPrompt = [
                    ...(cfg.prompt ? ["<guidance>", applyMaxDepthTemplate(cfg.prompt, null), "</guidance>", ""] : []),
                    "<task>",
                    "Adopt the mindset of a meticulous owner of this browser tab tree or virtual branch: infer the unified substantive topic or workflow intent across `tabs` and synthesize ONE specific, natural title.",
                    `- Language & style: Use ${targetLangRule}. Name the concrete core subject directly—never vague format/catch-all labels, no parenthetical notes or meta-prefixes, concise (~15 CJK chars or 2–6 words, counting foreign terms as single lexical units).`,
                    "</task>",
                    "<protocol>",
                    '- If unfamiliar projects, domain terms, or `unloaded` tabs prevent accurate naming, first respond with ONLY `{"investigate":{"readTabIds":[...],"search":["..."]}}` before naming.',
                    '- Output contract: Return ONLY valid raw JSON matching `{"name":"..."}` with no markdown fences or surrounding text.',
                    "</protocol>",
                ].join("\n");

                const res = await runInvestigativeSession(cfg, {
                    system: systemPrompt,
                    initialUserObj: { tabs: serialized },
                    rawEntries: slicedList,
                    signal,
                    onStatus,
                    maxRounds: 1,
                    initialTimeoutMs: 45000,
                    idleTimeoutMs: 35000,
                });

                const parsed = extractBalancedJson(res.text);
                const rawCandidate =
                    (parsed && typeof parsed === "object"
                        ? parsed.name ?? parsed.title ?? parsed.label ?? parsed.groupName ?? ""
                        : "") || res.text;
                const cleanName = cleanStructuralTitle(rawCandidate, { stripFieldLabel: true });
                if (!cleanName) {
                    const preview = sanitizeErrorPreview(res.text, 120);
                    throw createAiError(
                        "invalidResponse",
                        preview ? `Invalid tree name output: ${preview}` : "Empty model output",
                        200,
                        { endpoint: res.endpoint, model: cfg.model }
                    );
                }
                return { name: cleanName, model: res.model, provider: cfg.provider };
            },

            async reorganizeTree({
                entries,
                existingTrees = [],
                maxDepth = 4,
                locale = "",
                otherGroupLabel = "",
                signal = null,
                onStatus = null,
            }) {
                const cfg = readConfig();
                if (!cfg.isConfigured) {
                    throw createAiError(cfg.missingReason, cfg.missingReason);
                }
                const list = Array.isArray(entries) ? entries : [];
                const validExisting = (Array.isArray(existingTrees) ? existingTrees : []).filter(
                    (t) => t && typeof t.treeKey === "string" && t.treeKey.trim()
                );
                if (list.length < 1 || (list.length < 2 && !validExisting.length)) {
                    throw createAiError("notEnoughTabs", "Need at least 2 tabs");
                }

                const serializedTabs = serializeTabEntries(list);
                const serializedExisting = validExisting.map((ex) => ({
                    treeKey: ex.treeKey,
                    name: String(ex.name || "").trim().slice(0, 60),
                    tabs: (Array.isArray(ex.tabs) ? ex.tabs : []).slice(0, 10).map((st) => {
                        const item = { title: String(st.title || "").trim().slice(0, 120) };
                        const u = compactReadableUrl(st.url);
                        if (u) item.url = u;
                        return item;
                    }),
                }));

                const validKeySet = new Set(serializedExisting.map((ex) => ex.treeKey));
                const effectiveLocale = resolvePromptLocaleKey(locale);
                const targetLangRule = resolveNamingLanguageRule(effectiveLocale);
                const configuredDepth = readMaxDepthPref(maxDepth);
                const depthRuleText =
                    configuredDepth > 0
                        ? `up to ${configuredDepth} branch levels`
                        : "multi-level branches (unlimited depth)";
                const rawGuidance = cfg.prompt || getDefaultPrompt(effectiveLocale, configuredDepth);
                const guidance = applyMaxDepthTemplate(rawGuidance, configuredDepth);
                const fallbackLabel = otherGroupLabel || i18n?.strings?.ai?.otherGroup || "Other";

                const systemPrompt = [
                    "<guidance>",
                    guidance,
                    "</guidance>",
                    "",
                    "<protocol>",
                    '- Investigation tool: Whenever any tab\'s subject, domain terminology, project identity, or `unloaded` state cannot be determined with confidence from provided metadata, do NOT guess—first respond with ONLY `{"investigate":{"readTabIds":[...],"search":["..."]}}`, then produce the final JSON after receiving `investigationResults`.',
                    `- Reorganization routing: Evaluate \`tabs\` (\`1..${serializedTabs.length}\`). Route tabs whose concrete topic genuinely belongs to an entry in \`existingTrees\` into \`existingAssignments\` (by \`treeKey\`), and organize remaining tabs into focused \`newGroups\` tab trees.`,
                    `- Data-model semantics (${depthRuleText}): Each \`newGroups\` entry materializes as a top-level Virtual Branch root tab whose \`items\` are level-1 nodes—keep peer tabs flat as integer ids by default (never wrap peer tabs under an arbitrary regular tab), nest \`{"id":parentTabId,"children":[...]}\` only for genuine hub/overview/opener parent-child pages, and introduce nested Sub-Virtual Branches \`{"name":"...","items":[...]}\` (no \`id\`, no \`color\`) only when strictly needed for a substantial sub-cluster inside a large tree (flat peer tabs and sub-virtual branches may coexist in \`items\`).`,
                    `- Naming register: Use ${targetLangRule}; name the specific core topic concisely (~15 CJK chars or 2–6 words, counting foreign terms as single lexical units) without parenthetical notes.`,
                    "- Post-grouping ordering: Prioritize newest creation time (`openedAgo`) and highest visit count (`recentClicks`) as the primary sorting criteria—supplemented by `lastActive`, `active`, and logical workflow progression.",
                    `- Partition & output contract: Account for every tab id \`1..${serializedTabs.length}\` exactly once, and return ONLY valid raw JSON matching \`{"existingAssignments":[{"treeKey":"...","items":[1,2]}],"newGroups":[{"name":"...","color":"yellow|blue|green|purple|red|cyan|pink|orange|indigo|lime","items":[3,{"id":4,"children":[5]},6]},{"name":"...","color":"green","items":[7,8]}]}\` with no markdown fences or surrounding text.`,
                    "</protocol>",
                ].join("\n");

                const res = await runInvestigativeSession(cfg, {
                    system: systemPrompt,
                    initialUserObj: { tabs: serializedTabs, existingTrees: serializedExisting },
                    rawEntries: list,
                    signal,
                    onStatus,
                });

                const parsed = extractBalancedJson(res.text);
                const result = parsed
                    ? normalizeTreeReorganizeResult(parsed, list.length, validKeySet, configuredDepth, fallbackLabel)
                    : null;
                if (!parsed || !result) {
                    const preview = sanitizeErrorPreview(res.text, 120);
                    throw createAiError(
                        "invalidResponse",
                        preview ? `Invalid JSON structure: ${preview}` : "Missing valid reorganization output",
                        200,
                        { endpoint: res.endpoint, model: cfg.model }
                    );
                }
                return { ...result, model: res.model, provider: cfg.provider };
            },
        });
    };
})();
