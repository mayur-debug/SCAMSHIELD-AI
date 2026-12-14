import { decodeState, type Preferences } from "./policy";
import type { Request, Response } from "./protocol";

export function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing interface element.");
  return node as T;
}
export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}
export async function requestRaw(message: Request) {
  let response: Response;
  try {
    response = (await chrome.runtime.sendMessage(message)) as Response;
  } catch {
    throw new Error(
      "Extension storage could not be reached. Reload the extension and try again. Scanning works without saving.",
    );
  }
  if (!response?.ok)
    throw new Error(response?.error ?? "Extension request failed.");
  return response;
}
export async function request(message: Request) {
  return decodeState((await requestRaw(message)).state);
}
export function applyTheme(theme: Preferences["theme"]) {
  document.documentElement.dataset.theme = theme;
}
export function download(data: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = node("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function friendlyCategory(category: string) {
  return category === "very-high"
    ? "Very high"
    : category[0]?.toUpperCase() + category.slice(1);
}
export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The action could not be completed.";
}
