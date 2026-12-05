import {
  type Episode,
  type PlaybackDescriptor,
  SourceError,
  type StreamKind,
} from "@plugscape/sdk";
import { CHROME_USER_AGENT, SITE_URL } from "./consts.ts";
import { logInfo, logWarn } from "./logger.ts";
import { asRows } from "./media.ts";
import { loadPage, requestText } from "./page.ts";
import { readPlayerEpisodes } from "./player.ts";
import { DETAIL_QUERY } from "./queries.ts";
import { cleanText, rawQueryParam } from "./util.ts";

/**
 * 取流流程：
 * 1. 详情页播放器参数里的每一集都指向外站播放页 `https://<播放域名>/e/<编号>?poster=...`；
 * 2. 用同一域名的 `/stream` 接口换回真实媒体地址，参数顺序与站点页面一致；
 * 3. 媒体域名要求 Referer 是播放域名，否则返回 403。
 */

/** 播放页地址换流接口的路径，接口与播放页同域名。 */
const STREAM_PATH = "/stream";

/** 取流接口返回体；`status` 为 `ok` 时 `media.stream` 可直接播放。 */
interface StreamResponse {
  status?: string;
  media?: { stream?: string; vtt?: string } | null;
}

/** 从播放页地址拆出的取流参数。 */
interface WatchTarget {
  /** 取流接口地址，例如 `https://<播放域名>/stream?poster=...&id=<播放编号>`。 */
  apiUrl: string;
  /** 播放域名来源，媒体请求必须带上它作为 Referer。 */
  referer: string;
}

/** 按媒体地址判断流类型；站点目前只返回 HLS。 */
function kindOf(value: string): StreamKind {
  const path =
    (value.split("#")[0] ?? value).split("?")[0]?.toLowerCase() ?? "";
  if (path.endsWith(".m3u8")) return "hls";
  if (path.endsWith(".mp4")) return "mp4";
  if (path.endsWith(".flv")) return "flv";
  return "other";
}

/**
 * 从播放页地址生成取流接口地址。
 * `poster` 在地址里已经是百分号编码的封面地址，接口要求原样传回，因此不解码。
 */
function parseWatchTarget(watchUrl: string): WatchTarget {
  let parsed: URL;
  try {
    parsed = new URL(watchUrl);
  } catch {
    throw new SourceError("PARSE", "解析播放地址失败：播放页地址无效");
  }

  const segments = parsed.pathname.split("/").filter((part) => part.length > 0);
  const streamId = segments[segments.length - 1] ?? "";
  if (!streamId) {
    throw new SourceError("PARSE", "解析播放地址失败：缺少播放编号");
  }

  const poster = rawQueryParam(watchUrl, "poster");
  const query = poster ? `poster=${poster}&id=${streamId}` : `id=${streamId}`;
  return {
    apiUrl: `${parsed.origin}${STREAM_PATH}?${query}`,
    referer: `${parsed.origin}/`,
  };
}

/**
 * 取得剧集对应的外站播放页地址。
 * 正常流程由详情页写进 `extras.watchUrl`；升级前保存的剧集没有这个字段，
 * 这时重新请求详情页，按集数再解析一次。
 */
async function resolveWatchUrl(episode: Episode): Promise<string> {
  const saved = cleanText(episode.extras?.watchUrl);
  if (saved) return saved;

  const pageUrl = cleanText(episode.extras?.pageUrl);
  if (!pageUrl) {
    logWarn("剧集缺少播放参数", { episodeId: episode.id });
    throw new SourceError("PARSE", "解析播放地址失败：缺少播放参数");
  }

  const { data } = await loadPage(pageUrl, `${SITE_URL}/`, DETAIL_QUERY);
  const player = asRows<{ player?: string | null }>(data.main)[0]?.player;
  const episodes = readPlayerEpisodes(player);
  if (episodes.length === 0) {
    throw new SourceError("PARSE", "解析播放地址失败：详情页没有播放参数");
  }

  const wanted = Number(cleanText(episode.extras?.number) || "1");
  const matched =
    episodes.find((item) => item.number === wanted) ?? episodes[0];
  return matched?.url ?? "";
}

/** 解析剧集播放地址：把播放页地址换成媒体域名上的实际流地址。 */
export async function resolvePlay(
  episode: Episode,
): Promise<PlaybackDescriptor> {
  const started = Date.now();
  const watchUrl = await resolveWatchUrl(episode);
  const target = parseWatchTarget(watchUrl);
  const host = new URL(target.apiUrl).host;
  logInfo("开始解析播放地址", { episodeId: episode.id, host });

  const { status, text } = await requestText(
    target.apiUrl,
    cleanText(episode.extras?.pageUrl) || `${SITE_URL}/`,
  );
  if (status === 404) {
    // 播放编号会过期，站点用 404 表示这一集已经换过地址。
    logWarn("播放接口返回 404", { episodeId: episode.id, host });
    throw new SourceError("NOT_FOUND", "播放地址已失效，请重新进入详情页");
  }
  if (status < 200 || status >= 300) {
    logWarn("播放接口返回异常状态", { episodeId: episode.id, host, status });
    throw new SourceError("NETWORK", `解析播放地址失败[status:${status}]`);
  }

  let payload: StreamResponse;
  try {
    payload = JSON.parse(text) as StreamResponse;
  } catch {
    logWarn("播放接口返回非 JSON", { episodeId: episode.id, host });
    throw new SourceError("PARSE", "解析播放地址失败：接口返回非 JSON");
  }
  if (payload.status !== "ok") {
    logWarn("播放接口返回失败状态", {
      episodeId: episode.id,
      host,
      status: payload.status ?? "",
    });
    throw new SourceError(
      "PARSE",
      `解析播放地址失败：${payload.status || "未知状态"}`,
    );
  }

  const stream = cleanText(payload.media?.stream);
  if (!stream) {
    logWarn("播放接口未返回地址", { episodeId: episode.id, host });
    throw new SourceError("PARSE", "解析播放地址失败：接口未返回播放地址");
  }

  // 返回值里的 vtt 是拖动进度条用的缩略图轨道（cue 指向 jpg 并带 #xywh），不是字幕，因此不映射。
  const kind = kindOf(stream);
  logInfo("播放地址解析完成", {
    episodeId: episode.id,
    host,
    kind,
    hasPreviewTrack: Boolean(cleanText(payload.media?.vtt)),
    ms: Date.now() - started,
  });

  return {
    url: stream,
    kind,
    headers: {
      // 媒体域名按来源放行，缺少播放域名的 Referer 会直接返回 403。
      Referer: target.referer,
      "User-Agent": CHROME_USER_AGENT,
    },
  };
}
