import {
  type Episode,
  type MediaDetail,
  type MediaRow,
  type MediaSummary,
  type PlaySource,
  SourceError,
} from "@plugscape/sdk";
import { CARD_ASPECT, SITE_URL, VIDEO_PATH_PREFIX } from "./consts.ts";
import { logError, logInfo, logWarn, safeUrl } from "./logger.ts";
import { asRows, type CardRow, cardsFromRows } from "./media.ts";
import { loadPage } from "./page.ts";
import { type PlayerEpisode, readPlayerEpisodes } from "./player.ts";
import { DETAIL_QUERY } from "./queries.ts";
import {
  absolutizeUrl,
  cleanText,
  cssBackgroundUrl,
  decodeParam,
  rawQueryParam,
  splitTitle,
  toPath,
} from "./util.ts";

/** 站点只提供一个播放器入口，线路名使用站点播放器的名称。 */
const PLAY_SOURCE_ID = "javplayer";
const PLAY_SOURCE_NAME = "javplayer";
/** 相关视频区块没有标题时使用的兜底文案。 */
const RELATED_ROW_TITLE = "相关视频";

/** 播放器区的提取结果。 */
interface MainRow {
  player?: string | null;
  title?: string | null;
  poster?: string | null;
  infoRows?: unknown;
}

/** 详情页「详情」区块中的一行，例如「代码 / DEMO-001」。 */
interface InfoRow {
  label?: string | null;
  value?: string | null;
}

/** 右侧相关视频区。 */
interface SideRow {
  title?: string | null;
  items?: unknown;
}

/** 右侧相关视频区中的一条链接。 */
interface RelatedRow {
  href?: string | null;
  title?: string | null;
  thumb?: string | null;
}

/** 详情页海报写在播放器容器的内联背景图里；结构变化导致背景图缺失时，退回播放器参数里的封面。 */
function resolvePoster(
  row: MainRow,
  episodes: readonly PlayerEpisode[],
): string {
  const fromStyle = cssBackgroundUrl(row.poster);
  if (fromStyle) return absolutizeUrl(fromStyle, SITE_URL);

  // 播放页地址里的 poster 参数是百分号编码的封面地址，用作背景图时需要解码。
  const poster = decodeParam(rawQueryParam(episodes[0]?.url ?? "", "poster"));
  return poster ? absolutizeUrl(poster, SITE_URL) : "";
}

/**
 * 由播放器参数生成剧集。
 * 站点把分集写在播放器参数里，一集对应一个外站播放页；
 * 解析失败时保留一个占位剧集，让详情页仍可进入，取流时会重新读取页面。
 */
function buildEpisodes(
  path: string,
  code: string,
  pageUrl: string,
  playerEpisodes: readonly PlayerEpisode[],
): Episode[] {
  if (playerEpisodes.length === 0) {
    return [
      {
        id: `${path}:1`,
        title: code,
        index: 1,
        extras: { code, pageUrl, number: "1" },
      },
    ];
  }

  return playerEpisodes.map((item, position) => ({
    // 用位置生成稳定的剧集 ID：站点给的集数可能重复，位置不会。
    id: `${path}:${position + 1}`,
    title: item.name || `第${item.number}集`,
    index: item.number,
    extras: {
      code,
      pageUrl,
      number: String(item.number),
      // 取流需要的外站播放页地址，避免每次播放都重新请求详情页。
      watchUrl: item.url,
    },
  }));
}

/** 把「代码 DEMO-001」这类信息行拼成多行简介。 */
function readDescription(rows: readonly InfoRow[]): string {
  return rows
    .map((row) => {
      const label = cleanText(row.label);
      const value = cleanText(row.value);
      if (label && value) return `${label} ${value}`;
      return label || value;
    })
    .filter((line) => line.length > 0)
    .join("\n");
}

/**
 * 作品详情：解析标题、海报、详情信息、单条播放线路和右侧相关视频。
 * 作品 ID 使用详情页路径，跨会话保持稳定。
 */
export async function getDetail(id: string): Promise<MediaDetail> {
  const started = Date.now();
  const path = toPath(id);
  if (!path.startsWith(VIDEO_PATH_PREFIX)) {
    logWarn("不支持的作品地址", { id: safeUrl(id) });
    throw new SourceError("NOT_FOUND", "不支持的作品地址");
  }

  const pageUrl = `${SITE_URL}${path}`;
  const { data } = await loadPage(pageUrl, `${SITE_URL}/`, DETAIL_QUERY);

  const main = asRows<MainRow>(data.main)[0];
  if (!main) {
    logError("详情页缺少播放器区", { path });
    throw new SourceError("PARSE", "获取视频详情失败");
  }

  const { title, subtitle } = splitTitle(cleanText(main.title));
  if (!title) {
    logError("详情页缺少标题", { path });
    throw new SourceError("PARSE", "获取视频标题失败");
  }

  const code = path.slice(VIDEO_PATH_PREFIX.length);
  const playerEpisodes = readPlayerEpisodes(main.player);
  const coverUrl = resolvePoster(main, playerEpisodes);
  const description = readDescription(asRows<InfoRow>(main.infoRows));

  // 站点只有一个播放器入口，分集都在这条线路里，与原 TvBox 插件一致。
  const playSources: PlaySource[] = [
    {
      id: PLAY_SOURCE_ID,
      name: PLAY_SOURCE_NAME,
      episodes: buildEpisodes(path, code, pageUrl, playerEpisodes),
    },
  ];

  const rows: MediaRow[] = [];
  const side = asRows<SideRow>(data.side)[0];
  if (side) {
    // 复用卡片的映射逻辑：过滤非作品链接并按 ID 去重。
    const related: MediaSummary[] = cardsFromRows(
      asRows<RelatedRow>(side.items).map(
        (item): CardRow => ({
          href: item.href,
          title: item.title,
          cover: cssBackgroundUrl(item.thumb),
        }),
      ),
    );
    if (related.length > 0) {
      rows.push({
        id: "detail-related",
        title: cleanText(side.title) || RELATED_ROW_TITLE,
        layout: "wide",
        aspect: CARD_ASPECT,
        items: related,
      });
    }
  }

  const detail: MediaDetail = {
    id: path,
    title,
    ...(coverUrl
      ? {
          cover: { url: coverUrl, aspect: CARD_ASPECT },
          // 同一张封面同时用作详情页背景，避免再请求一次图片。
          backdrop: { url: coverUrl, aspect: CARD_ASPECT },
        }
      : {}),
    // 站点标题是「代号 — 作品名」，后半段作为副标题展示。
    ...(subtitle ? { status: subtitle } : {}),
    ...(description ? { description } : {}),
    playSources,
    ...(rows.length > 0 ? { rows } : {}),
    extras: { code, detailPath: path },
  };

  logInfo("详情加载完成", {
    path,
    episodes: playSources.reduce(
      (total, source) => total + source.episodes.length,
      0,
    ),
    rows: rows.length,
    ms: Date.now() - started,
  });
  return detail;
}
