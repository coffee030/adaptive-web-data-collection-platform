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
  dark?: boolean;
}

function ToolCallCard({ card, dark }: { card: CopilotToolCallCard; dark?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const statusTone =
    card.status === "ok"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
      : card.status === "forbidden"
        ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300"
        : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300";

  return (
    <div
      className={`rounded-xl border text-xs transition-all ${
        dark
          ? "border-slate-700/80 bg-slate-900/90 text-slate-200"
          : "border-slate-200/90 bg-slate-50/90 text-slate-800"
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span className="truncate font-mono font-semibold">{card.tool_name}</span>
          <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${statusTone}`}>
            {card.status === "ok" ? (
              <CheckCircle2 className="h-2.5 w-2.5" />
            ) : (
              <ShieldAlert className="h-2.5 w-2.5" />
            )}
            {card.status === "ok" ? "MCP OK" : card.status === "forbidden" ? "403 RBAC" : "ERR"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
          <span className="font-mono">{card.duration_ms}ms</span>
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </div>
      </button>

      <div
        className={`border-t px-3 py-1.5 text-[11px] ${
          dark ? "border-slate-800 text-slate-400" : "border-slate-200/70 text-slate-600"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-indigo-500">{card.http_endpoint}</span>
          <span className="truncate">{card.summary}</span>
        </div>
        {Object.keys(card.arguments || {}).length > 0 && (
          <div className="mt-1 truncate font-mono text-[10px] opacity-80">
            args: {JSON.stringify(card.arguments)}
          </div>
        )}
      </div>

      {expanded && card.data !== null && card.data !== undefined && (
        <pre
          className={`max-h-48 overflow-auto border-t p-2.5 font-mono text-[10px] leading-relaxed ${
            dark
              ? "border-slate-800 bg-black/50 text-emerald-300"
              : "border-slate-200 bg-slate-900 text-emerald-300"
          }`}
        >
          {JSON.stringify(card.data, null, 2)}
        </pre>
      )}
    </div>
  );
}

export function CopilotSidebar({ open, onClose, user, dark }: CopilotSidebarProps) {
  const isCore = user.allowed_workspaces.includes("core");
  const [tools, setTools] = useState<CopilotToolSpec[]>([]);
  const [llmMeta, setLlmMeta] = useState<{
    configured: boolean;
    provider: string;
    model: string;
    auto_detected: boolean;
  } | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    api
      .copilotTools()
      .then((res) => {
        setTools(res.tools);
        setLlmMeta({
          configured: res.configured,
          provider: res.provider,
          model: res.model,
          auto_detected: res.auto_detected,
        });
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, sending]);

  if (!open) return null;

  const quickPrompts = isCore
    ? [
        "列出所有已批核嘅 Collection Core 資料來源同最新任務",
        "即時檢查所有 Proxy 節點健康狀況同延遲",
        "列出所有排程任務 (Scheduled Jobs) 同最新擷取記錄",
      ]
    : [
        "查下我哋公司而家有邊啲已核實嘅 Track B 商業報價？",
        "幫我分析「香港精品咖啡」，預算 HK$20,000，目標轉化",
        "用確定性公式計下 50,000 觀看、CTR 2%、CVR 3%、客單價 $350、廣告費 $8,000 嘅 ROAS",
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
          content: `呼叫 AI Copilot 失敗：${err instanceof Error ? err.message : "未知錯誤"}`,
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
      <div
        className={`flex h-full w-full max-w-md flex-col border-l shadow-2xl ${
          dark
            ? "border-cyan-500/20 bg-[#090D16]/95 text-slate-100 backdrop-blur-xl"
            : "border-slate-200 bg-white/95 text-slate-900 backdrop-blur-xl"
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b px-4 py-3.5 ${
            dark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-sm">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                AI Copilot · MCP Control
                <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              </div>
              <div className="text-[11px] text-slate-400">
                {llmMeta?.configured
                  ? `${llmMeta.provider} · ${llmMeta.model}${llmMeta.auto_detected ? " (Auto)" : ""}`
                  : "未配置 LLM_API_KEY"}
                {" · "}
                {tools.length} scoped MCP tools
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-500/10 hover:text-slate-200 cursor-pointer"
            aria-label="Close AI Copilot"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Banner */}
        <div
          className={`border-b px-4 py-2 text-[11px] ${
            dark
              ? "border-slate-800/80 bg-slate-900/60 text-slate-400"
              : "border-slate-100 bg-slate-50 text-slate-600"
          }`}
        >
          權限邊界 (RBAC)：
          <span className="font-mono font-medium text-indigo-500">
            {isCore ? `${user.role} (Collection Core)` : `company_id=${user.company_id}`}
          </span>
          · 所有工具經 HTTP MCP 執行，絕不直連資料庫。
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {turns.length === 0 && (
            <div className="space-y-3 pt-4">
              <div className="text-center">
                <Sparkles className="mx-auto h-7 w-7 text-indigo-500/80" />
                <p className="mt-2 text-sm font-medium">用廣東話或英文直接指揮平台</p>
                <p className="mt-1 text-xs text-slate-400">
                  AI 會即時調用你權限內嘅 MCP 工具，並顯示每步工具名稱、參數同真實回傳數據。
                </p>
              </div>
              <div className="space-y-2 pt-2">
                {quickPrompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendMessage(p)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition cursor-pointer ${
                      dark
                        ? "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-cyan-500/40 hover:bg-slate-800/80"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40"
                    }`}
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
              className={`flex flex-col gap-2 ${
                turn.role === "user" ? "items-end" : "items-start"
              }`}
            >
              {turn.tool_calls && turn.tool_calls.length > 0 && (
                <div className="w-full space-y-2">
                  {turn.tool_calls.map((tc, i) => (
                    <ToolCallCard key={`${turn.id}-tc-${i}`} card={tc} dark={dark} />
                  ))}
                </div>
              )}
              <div
                className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  turn.role === "user"
                    ? "bg-indigo-600 text-white"
                    : dark
                      ? "border border-slate-800 bg-slate-900/90 text-slate-100"
                      : "border border-slate-200 bg-slate-50 text-slate-800"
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
            <div className="flex items-center gap-2 text-xs text-indigo-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              正在規劃並執行 Scoped MCP 工具…
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className={`border-t p-3 ${dark ? "border-slate-800 bg-[#070B12]" : "border-slate-200 bg-white"}`}
        >
          <div className="flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="輸入指令，例如：查下所有已核實報價 / 檢查 Proxy..."
              className={`h-10 flex-1 rounded-xl border px-3 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                dark
                  ? "border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500"
                  : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
              }`}
              disabled={sending}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:opacity-40 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
