"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    function available(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function installed() {
      setPrompt(null);
      setManual(false);
      trackEvent("app_installed");
    }
    const frame = requestAnimationFrame(() => {
      setManual(
        !matchMedia("(display-mode: standalone)").matches &&
          /iPhone|iPad|Android/.test(navigator.userAgent),
      );
    });
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", installed);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!manual && !prompt) return null;
  return (
    <button
      type="button"
      className="inline-flex h-10 items-center gap-1 rounded-lg border px-2 text-xs font-medium"
      aria-label="Install Get Resume AI"
      onClick={async () => {
        if (prompt) {
          setPrompt(null);
          try {
            await prompt.prompt();
            return;
          } catch {
            /* Show instructions below. */
          }
        }
        toast.info(
          "Open your browser’s Share or menu button and choose Add to Home Screen.",
        );
      }}
    >
      <Download className="size-4" />
      <span className="hidden sm:inline">Install app</span>
    </button>
  );
}
