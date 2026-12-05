import assert from "node:assert/strict";
import type {
  CatalogPage,
  Episode,
  MediaDetail,
  MediaRow,
  PlaybackDescriptor,
  SearchResult,
} from "@plugscape/sdk";
import { SourceError } from "@plugscape/sdk";
import type { MockRequest, MockResponse } from "@plugscape/testing";
import { describe, test } from "vitest";
import { catalogConfig, parseNextPage } from "../src/catalog.ts";
import {
  CARD_ASPECT,
  CHROME_USER_AGENT,
  LANG_PATH,
  SITE_URL,
  VIDEO_PATH_PREFIX,
} from "../src/consts.ts";
import source from "../src/index.ts";
import { readPlayerEpisodes } from "../src/player.ts";
import { cleanText, cssBackgroundUrl, splitTitle } from "../src/util.ts";
import { createTestHost } from "./dom.ts";
import {
  CATALOG_HTML,
  CATALOG_LAST_HTML,
  DETAIL_BROKEN_HTML,
  DETAIL_BROKEN_PLAYER_HTML,
  DETAIL_HTML,
  DETAIL_MULTI_HTML,
  DETAIL_WITHOUT_POSTER_HTML,
  HOME_FALLBACK_HTML,
  HOME_HTML,
  SEARCH_FALLBACK_HTML,
  SEARCH_HTML,
} from "./fixtures.ts";

type Route = MockResponse | ((request: MockRequest) => MockResponse);

function handler(routes: Record<string, Route>) {
  return (request: MockRequest): MockResponse => {
    const route =
      routes[`${request.method} ${request.url}`] ?? routes[request.url];
    if (!route) return { status: 404, text: "not found" };
    return typeof route === "function" ? route(request) : route;
  };
}

async function captureError(
  action: () => Promise<unknown>,
): Promise<SourceError> {
  try {
    await action();
  } catch (error) {
    assert.ok(
      error instanceof SourceError,
      `期望 SourceError，实际为 ${String(error)}`,
    );
    return error;
  }
  throw new Error("期望抛出错误，但调用成功");
}

const HOME_URL = `${SITE_URL}${LANG_PATH}`;
const SITE_REFERER = `${SITE_URL}/`;

describe("首页", () => {
  test("home 解析精选轮播和网格栏目，并跳过脚本渲染区块", async () => {
    const host = createTestHost({
      http: handler({ [HOME_URL]: { text: HOME_HTML } }),
    });
    try {
      const result = await host.call<{ rows: MediaRow[] }>(source, "home");
      assert.equal(result.rows.length, 3);

      const featured = result.rows[0];
      assert.equal(featured.id, "home-1");
      assert.equal(featured.title, "精选");
      assert.equal(featured.layout, "wide");
      assert.equal(featured.aspect, CARD_ASPECT);
      assert.equal(featured.items.length, 2);
      assert.equal(featured.items[0].id, "/cn/v/abcd-001");
      assert.equal(featured.items[0].title, "ABCD-001");
      assert.equal(featured.items[0].subtitle, undefined);
      assert.equal(
        featured.items[0].cover?.url,
        "https://icdn.example/img2/s500/abcd-001/cover.jpg",
      );

      const latest = result.rows[1];
      assert.equal(latest.id, "home-2");
      assert.equal(latest.title, "新发布");
      assert.equal(latest.items.length, 2);
      assert.equal(latest.items[0].title, "DEMO-003");
      assert.equal(latest.items[0].subtitle, "作品甲");

      // 「最近添加」里 DEMO-003 重复出现，映射时按 ID 去重。
      const recent = result.rows[2];
      assert.equal(recent.title, "最近添加");
      assert.deepEqual(
        recent.items.map((item) => item.id),
        ["/cn/v/demo-003", "/cn/v/sample-005"],
      );
      assert.equal(recent.items[1].title, "SAMPLE-005");
      assert.equal(recent.items[1].subtitle, undefined);

      // 首次请求使用 Chrome 桌面请求头。
      assert.equal(
        host.http.requests[0]?.headers["User-Agent"],
        CHROME_USER_AGENT,
      );
      assert.ok(
        host.log.entries.some((entry) =>
          entry.message.startsWith("首页加载完成"),
        ),
      );
    } finally {
      host.restore();
    }
  });

  test("home 主选择器无结果时使用回退选择器", async () => {
    const host = createTestHost({
      http: handler({ [HOME_URL]: { text: HOME_FALLBACK_HTML } }),
    });
    try {
      const result = await host.call<{ rows: MediaRow[] }>(source, "home");
      assert.equal(result.rows.length, 1);
      assert.equal(result.rows[0].id, "home-fallback-1");
      assert.equal(result.rows[0].title, "新发布");
      assert.ok(
        host.log.entries.some((entry) =>
          entry.message.includes("尝试回退选择器"),
        ),
      );
    } finally {
      host.restore();
    }
  });
});

describe("目录", () => {
  /**
   * 筛选组的文案和取值里有内容敏感字符串，源码与测试都不写死，
   * 一律从 `catalogConfig()` 读取，避免在仓库里出现明文。
   */
  function firstOptionValue(index: number, optionIndex: number): string {
    const value = catalogConfig().groups[index]?.options[optionIndex]?.value;
    assert.equal(typeof value, "string");
    return value ?? "";
  }
  function groupKey(index: number): string {
    return catalogConfig().groups[index]?.key ?? "";
  }

  test("catalogConfig 提供四组筛选，排序组必选且默认每周观看", () => {
    const config = catalogConfig();
    assert.equal(config.groups.length, 4);
    assert.equal(config.groups[0]?.key, "type");
    assert.equal(config.groups[1]?.key, "year");
    assert.equal(config.groups[3]?.key, "sort");

    // 第三组的参数名和取值都是内容敏感文案，这里只检查结构与默认选择。
    const sensitive = config.groups[2];
    assert.ok(sensitive && sensitive.key.length > 0);
    assert.equal(sensitive.options.length, 3);
    assert.equal(sensitive.options[0]?.value, "");

    const type = config.groups[0];
    assert.equal(type?.options.length, 4);
    assert.equal(type?.options[0]?.value, "");
    assert.ok(type?.options.every((option) => option.label.length > 0));

    const sort = config.groups[3];
    assert.equal(sort?.required, true);
    assert.equal(
      sort?.options.find((option) => option.selected)?.value,
      "week",
    );

    const year = config.groups[1];
    assert.equal(year?.options[0]?.value, String(new Date().getFullYear()));
    assert.equal(year?.options.at(-1)?.value, "2000");
    assert.equal(year?.options.length, new Date().getFullYear() - 1999);
  });

  test("catalog 把筛选值拼进查询参数并返回下一页游标", async () => {
    const typeValue = firstOptionValue(0, 1);
    const castKey = groupKey(2);
    const castValue = firstOptionValue(2, 1);
    const url = `${SITE_URL}${LANG_PATH}all?page=1&type=${typeValue}&year=2024&${castKey}=${castValue}&sort=hot`;
    const host = createTestHost({
      http: handler({ [url]: { text: CATALOG_HTML } }),
    });
    try {
      const page = await host.call<CatalogPage>(source, "catalog", [
        {
          type: [typeValue],
          year: ["2024"],
          [castKey]: [castValue],
          sort: ["hot"],
        },
      ]);
      assert.equal(page.items.length, 2);
      assert.equal(page.items[0].id, "/cn/v/test-004");
      assert.equal(page.items[0].subtitle, "作品乙");
      assert.equal(page.next, "2");

      const request = host.http.requests[0];
      assert.equal(request?.url, url);
      assert.equal(request?.headers.Referer, SITE_REFERER);
    } finally {
      host.restore();
    }
  });

  test("catalog 未知筛选值回落到默认值", async () => {
    const castKey = groupKey(2);
    const url = `${SITE_URL}${LANG_PATH}all?page=1&type=&year=&${castKey}=&sort=week`;
    const host = createTestHost({
      http: handler({ [url]: { text: CATALOG_HTML } }),
    });
    try {
      const page = await host.call<CatalogPage>(source, "catalog", [
        {
          type: ["bogus"],
          year: ["1900"],
          [castKey]: ["x"],
          sort: ["nope"],
        },
      ]);
      assert.equal(page.items.length, 2);
    } finally {
      host.restore();
    }
  });

  test("catalog 末页没有下游链接时返回 null 游标", async () => {
    const castKey = groupKey(2);
    const url = `${SITE_URL}${LANG_PATH}all?page=5&type=&year=&${castKey}=&sort=week`;
    const host = createTestHost({
      http: handler({ [url]: { text: CATALOG_LAST_HTML } }),
    });
    try {
      const page = await host.call<CatalogPage>(source, "catalog", [{}, "5"]);
      assert.equal(page.items.length, 1);
      assert.equal(page.next, null);
    } finally {
      host.restore();
    }
  });

  test("parseNextPage 只接受递增的页码", () => {
    assert.equal(
      parseNextPage([{ href: "https://site.example/cn/all?page=2" }], 1),
      2,
    );
    assert.equal(parseNextPage([{ href: "/cn/all?page=1" }], 1), null);
    assert.equal(parseNextPage([{ href: null }], 1), null);
    assert.equal(parseNextPage([], 3), null);
  });
});

describe("搜索", () => {
  test("search 解析第一页卡片", async () => {
    const url = `${SITE_URL}${LANG_PATH}search?keyword=123`;
    const host = createTestHost({
      http: handler({ [url]: { text: SEARCH_HTML } }),
    });
    try {
      const result = await host.call<SearchResult>(source, "search", ["123"]);
      assert.equal(result.title, "搜索结果");
      assert.equal(result.hasMore, false);
      assert.equal(result.layout, "wide");
      assert.equal(result.items.length, 2);
      assert.equal(result.items[0].id, "/cn/v/sample-005");
      assert.equal(result.items[0].subtitle, "作品丙");
      assert.equal(host.http.requests[0]?.url, url);
    } finally {
      host.restore();
    }
  });

  test("search 卡片不在网格容器时使用回退选择器", async () => {
    const url = `${SITE_URL}${LANG_PATH}search?keyword=123`;
    const host = createTestHost({
      http: handler({ [url]: { text: SEARCH_FALLBACK_HTML } }),
    });
    try {
      const result = await host.call<SearchResult>(source, "search", ["123"]);
      assert.equal(result.items.length, 1);
      assert.equal(result.items[0].id, "/cn/v/sample-005");
    } finally {
      host.restore();
    }
  });

  test("search 空关键词和后续页码不请求站点", async () => {
    const host = createTestHost({
      http: handler({}),
    });
    try {
      const blank = await host.call<SearchResult>(source, "search", ["   "]);
      assert.equal(blank.items.length, 0);

      const second = await host.call<SearchResult>(source, "search", [
        "123",
        { page: 2 },
      ]);
      assert.equal(second.items.length, 0);
      assert.equal(host.http.requests.length, 0);
    } finally {
      host.restore();
    }
  });
});

describe("详情", () => {
  test("getDetail 解析标题、海报、详情、线路和相关视频", async () => {
    const url = `${SITE_URL}${VIDEO_PATH_PREFIX}demo-003`;
    const host = createTestHost({
      http: handler({ [url]: { text: DETAIL_HTML } }),
    });
    try {
      const detail = await host.call<MediaDetail>(source, "getDetail", [
        "/cn/v/demo-003",
      ]);
      assert.equal(detail.id, "/cn/v/demo-003");
      assert.equal(detail.title, "DEMO-003");
      assert.equal(detail.status, "作品甲");
      assert.equal(
        detail.cover?.url,
        "https://icdn.example/img2/s500/demo-003/cover.jpg?0123abcd",
      );
      assert.equal(detail.cover?.aspect, CARD_ASPECT);
      assert.equal(detail.backdrop?.url, detail.cover?.url);
      assert.equal(detail.description, "代码 DEMO-003\n类型 普通\n演员 演员甲");

      assert.equal(detail.playSources?.length, 1);
      const line = detail.playSources?.[0];
      assert.equal(line?.id, "javplayer");
      assert.equal(line?.name, "javplayer");
      assert.equal(line?.episodes.length, 1);
      const episode = line?.episodes[0];
      assert.equal(episode?.id, "/cn/v/demo-003:1");
      assert.equal(episode?.title, "1");
      assert.equal(episode?.index, 1);
      assert.equal(episode?.extras?.code, "demo-003");
      assert.equal(episode?.extras?.pageUrl, url);
      assert.equal(episode?.extras?.number, "1");
      // 取流所需的播放页地址来自播放器参数，不需要再请求详情页。
      assert.equal(
        episode?.extras?.watchUrl,
        "https://media.example/e/FAKE01?poster=https%3A%2F%2Ficdn.example%2Fposter.jpg",
      );

      // 右侧演员链接不是作品地址，映射成卡片时被过滤。
      assert.equal(detail.rows?.length, 1);
      const related = detail.rows?.[0];
      assert.equal(related?.title, "相关视频");
      assert.equal(related?.items.length, 1);
      assert.equal(related?.items[0].id, "/cn/v/sample-006");
      assert.equal(related?.items[0].title, "SAMPLE-006");
      assert.equal(related?.items[0].subtitle, "作品戊");
      assert.equal(
        related?.items[0].cover?.url,
        "https://icdn.example/img2/s360/sample-006/cover.jpg",
      );

      assert.equal(detail.extras?.code, "demo-003");
      assert.equal(detail.extras?.detailPath, "/cn/v/demo-003");
    } finally {
      host.restore();
    }
  });

  test("getDetail 海报缺失时使用播放器参数里的封面", async () => {
    const url = `${SITE_URL}${VIDEO_PATH_PREFIX}demo-003`;
    const host = createTestHost({
      http: handler({ [url]: { text: DETAIL_WITHOUT_POSTER_HTML } }),
    });
    try {
      const detail = await host.call<MediaDetail>(source, "getDetail", [
        "/cn/v/demo-003",
      ]);
      assert.equal(detail.cover?.url, "https://icdn.example/poster.jpg");
    } finally {
      host.restore();
    }
  });

  test("getDetail 按播放器参数展开多集", async () => {
    const url = `${SITE_URL}${VIDEO_PATH_PREFIX}demo-003`;
    const host = createTestHost({
      http: handler({ [url]: { text: DETAIL_MULTI_HTML } }),
    });
    try {
      const detail = await host.call<MediaDetail>(source, "getDetail", [
        "/cn/v/demo-003",
      ]);
      const episodes = detail.playSources?.[0]?.episodes ?? [];
      assert.equal(episodes.length, 2);
      assert.deepEqual(
        episodes.map((item) => item.id),
        ["/cn/v/demo-003:1", "/cn/v/demo-003:2"],
      );
      assert.deepEqual(
        episodes.map((item) => item.title),
        ["前篇", "后篇"],
      );
      assert.deepEqual(
        episodes.map((item) => item.index),
        [1, 2],
      );
      assert.equal(
        episodes[1]?.extras?.watchUrl,
        "https://media.example/e/PART2?poster=https%3A%2F%2Ficdn.example%2Fp2.jpg",
      );
    } finally {
      host.restore();
    }
  });

  test("getDetail 在播放器参数损坏时返回占位剧集", async () => {
    const url = `${SITE_URL}${VIDEO_PATH_PREFIX}demo-003`;
    const host = createTestHost({
      http: handler({ [url]: { text: DETAIL_BROKEN_PLAYER_HTML } }),
    });
    try {
      const detail = await host.call<MediaDetail>(source, "getDetail", [
        "/cn/v/demo-003",
      ]);
      const episodes = detail.playSources?.[0]?.episodes ?? [];
      assert.equal(episodes.length, 1);
      assert.equal(episodes[0]?.id, "/cn/v/demo-003:1");
      assert.equal(episodes[0]?.title, "demo-003");
      // 没有播放页地址，取流时会重新解析详情页。
      assert.equal(episodes[0]?.extras?.watchUrl, undefined);
    } finally {
      host.restore();
    }
  });

  test("getDetail 拒绝非作品地址", async () => {
    const host = createTestHost({ http: handler({}) });
    try {
      const error = await captureError(() =>
        host.call(source, "getDetail", ["/cn/actors/demo-actor"]),
      );
      assert.equal(error.code, "NOT_FOUND");
      assert.equal(host.http.requests.length, 0);
    } finally {
      host.restore();
    }
  });

  test("getDetail 页面结构缺失时报告解析失败", async () => {
    const url = `${SITE_URL}${VIDEO_PATH_PREFIX}demo-003`;
    const host = createTestHost({
      http: handler({ [url]: { text: DETAIL_BROKEN_HTML } }),
    });
    try {
      const error = await captureError(() =>
        host.call(source, "getDetail", ["/cn/v/demo-003"]),
      );
      assert.equal(error.code, "PARSE");
      assert.equal(error.message, "获取视频详情失败");
    } finally {
      host.restore();
    }
  });

  test("网络异常状态转换为 NETWORK 错误", async () => {
    const host = createTestHost({
      http: handler({ [HOME_URL]: { status: 503, text: "busy" } }),
    });
    try {
      const error = await captureError(() => host.call(source, "home"));
      assert.equal(error.code, "NETWORK");
      assert.match(error.message, /status:503/);
    } finally {
      host.restore();
    }
  });
});

const WATCH_URL =
  "https://media.example/e/FAKE01?poster=https%3A%2F%2Ficdn.example%2Fposter.jpg";
/** 播放页地址换流后的接口地址，参数顺序与站点页面一致。 */
const STREAM_API = `https://media.example/stream?poster=https%3A%2F%2Ficdn.example%2Fposter.jpg&id=FAKE01`;
const STREAM_OK = JSON.stringify({
  status: "ok",
  media: {
    stream: "https://cdn.example/oo5/token/video.m3u8",
    vtt: "https://cdn.example/oo5/token/preview.vtt",
  },
});

/** 构造一个详情页产出的剧集。 */
function episodeOf(extras: Record<string, string> = {}): Episode {
  return {
    id: "/cn/v/demo-003:1",
    title: "1",
    extras: {
      code: "demo-003",
      pageUrl: `${SITE_URL}/cn/v/demo-003`,
      number: "1",
      watchUrl: WATCH_URL,
      ...extras,
    },
  };
}

describe("取流", () => {
  test("resolvePlay 用播放页地址换回媒体地址", async () => {
    const host = createTestHost({
      http: handler({ [STREAM_API]: { text: STREAM_OK } }),
    });
    try {
      const descriptor = await host.call<PlaybackDescriptor>(
        source,
        "resolvePlay",
        [episodeOf()],
      );
      assert.equal(descriptor.url, "https://cdn.example/oo5/token/video.m3u8");
      assert.equal(descriptor.kind, "hls");
      // 媒体域名按来源放行，缺少播放域名的 Referer 会返回 403。
      assert.equal(descriptor.headers?.Referer, "https://media.example/");
      assert.equal(descriptor.headers?.["User-Agent"], CHROME_USER_AGENT);
      // preview.vtt 是拖动进度条的缩略图轨道，不当作字幕返回。
      assert.equal(descriptor.subtitles, undefined);

      const request = host.http.requests[0];
      assert.equal(request?.url, STREAM_API);
      assert.equal(request?.headers.Referer, `${SITE_URL}/cn/v/demo-003`);
    } finally {
      host.restore();
    }
  });

  test("resolvePlay 按集数请求各自的播放页", async () => {
    const api = `https://media.example/stream?poster=https%3A%2F%2Ficdn.example%2Fp2.jpg&id=PART2`;
    const host = createTestHost({
      http: handler({ [api]: { text: STREAM_OK } }),
    });
    try {
      const episode = episodeOf({
        number: "2",
        watchUrl:
          "https://media.example/e/PART2?poster=https%3A%2F%2Ficdn.example%2Fp2.jpg",
      });
      const descriptor = await host.call<PlaybackDescriptor>(
        source,
        "resolvePlay",
        [episode],
      );
      assert.equal(descriptor.url, "https://cdn.example/oo5/token/video.m3u8");
      assert.equal(host.http.requests[0]?.url, api);
    } finally {
      host.restore();
    }
  });

  test("resolvePlay 缺少播放参数时重新解析详情页", async () => {
    const pageUrl = `${SITE_URL}/cn/v/demo-003`;
    const host = createTestHost({
      http: handler({
        [pageUrl]: { text: DETAIL_HTML },
        [STREAM_API]: { text: STREAM_OK },
      }),
    });
    try {
      const descriptor = await host.call<PlaybackDescriptor>(
        source,
        "resolvePlay",
        [episodeOf({ watchUrl: "" })],
      );
      assert.equal(descriptor.url, "https://cdn.example/oo5/token/video.m3u8");
      assert.deepEqual(
        host.http.requests.map((request) => request.url),
        [pageUrl, STREAM_API],
      );
    } finally {
      host.restore();
    }
  });

  test("resolvePlay 在播放编号过期时返回 NOT_FOUND", async () => {
    const host = createTestHost({
      http: handler({ [STREAM_API]: { status: 404, text: "404 Not Found" } }),
    });
    try {
      const error = await captureError(() =>
        host.call(source, "resolvePlay", [episodeOf()]),
      );
      assert.equal(error.code, "NOT_FOUND");
      assert.match(error.message, /失效/);
    } finally {
      host.restore();
    }
  });

  test("resolvePlay 在接口状态不是 ok 时返回 PARSE", async () => {
    const host = createTestHost({
      http: handler({
        [STREAM_API]: { text: JSON.stringify({ status: "expired" }) },
      }),
    });
    try {
      const error = await captureError(() =>
        host.call(source, "resolvePlay", [episodeOf()]),
      );
      assert.equal(error.code, "PARSE");
      assert.match(error.message, /expired/);
    } finally {
      host.restore();
    }
  });

  test("resolvePlay 在详情页没有播放参数时返回 PARSE", async () => {
    const pageUrl = `${SITE_URL}/cn/v/demo-003`;
    const host = createTestHost({
      http: handler({ [pageUrl]: { text: DETAIL_BROKEN_PLAYER_HTML } }),
    });
    try {
      const error = await captureError(() =>
        host.call(source, "resolvePlay", [episodeOf({ watchUrl: "" })]),
      );
      assert.equal(error.code, "PARSE");
      assert.match(error.message, /没有播放参数/);
    } finally {
      host.restore();
    }
  });
});

describe("播放器参数", () => {
  test("readPlayerEpisodes 还原站点的两层转义", () => {
    const xData = String.raw`player(JSON.parse('[{\u0022number\u0022:1,\u0022name\u0022:\u00221\u0022,\u0022url\u0022:\u0022https:\\\/\\\/media.example\\\/e\\\/FAKE01?poster=https%3A%2F%2Ficdn.example%2Fp.jpg\u0022}]'), 1171643, 'demo-003', 'https://rec2.example', 'uuid')`;
    const episodes = readPlayerEpisodes(xData);
    assert.equal(episodes.length, 1);
    assert.equal(episodes[0]?.number, 1);
    assert.equal(episodes[0]?.name, "1");
    assert.equal(
      episodes[0]?.url,
      "https://media.example/e/FAKE01?poster=https%3A%2F%2Ficdn.example%2Fp.jpg",
    );
  });

  test("readPlayerEpisodes 丢弃没有地址的条目并补齐集数", () => {
    const xData = String.raw`player(JSON.parse('[{\u0022number\u0022:3,\u0022name\u0022:\u0022无地址\u0022},{\u0022url\u0022:\u0022https:\\\/\\\/media.example\\\/e\\\/PART2\u0022}]'), 1, 'c', 'b', 'u')`;
    const episodes = readPlayerEpisodes(xData);
    assert.equal(episodes.length, 1);
    assert.equal(episodes[0]?.number, 2);
    assert.equal(episodes[0]?.url, "https://media.example/e/PART2");
  });

  test("readPlayerEpisodes 对缺失或损坏的参数返回空列表", async () => {
    // 解析失败会写一条日志，需要宿主桥接在场。
    const host = createTestHost({ http: handler({}) });
    try {
      assert.deepEqual(readPlayerEpisodes(null), []);
      assert.deepEqual(readPlayerEpisodes(""), []);
      assert.deepEqual(
        readPlayerEpisodes(
          "player(JSON.parse('[不是 JSON'), 1, 'c', 'b', 'u')",
        ),
        [],
      );
      assert.ok(
        host.log.entries.some((entry) =>
          entry.message.startsWith("播放器参数不是有效 JSON"),
        ),
      );
    } finally {
      host.restore();
    }
  });
});

describe("工具函数", () => {
  test("splitTitle 拆分代号与作品名", () => {
    assert.deepEqual(splitTitle("DEMO-003 — 作品甲"), {
      title: "DEMO-003",
      subtitle: "作品甲",
    });
    assert.deepEqual(splitTitle("SAMPLE-005"), {
      title: "SAMPLE-005",
      subtitle: "",
    });
    // 作品名里再出现分隔符时只取第二段，与原插件一致。
    assert.deepEqual(splitTitle("A — B — C"), { title: "A", subtitle: "B" });
  });

  test("cssBackgroundUrl 从内联样式取地址", () => {
    assert.equal(
      cssBackgroundUrl("background-image:url('https://img.example/a.jpg?x=1')"),
      "https://img.example/a.jpg?x=1",
    );
    assert.equal(cssBackgroundUrl("color:red"), "");
    assert.equal(cssBackgroundUrl(null), "");
  });

  test("cleanText 归一化空白", () => {
    assert.equal(cleanText("  新  发布 \n"), "新 发布");
    assert.equal(cleanText(null), "");
  });
});
