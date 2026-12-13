import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import {
  api,
  type CopilotToolCallCard,
  type CopilotToolSpec,
  type UserProfile,
} from "../lib/api";
import { useI18n } from "../lib/i18n";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  model?: string;
  tool_calls?: CopilotToolCallCard[];
}

interface CopilotSidebarProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
}

function ToolCallCard({ card }: { card: CopilotToolCallCard }) {
  const [expanded, setExpanded] = useState(false);
  const statusTone =
    card.status === "ok"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : card.status === "forbidden"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-amber-200 bg-amber-50 text-amber-700";

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-[#FAF9F5] text-xs text-[#141413]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span className="truncate font-mono font-semibold">{card.tool_name}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${statusTone}`}
          >
            {card.status === "ok" ? (
              <CheckCircle2 className="h-2.5 w-2.5" />
            ) : (
              <ShieldAlert className="h-2.5 w-2.5" />
            )}
            {card.status === "ok" ? "OK" : card.status === "forbidden" ? "403" : "ERR"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-[#6E6E73]">
          <span className="font-mono">{card.duration_ms}ms</span>
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </button>

      <div className="border-t border-black/[0.06] px-3 py-1.5 text-[11px] text-[#6E6E73]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-indigo-600">{card.http_endpoint}</span>
          <span className="truncate">{card.summary}</span>
        </div>
      </div>

      {expanded && card.data !== null && card.data !== undefined && (
        <pre className="max-h-48 overflow-auto rounded-b-2xl border-t border-black/[0.06] bg-[#141413] p-2.5 font-mono text-[10px] leading-relaxed text-emerald-300">
          {JSON.stringify(card.data, null, 2)}
        </pre>
      )}
    </div>
  );
}

export function CopilotSidebar({ open, onClose, user }: CopilotSidebarProps) {
  const { pick } = useI18n();
  const isCore = user.allowed_workspaces.includes("core");
  const [tools, setTools] = useState<CopilotToolSpec[]>([]);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [llmMeta, setLlmMeta] = useState<{
    configured: boolean;
    provider: string;
    model: string;
  } | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;

  useEffect(() => {
    setTurns([]);
    setInput("");
    setToolsError(null);
  }, [user.username]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setToolsError(null);
    api
      .copilotTools()
      .then((res) => {
        setTools(res.tools);
        setLlmMeta({
          configured: res.configured,
          provider: res.provider,
          model: res.model,
        });
      })
      .catch((err) => {
        setToolsError(
          err instanceof Error
            ? err.message
            : pickRef.current("Failed to load AI Copilot tools", "無法載入 AI 助手工具")
        );
      });
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, sending]);

  if (!open) return null;

  const quickPrompts = isCore
    ? [
        pick(
          "List active sources and recent jobs",
          "列出所有資料來源及最新爬蟲任務"
        ),
        pick(
          "Check proxy node health and latency",
          "即時檢查所有 Proxy 節點健康及延遲"
        ),
        pick(
          "List scheduled jobs and worker capacity",
          "查看自動化排程及 Worker 狀態"
        ),
      ]
    : [
        pick(
          "List our verified commercial creator quotes",
          "查詢我哋公司已確認嘅 KOL 報價"
        ),
        pick(
          "Analyze 'HK specialty coffee' with HK$20,000 budget for conversions",
          "幫我分析「香港精品咖啡」，預算 HK$20,000，目標轉化"
        ),
        pick(
          "Compute ROAS for 50,000 views, 2% CTR, 3% CVR, HK$350 AOV, HK$8,000 spend",
          "計下 50,000 觀看、CTR 2%、CVR 3%、客單價 $350、預算 $8,000 嘅 ROAS"
        ),
      ];

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: "user", content: trimmed };
    const historyPayload = turns.slice(-6).map((t) => ({ role: t.role, content: t.content }));
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setSending(true);
    try {
      const res = await api.copilotChat(trimmed, historyPayload);
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          provider: res.provider,
          model: res.model,
          tool_calls: res.tool_calls,
        },
      ]);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: pick(
            `AI Agent request failed: ${err instanceof Error ? err.message : "Unknown error"}`,
            `AI Agent 執行失敗：${err instanceof Error ? err.message : "未知錯誤"}`
          ),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-black/10 bg-white/95 text-[#141413] shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-center justify-between border-b border-black/[0.07] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#141413] text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                {pick("AI Agent", "AI 智能代理")}
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    llmMeta?.configured ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
              </div>
              <div className="text-[11px] text-[#6E6E73]">
                {llmMeta?.configured
                  ? `${llmMeta.provider} · ${llmMeta.model}`
                  : pick("LLM key required in .env", "需於 .env 設定 LLM 金鑰")}
                {" · "}
                {tools.length} {pick("tools", "項工具")}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#6E6E73] transition hover:bg-black/5 hover:text-[#141413] cursor-pointer"
            aria-label={pick("Close AI Agent", "關閉 AI Agent")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {toolsError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {toolsError}
            </div>
          )}
          {turns.length === 0 && (
            <div className="space-y-4 pt-4">
              <div className="text-center">
                <Sparkles className="mx-auto h-7 w-7 text-[#141413]/70" />
                <p className="mt-2 font-editorial text-2xl text-[#141413]">
                  {pick("Ask AI Agent", "向 AI Agent 發出指令")}
                </p>
              </div>
              <div className="space-y-2">
                {quickPrompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendMessage(p)}
                    className="w-full rounded-2xl border border-black/[0.08] bg-[#FAF9F5] px-3.5 py-2.5 text-left text-xs text-[#141413] transition hover:border-black/25 hover:bg-white cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col gap-2 ${turn.role === "user" ? "items-end" : "items-start"}`}
            >
              {turn.tool_calls && turn.tool_calls.length > 0 && (
                <div className="w-full space-y-2">
                  {turn.tool_calls.map((tc, i) => (
                    <ToolCallCard key={`${turn.id}-tc-${i}`} card={tc} />
                  ))}
                </div>
              )}
              <div
                className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                  turn.role === "user"
                    ? "bg-[#141413] text-white"
                    : "border border-black/[0.08] bg-[#FAF9F5] text-[#141413]"
                }`}
              >
                {turn.content}
                {turn.model && (
                  <div className="mt-1.5 font-mono text-[10px] opacity-60">
                    {turn.provider} · {turn.model}
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#6E6E73]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {pick("Executing scoped tools…", "正在執行工具…")}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="border-t border-black/[0.07] bg-white p-3.5">
          <div className="flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={pick(
                "Ask to analyze a market, compute ROAS, or check sources…",
                "輸入指令，例如分析市場、計算 ROAS 或檢查節點…"
              )}
              className="h-10 flex-1 rounded-full border border-black/10 bg-[#FAF9F5] px-4 text-xs text-[#141413] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-black/15"
              disabled={sending}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#141413] text-white transition hover:bg-[#272725] disabled:opacity-40 cursor-pointer"
              aria-label={pick("Send message", "發送訊息")}
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
