import { useEffect, useState } from "react";
import { Bot, Command, Layers, Search, Terminal, X } from "lucide-react";

export interface CommandPaletteAction {
  id: string;
  label: string;
  hint: string;
  group: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  actions: CommandPaletteAction[];
  dark?: boolean;
}

export function CommandPalette({ open, onClose, actions, dark }: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = actions.filter(
    (a) =>
      !q ||
      a.label.toLowerCase().includes(q) ||
      a.hint.toLowerCase().includes(q) ||
      a.group.toLowerCase().includes(q)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl ${
          dark
            ? "border-cyan-500/25 bg-[#0C1220]/95 text-slate-100"
            : "border-slate-200/90 bg-white/95 text-slate-900"
        }`}
      >
        <div
          className={`flex items-center gap-2.5 border-b px-4 py-3 ${
            dark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="輸入指令、工作區或動作... (Esc 關閉)"
            className="flex-1 bg-transparent text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-500/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">找不到符合的指令</div>
          ) : (
            filtered.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  act.onSelect();
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition cursor-pointer ${
                  dark ? "hover:bg-slate-800/90" : "hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {act.group === "AI Copilot" ? (
                    <Bot className="h-3.5 w-3.5 text-indigo-500" />
                  ) : act.group === "Collection Core" ? (
                    <Terminal className="h-3.5 w-3.5 text-cyan-500" />
                  ) : (
                    <Layers className="h-3.5 w-3.5 text-blue-500" />
                  )}
                  <div>
                    <div className="font-medium">{act.label}</div>
                    <div className="text-[11px] text-slate-400">{act.hint}</div>
                  </div>
                </div>
                <span className="rounded-md border border-slate-500/20 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  {act.group}
                </span>
              </button>
            ))
          )}
        </div>

        <div
          className={`flex items-center justify-between border-t px-4 py-2 text-[11px] text-slate-400 ${
            dark ? "border-slate-800 bg-slate-950/60" : "border-slate-100 bg-slate-50"
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" />K 快速指令面板
          </span>
          <span>Harbourline & Collection Core v3.0</span>
        </div>
      </div>
    </div>
  );
}
