import { logWarn } from "./logger.ts";
import { cleanText } from "./util.ts";

/**
 * 详情页播放器参数中的一集。
 * `url` 是外站播放页地址，形如 `https://<播放域名>/e/<编号>?poster=<编码后的封面地址>`。
 */
export interface PlayerEpisode {
  /** 站点给出的集数编号，从 1 开始。 */
  number: number;
  /** 站点给出的集名，可能是空字符串。 */
  name: string;
  url: string;
}

/** `x-data` 里剧集数组的起始标记。 */
const JSON_PARSE_PREFIX = "JSON.parse('";
/** 站点把 JSON 里的引号写成 `\u0022`，先还原成引号才能解析。 */
const ESCAPED_QUOTE = /\\u0022/g;
/** JSON.parse 之后字符串里还会残留一层 `\/`，需要单独还原。 */
const ESCAPED_SLASH = /\\\//g;

/** 归一化一集；缺少播放地址的条目没有意义，直接丢弃。 */
function normalizeEpisode(value: unknown, index: number): PlayerEpisode | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { number?: unknown; name?: unknown; url?: unknown };

  const url =
    typeof raw.url === "string"
      ? raw.url.replace(ESCAPED_SLASH, "/").trim()
      : "";
  if (!url) return null;

  const number =
    typeof raw.number === "number" &&
    Number.isInteger(raw.number) &&
    raw.number > 0
      ? raw.number
      : index + 1;
  const name = typeof raw.name === "string" ? cleanText(raw.name) : "";
  return { number, name, url };
}

/**
 * 解析详情页播放器参数里的剧集列表。
 *
 * 站点把剧集写在 `.watch__main` 的 `x-data` 里：
 * `player(JSON.parse('[...]'), 作品编号, 作品代号, 推荐接口, 会话标识)`。
 * 内嵌的 JSON 经过两层转义（HTML 属性里的 `\u0022` 与字符串里的 `\/`），
 * 这里按 TvBox 原插件的方式先还原引号、再交给 JSON.parse、最后还原斜杠。
 *
 * 解析失败返回空数组，由调用方决定回退方式（详情页仍可展示，取流会再试一次）。
 */
export function readPlayerEpisodes(xData: unknown): PlayerEpisode[] {
  const text = cleanText(xData);
  const start = text.indexOf(JSON_PARSE_PREFIX);
  if (start < 0) return [];

  const from = start + JSON_PARSE_PREFIX.length;
  // 剧集数组以 `')` 结束，之后的参数是普通的单引号字符串，不会被误判。
  const end = text.indexOf("')", from);
  if (end < 0) return [];

  const raw = text.slice(from, end).replace(ESCAPED_QUOTE, '"');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    logWarn("播放器参数不是有效 JSON", { length: raw.length });
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const episodes: PlayerEpisode[] = [];
  parsed.forEach((value, index) => {
    const episode = normalizeEpisode(value, index);
    if (episode) episodes.push(episode);
  });
  return episodes;
}
