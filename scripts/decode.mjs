import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

/**
 * 构建期的 `DECODE` 替换。
 *
 * 仓库里不保存站点域名和内容敏感文案，源码改写成 `DECODE("<Base64>")`；
 * 打包时由这个 esbuild 插件在 `onLoad` 阶段把整个调用换成解码后的字符串字面量，
 * 因此 `dist/main.js` 里是可直接运行的明文，仓库里只有编码文本。
 *
 * 只支持字符串字面量参数，且只做一次 Base64 解码（UTF-8）。
 */

/** 匹配 `DECODE("...")` 调用，参数限定为双引号字符串字面量。 */
const DECODE_CALL = /\bDECODE\(\s*"([A-Za-z0-9+/=_-]*)"\s*\)/g;

export function decodeBase64(value) {
  return Buffer.from(value, "base64").toString("utf8");
}

/**
 * 把源码里的 `DECODE` 调用替换成解码后的字符串字面量。
 * 解码结果为空说明 Base64 写错了，直接抛错，避免静默产出空常量。
 */
export function decodeSource(source, file = "<source>") {
  return source.replace(DECODE_CALL, (_match, base64) => {
    const decoded = decodeBase64(base64);
    if (!decoded) {
      throw new Error(`${file}: DECODE 参数解码为空，请检查 Base64 文本`);
    }
    // 用 JSON 序列化生成字面量，引号、反斜杠和多字节字符都能正确转义。
    return JSON.stringify(decoded);
  });
}

/** 仍然存在的 `DECODE(` 说明有调用没被替换，通常写成了变量参数。 */
export function assertFullyDecoded(source, file) {
  if (/\bDECODE\(/.test(source)) {
    throw new Error(
      `${file}: 仍有未替换的 DECODE 调用，参数必须是字符串字面量`,
    );
  }
}

/** esbuild 插件：只处理仓库 `src/` 下的 TypeScript 文件。 */
export function decodePlugin() {
  const srcDir = `${resolve(process.cwd(), "src")}${sep}`;

  return {
    name: "plugscape-decode",
    setup(build) {
      build.onLoad({ filter: /\.ts$/ }, async (args) => {
        if (!args.path.startsWith(srcDir)) return null;

        const source = await readFile(args.path, "utf8");
        if (!source.includes("DECODE(")) return null;

        // 返回内容时保留文件所在目录，相对导入才能继续解析。
        return {
          contents: decodeSource(source, args.path),
          loader: "ts",
          resolveDir: resolve(args.path, ".."),
        };
      });
    },
  };
}
