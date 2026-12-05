import type { DomQueries } from "@plugscape/sdk";

/**
 * 站点页面结构对应的宿主 DOM 查询。
 * 选择器按站点 2026-12 的中文版结构编写，并保留结构变化时的回退查询。
 */

/** 列表卡片共用的提取字段。 */
export const CARD_FIELDS = {
  href: { select: ".card__poster a", read: "attr", attr: "href" },
  title: { select: ".card__body .card__title", read: "text" },
  cover: {
    select: ".card__poster img.card__img",
    read: "attr",
    attr: ["src", "data-src"],
  },
} as const;

/** 首页顶部的精选轮播图，结构与网格卡片不同。 */
const FEATURED_FIELDS = {
  href: { select: ".featured .card__link", read: "attr", attr: "href" },
  title: { select: ".featured .featured__title", read: "text" },
  cover: {
    select: ".featured .featured__poster img.featured__img",
    read: "attr",
    attr: ["src", "data-src"],
  },
} as const;

const SECTION_FIELDS = {
  title: { select: ".section__head .section__title", read: "text" },
} as const;

const SECTION_LISTS = {
  slides: { select: ".swiper-wrapper .swiper-slide", fields: FEATURED_FIELDS },
  cards: { select: ".grid .card", fields: CARD_FIELDS },
} as const;

/**
 * 首页栏目：优先精确容器，同时提取回退容器，避免模板层级变化时多请求一次。
 * 「猜你喜欢」这类推荐区块由脚本渲染（链接是 `:href` 而不是 `href`），提取时会自然落空。
 */
export const HOME_QUERY = {
  rows: {
    select: "main.feed .wrap section",
    fields: SECTION_FIELDS,
    lists: SECTION_LISTS,
  },
  fallbackRows: {
    select: "main.feed section",
    fields: SECTION_FIELDS,
    lists: SECTION_LISTS,
  },
} satisfies DomQueries;

/** 搜索页：优先列表容器内的卡片，找不到时使用整个主区域内的卡片。 */
export const SEARCH_QUERY = {
  cards: { select: "main.feed .grid .card", fields: CARD_FIELDS },
  fallbackCards: { select: "main.feed .card", fields: CARD_FIELDS },
} satisfies DomQueries;

/** 目录页：卡片与「下一页」链接。 */
export const CATALOG_QUERY = {
  cards: { select: "main.feed .grid .card", fields: CARD_FIELDS },
  next: {
    select: '.pager .pager__nav[rel="next"]',
    limit: 1,
    fields: { href: { read: "attr", attr: "href" } },
  },
} satisfies DomQueries;

/** 详情页：播放器区（标题、海报、内嵌参数）、信息行和右侧相关视频。 */
export const DETAIL_QUERY = {
  main: {
    select: "main.feed .watch .watch-layout .watch-main .watch__main",
    limit: 1,
    fields: {
      /** 播放器参数内嵌在 `player(JSON.parse(...), ...)` 中，详情页与取流都从这里解析剧集。 */
      player: { read: "attr", attr: "x-data" },
      title: {
        select: ".watch__head .watch__headinfo .watch__title",
        read: "text",
      },
      /** 海报写在播放器容器的内联背景图里。 */
      poster: { select: ".player", read: "attr", attr: "style" },
    },
    lists: {
      infoRows: {
        select: ".watch__block .watch__info .watch__info-row",
        fields: {
          label: { select: "dt", read: "text" },
          value: { select: "dd", read: "text" },
        },
      },
    },
  },
  side: {
    select: "main.feed .watch .watch-layout .watch-side",
    limit: 1,
    fields: { title: { select: ".watch-side__title", read: "text" } },
    lists: {
      items: {
        select: ".watch-side__list li a",
        fields: {
          href: { read: "attr", attr: "href" },
          title: { select: ".vside__body .vside__title", read: "text" },
          thumb: { select: ".vside__thumb", read: "attr", attr: "style" },
        },
      },
    },
  },
} satisfies DomQueries;
