import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

export const STATUS_LABEL: Record<JobStatus, string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Done",
  failed: "Failed",
};

export const TOOL_LABEL: Record<string, string> = {
  upload: "Uploaded",
  remove_bg: "Background removed",
  white_bg: "White background",
  bg_color: "Colour background",
  bg_scene: "Generated background",
  bg_image: "Image background",
  erase: "Erased",
  fill: "Filled",
  upscale: "Upscaled",
  expand: "Expanded",
  generate: "Generated",
};

export const BATCH_TOOL_LABEL: Record<string, string> = {
  remove_bg: "Remove background",
  white_bg: "White background",
  upscale: "Upscale 2×",
};

/** One line saying what a job does. */
export function describeJob(tool: string, params: Record<string, unknown>): string {
  switch (tool) {
    case "remove_bg":
      return "Remove background";
    case "white_bg":
      return "White background";
    case "bg_color":
      return String(params.color).toLowerCase() === "#ffffff"
        ? "White background"
        : `Colour background ${String(params.color)}`;
    case "bg_scene":
      return `Background: ${String(params.prompt)}`;
    case "bg_image":
      return `Background: ${String(params.background)}`;
    case "erase":
      return "Erase";
    case "fill":
      return `Fill: ${String(params.prompt)}`;
    case "upscale":
      return `Upscale ${String(params.factor)}×`;
    case "expand": {
      const framing = params.ratio ? `Expand to ${String(params.ratio)}` : "Expand with padding";
      return params.prompt ? `${framing}: ${String(params.prompt)}` : framing;
    }
    default:
      return String(params.prompt ?? tool);
  }
}

/** Reloads the route's data every couple of seconds while `active`. */
export function useRefreshWhile(active: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void router.invalidate(), 1500);
    return () => clearInterval(timer);
  }, [active, router]);
}

export function errorMessage(cause: unknown): string {
  if (cause instanceof Error) {
    try {
      const issues = JSON.parse(cause.message) as { message?: string }[];
      if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
    } catch {
      // Not a validation error's list.
    }
    return cause.message;
  }
  return "That didn't work";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
