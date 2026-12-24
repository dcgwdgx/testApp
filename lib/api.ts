import { ARK_API_KEY } from './config';

const API_URL = 'https://ark.cn-beijing.volces.com/api/v3/images/generations';
const TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2;

interface GenerateParams {
  imageBase64: string;
  prompt: string;
  strength: number;
  signal?: AbortSignal;
}

interface ArkResponse {
  data?: { url?: string; b64_json?: string }[];
  error?: { message: string; code: string };
}

class BusyError extends Error {}

function cancelled() {
  return Object.assign(new Error('Cancelled'), { name: 'AbortError' });
}

async function fetchOnce({ imageBase64, prompt, strength, signal }: GenerateParams): Promise<string> {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ARK_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'doubao-seedream-5-0-lite-260128',
      prompt,
      image: [`data:image/jpeg;base64,${imageBase64}`],
      size: '2k',
      response_format: 'b64_json',
      watermark: false,
      sample_strength: strength,
    }),
    signal,
  });
  // 只对明确的繁忙响应重试。网络中断时无法确定服务端是否已生成，避免重复计费。
  if (response.status === 429 || response.status === 503) {
    throw new BusyError('The portrait service is busy. Please try again later.');
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error('The portrait service is unavailable. Please contact support.');
  }
  if (!response.ok) {
    throw new Error(response.status === 400
      ? 'This photo could not be processed. Try another clear photo of your pet.'
      : 'The portrait service is unavailable. Please try again later.');
  }

  const data: ArkResponse = await response.json();
  const image = data?.data?.[0]?.b64_json;
  if (data?.error || typeof image !== 'string' || !image.trim()) {
    throw new Error('No portrait was returned. Please try another photo.');
  }
  return `data:image/jpeg;base64,${image}`;
}

export async function generatePortrait(
  params: GenerateParams,
  onProgress?: (status: string) => void,
): Promise<string> {
  if (params.signal?.aborted) throw cancelled();
  if (!ARK_API_KEY || ARK_API_KEY === 'YOUR_ARK_API_KEY_HERE') {
    throw new Error('Image generation is not configured. Please contact support.');
  }
  const controller = new AbortController();
  const { signal } = controller;
  let delay: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const cancel = () => controller.abort();
  params.signal?.addEventListener('abort', cancel);
  // 包括解析响应和重试等待。原生请求不响应 abort 时也能及时退出。
  const interrupted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(timedOut
      ? new Error('Your portrait took too long. Please try again.')
      : cancelled()), { once: true });
  });
  const timeout = setTimeout(() => {
    timedOut = true;
    cancel();
  }, TIMEOUT_MS);
  try {
    for (let attempt = 0; ; attempt++) {
      if (attempt) {
        onProgress?.('retrying');
        await Promise.race([interrupted, new Promise<void>(resolve => {
          delay = setTimeout(resolve, 2000 * attempt);
        })]);
      }
      if (signal.aborted) throw cancelled();
      onProgress?.('processing');
      try {
        const result = await Promise.race([interrupted, fetchOnce({ ...params, signal })]);
        if (signal.aborted) throw cancelled();
        return result;
      } catch (error) {
        if (error instanceof BusyError && attempt < MAX_RETRIES) continue;
        if (error instanceof TypeError || error instanceof SyntaxError) {
          throw new Error('Could not reach the portrait service. Check your connection and try again.');
        }
        throw error;
      }
    }
  } finally {
    clearTimeout(timeout);
    clearTimeout(delay);
    params.signal?.removeEventListener('abort', cancel);
  }
}
