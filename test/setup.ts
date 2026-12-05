/**
 * 测试环境没有构建期替换，这里给 `DECODE` 一个运行时实现。
 * 与 `scripts/decode.mjs` 保持一致：参数是 UTF-8 文本的 Base64。
 */
const decode = (value: string): string =>
  Buffer.from(value, "base64").toString("utf8");

(globalThis as unknown as Record<string, unknown>).DECODE = decode;
