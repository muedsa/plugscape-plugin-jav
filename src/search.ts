import type { SearchOptions, SearchResult } from "@plugscape/sdk";
import { LANG_PATH, SITE_URL } from "./consts.ts";
import { logInfo } from "./logger.ts";
import { asRows, type CardRow, cardsFromRows } from "./media.ts";
import { loadPage } from "./page.ts";
import { SEARCH_QUERY } from "./queries.ts";

const SEARCH_TITLE = "搜索结果";

/**
 * 站点搜索。TvBox 原插件只返回搜索页第一行卡片，这里保持同样的行为：
 * 第二页起返回空列表，避免把第一页结果重复展示成新的分页。
 */
export async function search(
  query: string,
  options?: SearchOptions,
): Promise<SearchResult> {
  const started = Date.now();
  const keyword = query.trim();
  if (!keyword) return { items: [], hasMore: false, title: SEARCH_TITLE };

  const page = options?.page ?? 1;
  if (page > 1) {
    logInfo("搜索只提供第一页，忽略后续页", { page });
    return { items: [], hasMore: false, title: SEARCH_TITLE };
  }

  const { data } = await loadPage(
    `${SITE_URL}${LANG_PATH}search?keyword=${encodeURIComponent(keyword)}`,
    `${SITE_URL}/`,
    SEARCH_QUERY,
  );
  const cardRows = data.cards.length > 0 ? data.cards : data.fallbackCards;
  const items = cardsFromRows(asRows<CardRow>(cardRows));

  logInfo("搜索完成", {
    keywordLength: keyword.length,
    items: items.length,
    ms: Date.now() - started,
  });
  return { items, hasMore: false, title: SEARCH_TITLE, layout: "wide" };
}
