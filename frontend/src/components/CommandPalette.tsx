import { useEffect, useState } from "react";
import { Bot, Command, Layers, Search, Terminal, X } from "lucide-react";
import { useI18n } from "../lib/i18n";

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
}

export function CommandPalette({ open, onClose, actions }: CommandPaletteProps) {
  const { pick } = useI18n();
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
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-24 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-black/10 bg-white/95 text-[#141413] shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-center gap-2.5 border-b border-black/[0.06] px-4 py-3.5">
          <Search className="h-4 w-4 text-[#6E6E73]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={pick("Search commands or workspaces… (Esc)", "搜尋指令或工作區… (Esc 關閉)")}
            className="flex-1 bg-transparent text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[#6E6E73] hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E6E73]">
              {pick("No matching commands", "找不到符合的指令")}
            </div>
          ) : (
            filtered.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  act.onSelect();
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left text-xs transition hover:bg-black/[0.04] cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  {act.group === "AI Copilot" || act.group === "AI Agent" ? (
                    <Bot className="h-3.5 w-3.5 text-[#141413]" />
                  ) : act.group === "Collection Core" ? (
                    <Terminal className="h-3.5 w-3.5 text-sky-600" />
                  ) : (
                    <Layers className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  <div>
                    <div className="font-medium text-[#141413]">{act.label}</div>
                    <div className="text-[11px] text-[#6E6E73]">{act.hint}</div>
                  </div>
                </div>
                <span className="rounded-full border border-black/10 px-2 py-0.5 text-[10px] text-[#6E6E73]">
                  {act.group}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#FAF9F5] px-4 py-2 text-[11px] text-[#6E6E73]">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" />K {pick("Command Menu", "快速指令")}
          </span>
          <span>Harbourline & Collection Core</span>
        </div>
      </div>
    </div>
  );
}
