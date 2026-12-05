import {
  type DomQueries,
  type DomResult,
  type HttpMeta,
  http,
  SourceError,
} from "@plugscape/sdk";
import { CHROME_USER_AGENT, REQUEST_TIMEOUT_MS, SEC_CH_UA } from "./consts.ts";
import { errorText, logError, logWarn, safeUrl } from "./logger.ts";

/** 站点页面按 Chrome 桌面浏览器发送请求头，与原插件的 feignChrome 保持一致。 */
function buildHeaders(referer?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": CHROME_USER_AGENT,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    Priority: "u=0, i",
    "Sec-Ch-Ua": SEC_CH_UA,
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Upgrade-Insecure-Requests": "1",
  };
  if (referer) {
    headers.Referer = referer;
  }
  return headers;
}

export interface LoadedPage<Q extends DomQueries> {
  data: DomResult<Q>;
  /** 跟随重定向后的地址，用于诊断。 */
  finalUrl: string;
}

/**
 * 请求页面并把 HTML 解析交给宿主原生 DOM：查询在宿主侧完成，
 * 插件只拿到提取后的字段，不必解析整页 HTML。
 */
export async function loadPage<Q extends DomQueries>(
  url: string,
  referer: string | undefined,
  queries: Q,
): Promise<LoadedPage<Q>> {
  let response: HttpMeta & { data: DomResult<Q> | null };
  try {
    response = await http.fetchDom(url, {
      request: {
        headers: buildHeaders(referer),
        timeoutMs: REQUEST_TIMEOUT_MS,
      },
      queries,
      parseOn: "success",
    });
  } catch (error) {
    // 网络层异常（DNS、TLS、超时）由宿主抛出，这里补一条带脱敏地址的日志。
    logError("网络请求失败", { url: safeUrl(url), error: errorText(error) });
    throw error;
  }

  if (response.status < 200 || response.status >= 300) {
    logWarn("请求返回异常状态", { status: response.status, url: safeUrl(url) });
    throw new SourceError(
      "NETWORK",
      `请求失败[status:${response.status}]：${safeUrl(url)}`,
    );
  }

  const data = response.data as DomResult<Q> | null;
  if (!data) {
    logWarn("页面没有可解析的正文", { url: safeUrl(url) });
    throw new SourceError("PARSE", "页面解析失败");
  }
  return { data, finalUrl: response.finalUrl };
}

export interface TextResponse {
  status: number;
  text: string;
}

/**
 * 请求接口文本。与 `loadPage` 不同，这里不把非 2xx 直接算作网络错误：
 * 取流接口用 404 表示播放编号已失效，调用方需要按状态码给出不同的提示。
 */
export async function requestText(
  url: string,
  referer?: string,
): Promise<TextResponse> {
  const response = await http.fetch(url, {
    headers: buildHeaders(referer),
    timeoutMs: REQUEST_TIMEOUT_MS,
    responseType: "text",
  });
  return { status: response.status, text: response.text ?? "" };
}
