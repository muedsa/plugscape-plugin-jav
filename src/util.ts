/** 与宿主和站点交互时共用的小工具。 */

const WHITESPACE = /[\s\u00a0]+/g;

/** 站点卡片标题用「 — 」分隔代号和作品名，这里按同一分隔符拆分。 */
export const TITLE_SEPARATOR = " — ";

/** 宿主 DOM 文本已经归一化，这里再做一次兜底，兼容测试与不同宿主实现。 */
export function cleanText(value: unknown): string {
  return typeof value === "string" ? value.replace(WHITESPACE, " ").trim() : "";
}

/**
 * 把「代号 — 作品名」拆成主标题和副标题。
 * 作品名本身可能还带「 — 」，与原插件一致只取第二段，多余的片段丢弃。
 */
export function splitTitle(text: string): {
  title: string;
  subtitle: string;
} {
  const parts = text.split(TITLE_SEPARATOR);
  return {
    title: (parts[0] ?? "").trim(),
    subtitle: parts.length > 1 ? (parts[1] ?? "").trim() : "",
  };
}

/** 从 `background-image:url('...')` 这类内联样式中取出地址。 */
const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/i;

export function cssBackgroundUrl(style: unknown): string {
  const text = cleanText(style);
  if (!text) return "";
  return CSS_URL.exec(text)?.[2]?.trim() ?? "";
}

/** 把相对地址补全为绝对地址，供宿主直接加载图片。 */
export function absolutizeUrl(value: string, base: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  try {
    return new URL(trimmed, `${base}/`).href;
  } catch {
    return trimmed;
  }
}

/** 只保留地址的路径部分，用作跨域名稳定的作品 ID。 */
export function toPath(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      return `${url.pathname}${url.search}`;
    }
  } catch {
    return trimmed;
  }
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

/** 百分号解码；编码不完整时退回原文。 */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * 读取查询参数的原样值（仍保持百分号编码）。
 * 外站播放接口要求把播放页地址里的 `poster` 参数原样传回，不能先解码再编码。
 */
export function rawQueryParam(url: string, name: string): string {
  const withoutHash = url.split("#")[0] ?? url;
  const start = withoutHash.indexOf("?");
  if (start < 0) return "";
  for (const part of withoutHash.slice(start + 1).split("&")) {
    const index = part.indexOf("=");
    const key = index < 0 ? part : part.slice(0, index);
    if (key === name) return index < 0 ? "" : part.slice(index + 1);
  }
  return "";
}

/** 分页链接里的页码，例如 `/cn/all?page=2` 得到 2。 */
const PAGE_PARAM = /[?&]page=(\d+)/;

export function pageNumberFromHref(href: string): number | null {
  const match = PAGE_PARAM.exec(href);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** 目录游标就是页码：空游标表示第一页，非法值同样回落到第一页。 */
export function parseCursor(cursor: string | undefined): number {
  const page = Number(cursor ?? "1");
  return Number.isInteger(page) && page > 0 ? page : 1;
}
