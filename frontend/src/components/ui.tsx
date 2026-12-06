import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#E4E4E7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
        className
      )}
      {...props}
    />
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm",
        variant === "primary" && "bg-[#2563EB] text-white hover:bg-[#1D4ED8]",
        variant === "secondary" &&
          "border border-[#E4E4E7] bg-white text-[#09090B] hover:bg-[#F4F4F5]",
        variant === "ghost" && "text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#09090B]",
        className
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-3 text-sm text-[#09090B] placeholder:text-[#A1A1AA] transition-colors duration-150 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15",
        className
      )}
      {...props}
    />
  );
}

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "neutral" | "blue" | "emerald" | "amber" | "rose";
}

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        tone === "neutral" && "bg-[#F4F4F5] text-[#52525B]",
        tone === "blue" && "bg-blue-50 text-[#2563EB]",
        tone === "emerald" && "bg-emerald-50 text-[#059669]",
        tone === "amber" && "bg-amber-50 text-[#D97706]",
        tone === "rose" && "bg-rose-50 text-[#E11D48]",
        className
      )}
      {...props}
    />
  );
}
