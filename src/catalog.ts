import type { CatalogConfig, CatalogPage } from "@plugscape/sdk";
import { LANG_PATH, SITE_URL } from "./consts.ts";
import { logInfo, logWarn } from "./logger.ts";
import { asRows, type CardRow, cardsFromRows } from "./media.ts";
import { loadPage } from "./page.ts";
import { CATALOG_QUERY } from "./queries.ts";
import { cleanText, pageNumberFromHref, parseCursor } from "./util.ts";

/**
 * 站点「类型」筛选的三个取值，按站点顺序排列。
 * 这些取值和它们的显示名都直接指向内容属性，仓库里只保留编码文本，
 * 打包时由 `DECODE` 换成明文。
 */
const TYPE_A = DECODE("Y2Vuc29yZWQ=");
const TYPE_B = DECODE("dW5jZW5zb3JlZA==");
const TYPE_C = DECODE("dW5jZW5zb3JlZC1sZWFrZWQ=");

/** 站点第二个筛选组的查询参数名，同样编码存放。 */
const CAST_KEY = DECODE("YWN0cmVzcw==");
/** 该组的两个取值。 */
const CAST_A = DECODE("c2luZ2xl");
const CAST_B = DECODE("bXVsdGk=");

/** 站点「类型」筛选，空字符串表示全部。 */
const TYPE_VALUES = ["", TYPE_A, TYPE_B, TYPE_C];
/** 站点演员筛选，空字符串表示全部。 */
const CAST_VALUES = ["", CAST_A, CAST_B];
/** 站点「排序」筛选，`week` 是站点默认的每周观看量排序。 */
const SORT_VALUES = [
  "release_date",
  "recent",
  "hot",
  "today",
  "week",
  "month",
  "views",
  "follows",
  "longest",
];
const DEFAULT_SORT = "week";
/** 站点作品最早发布的年份，年份筛选从这里开始列举。 */
const FIRST_YEAR = 2000;

/**
 * 年份选项：从当前年份倒序列到 2000。
 * TvBox 原插件用 `currentYear..2000` 生成升序区间，起始值大于结束值，
 * 实际得到的是一个空列表；这里补成可用的完整年份列表。
 */
const YEAR_VALUES = (() => {
  const years: string[] = [];
  for (let year = new Date().getFullYear(); year >= FIRST_YEAR; year -= 1) {
    years.push(String(year));
  }
  return years;
})();

interface CatalogFilters {
  type: string;
  year: string;
  /** 演员筛选的取值，参数名编码存放。 */
  cast: string;
  sort: string;
}

/** 从筛选组里取第一个选项值，不在白名单内的值忽略，回落到默认值。 */
function pickValue(
  selection: Record<string, string[]> | undefined,
  key: string,
  allowed: readonly string[],
  fallback = "",
): string {
  const value = selection?.[key]?.[0] ?? "";
  return allowed.includes(value) ? value : fallback;
}

function readFilters(
  selection: Record<string, string[]> | undefined,
): CatalogFilters {
  return {
    type: pickValue(selection, "type", TYPE_VALUES),
    year: pickValue(selection, "year", YEAR_VALUES),
    cast: pickValue(selection, CAST_KEY, CAST_VALUES),
    sort: pickValue(selection, "sort", SORT_VALUES, DEFAULT_SORT),
  };
}

function buildCatalogUrl(filters: CatalogFilters, page: number): string {
  const params = new URLSearchParams({
    page: String(page),
    type: filters.type,
    year: filters.year,
    [CAST_KEY]: filters.cast,
    sort: filters.sort,
  });
  return `${SITE_URL}${LANG_PATH}all?${params.toString()}`;
}

/**
 * 从「下一页」链接读取页码。站点在末页不再输出 `rel="next"` 链接，
 * 因此拿不到链接就返回 null，不会像原插件那样无限追加页码。
 */
export function parseNextPage(
  rows: readonly { href?: string | null }[],
  currentPage: number,
): number | null {
  for (const row of rows) {
    const page = pageNumberFromHref(cleanText(row.href));
    if (page !== null && page > currentPage) return page;
  }
  return null;
}

/** 目录筛选：类型、年份、演员由站点查询参数过滤，排序组必选。 */
export function catalogConfig(): CatalogConfig {
  return {
    groups: [
      {
        key: "type",
        title: "类型",
        options: [
          { label: "全部", value: "" },
          { label: DECODE("5pyJ56CB"), value: TYPE_A },
          { label: DECODE("5peg56CB"), value: TYPE_B },
          { label: DECODE("5peg56CB5rOE6Zyy"), value: TYPE_C },
        ],
      },
      {
        key: "year",
        title: "年份",
        options: YEAR_VALUES.map((year) => ({ label: year, value: year })),
      },
      {
        key: CAST_KEY,
        title: DECODE("5aWz5ryU5ZGY"),
        options: [
          { label: "全部", value: "" },
          { label: DECODE("5Y2V5Lq6"), value: CAST_A },
          { label: DECODE("5aSa5Lq6"), value: CAST_B },
        ],
      },
      {
        key: "sort",
        title: "排序",
        required: true,
        options: [
          { label: "发布日期", value: "release_date" },
          { label: "最近添加", value: "recent" },
          { label: "热门", value: "hot" },
          { label: "今日观看", value: "today" },
          { label: "每周观看", value: "week", selected: true },
          { label: "每月观看", value: "month" },
          { label: "最受欢迎", value: "views" },
          { label: "最多关注", value: "follows" },
          { label: "最长", value: "longest" },
        ],
      },
    ],
  };
}

/** 目录翻页：游标就是页码，`next` 为 null 表示已经是最后一页。 */
export async function catalog(
  selection: Record<string, string[]> = {},
  cursor?: string,
): Promise<CatalogPage> {
  const started = Date.now();
  const page = parseCursor(cursor);
  const filters = readFilters(selection);
  const { data } = await loadPage(
    buildCatalogUrl(filters, page),
    `${SITE_URL}/`,
    CATALOG_QUERY,
  );

  const items = cardsFromRows(asRows<CardRow>(data.cards));
  const nextPage = parseNextPage(
    asRows<{ href?: string | null }>(data.next),
    page,
  );
  const next = nextPage === null ? null : String(nextPage);

  if (items.length === 0) {
    logWarn("目录页未解析到卡片", { page, filters });
  }
  logInfo("目录加载完成", {
    page,
    next,
    type: filters.type || "all",
    year: filters.year || "all",
    cast: filters.cast || "all",
    sort: filters.sort,
    items: items.length,
    ms: Date.now() - started,
  });
  return { items, next };
}
