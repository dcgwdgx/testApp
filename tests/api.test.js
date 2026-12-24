import { generatePortrait } from '../lib/api';

const params = { imageBase64: 'photo', styleId: 'royal', strength: 0.5 };
const originalFetch = global.fetch;
const ok = { ok: true, json: async () => ({ data: [{ b64_json: 'portrait' }] }) };

test('手机端所有风格与服务端允许的风格一致', () => {
  const { STYLES } = require('../lib/styles');
  expect(STYLES.map(item => item.id).sort()).toEqual(Object.keys(require('../server/styles.json')).sort());
});

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = jest.fn();
});
afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

test('成功响应只生成一次并清除定时器', async () => {
  fetch.mockResolvedValue(ok);
  await expect(generatePortrait(params)).resolves.toBe('data:image/jpeg;base64,portrait');
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('https://ai-api.slxing.com/pet-portrait/v1/generate');
  expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
  expect(JSON.parse(options.body)).toEqual(params);
  expect(require('../app.config.js').expo.extra).not.toHaveProperty('arkApiKey');
  expect(jest.getTimerCount()).toBe(0);
});

test.each([400, 401, 403, 500])('HTTP %i 不重试也不显示原始报错', async status => {
  fetch.mockResolvedValue({ ok: false, status, text: async () => 'sensitive' });
  await expect(generatePortrait(params)).rejects.toThrow(/photo|unavailable/);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('服务繁忙最多重试两次', async () => {
  fetch.mockResolvedValue({ ok: false, status: 503 });
  const result = expect(generatePortrait(params)).rejects.toThrow('busy');
  await jest.advanceTimersByTimeAsync(6000);
  await result;
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('等待重试时取消不会发下一次请求', async () => {
  const ctrl = new AbortController();
  fetch.mockResolvedValue({ ok: false, status: 429 });
  const result = expect(generatePortrait({ ...params, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  await jest.advanceTimersByTimeAsync(1000);
  ctrl.abort();
  await result;
  await jest.advanceTimersByTimeAsync(120000);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('原生响应读取挂起时总超时仍然有效', async () => {
  fetch.mockResolvedValue({ ok: true, json: () => new Promise(() => {}) });
  const result = expect(generatePortrait(params)).rejects.toThrow('too long');
  await jest.advanceTimersByTimeAsync(120000);
  await result;
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});
