import type { MediaRow } from "@plugscape/sdk";
import { CARD_ASPECT, LANG_PATH, SITE_URL } from "./consts.ts";
import { logInfo, logWarn } from "./logger.ts";
import {
  asRows,
  type CardRow,
  cardsFromRows,
  type SectionRow,
  sectionFromRow,
} from "./media.ts";
import { loadPage } from "./page.ts";
import { HOME_QUERY } from "./queries.ts";

/** 轮播区在站点上没有标题，原 TvBox 插件同样把它固定成「精选」。 */
const FEATURED_ROW_TITLE = "精选";

/**
 * 把首页区块映射成栏目。
 * 带轮播的区块生成「精选」，其余区块使用自己的栏目标题；
 * 由脚本渲染的推荐区块取不到链接和标题，会被自然跳过。
 */
function rowsFromSections(
  sections: readonly SectionRow[],
  prefix: string,
): MediaRow[] {
  const rows: MediaRow[] = [];
  for (const section of sections) {
    const featured = cardsFromRows(asRows<CardRow>(section.slides));
    if (featured.length > 0) {
      rows.push({
        id: `${prefix}-${rows.length + 1}`,
        title: FEATURED_ROW_TITLE,
        layout: "wide",
        aspect: CARD_ASPECT,
        items: featured,
      });
      continue;
    }

    const row = sectionFromRow(
      { title: section.title, cards: section.cards },
      `${prefix}-${rows.length + 1}`,
    );
    if (row) rows.push(row);
  }
  return rows;
}

/** 插件首页：解析站点首页的精选轮播和各个卡片栏目。 */
export async function home(): Promise<{ rows: MediaRow[] }> {
  const started = Date.now();
  const { data } = await loadPage(
    `${SITE_URL}${LANG_PATH}`,
    `${SITE_URL}/`,
    HOME_QUERY,
  );

  let rows = rowsFromSections(asRows<SectionRow>(data.rows), "home");
  if (rows.length === 0) {
    // 模板容器层级调整时仍使用同一响应里的回退查询结果。
    logWarn("首页主栏目选择器无结果，尝试回退选择器");
    rows = rowsFromSections(
      asRows<SectionRow>(data.fallbackRows),
      "home-fallback",
    );
  }

  if (rows.length === 0) {
    logWarn("首页未解析到栏目");
    return { rows: [] };
  }

  logInfo("首页加载完成", {
    rows: rows.length,
    items: rows.reduce((total, row) => total + row.items.length, 0),
    ms: Date.now() - started,
  });
  return { rows };
}
