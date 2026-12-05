import type { MediaRow, MediaSummary } from "@plugscape/sdk";
import { CARD_ASPECT, SITE_URL, VIDEO_PATH_PREFIX } from "./consts.ts";
import { absolutizeUrl, cleanText, splitTitle, toPath } from "./util.ts";

/** 列表页卡片的 DOM 提取结果。 */
export interface CardRow {
  href?: string | null;
  title?: string | null;
  cover?: string | null;
}

/** 查询结果里的栏目字段。 */
export interface SectionRow {
  title?: string | null;
  cards?: unknown;
  slides?: unknown;
}

/** 把查询返回的 null 或非数组值统一成数组。 */
export function asRows<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * 把卡片提取结果映射成宿主卡片。
 * 只接受作品详情地址，站点其他栏目（演员、类别、标签）的链接不会变成卡片；
 * 同一作品在「新发布」「最近添加」等栏目中重复出现时只保留第一张。
 */
export function cardsFromRows(rows: readonly CardRow[]): MediaSummary[] {
  const cards: MediaSummary[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const href = cleanText(row.href);
    if (!href) continue;

    const id = toPath(href);
    if (!id.startsWith(VIDEO_PATH_PREFIX)) continue;
    if (seen.has(id)) continue;

    const { title, subtitle } = splitTitle(cleanText(row.title));
    if (!title) continue;
    seen.add(id);

    const cover = cleanText(row.cover);
    cards.push({
      id,
      title,
      ...(subtitle ? { subtitle } : {}),
      ...(cover
        ? {
            cover: {
              url: absolutizeUrl(cover, SITE_URL),
              aspect: CARD_ASPECT,
            },
          }
        : {}),
    });
  }
  return cards;
}

/** 把栏目提取结果映射成一行；没有标题或卡片时返回 null。 */
export function sectionFromRow(
  row: Pick<SectionRow, "title" | "cards">,
  id: string,
): MediaRow | null {
  const title = cleanText(row.title);
  const items = cardsFromRows(asRows<CardRow>(row.cards));
  if (!title || items.length === 0) return null;
  return {
    id,
    title,
    layout: "wide",
    aspect: CARD_ASPECT,
    items,
  };
}
