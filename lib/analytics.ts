import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createQueue } from './serial';

export type AnalyticsEvent =
  | 'app_open'
  | 'landing_cta'
  | 'history_open'
  | 'photo_selected'
  | 'style_selected'
  | 'generate_started'
  | 'generate_succeeded'
  | 'generate_failed'
  | 'paywall_viewed'
  | 'purchase_started'
  | 'purchase_succeeded'
  | 'purchase_failed'
  | 'result_viewed'
  | 'result_shared'
  | 'result_saved';

interface QueuedEvent {
  name: AnalyticsEvent;
  sessionId: string;
  properties: Record<string, string | number | boolean>;
}

const QUEUE_KEY = '@analytics_queue_v1';
const sessionId = Constants.sessionId || `session_${Date.now()}`;

const enqueue = createQueue();

export async function trackEvent(
  name: AnalyticsEvent,
  properties: Record<string, string | number | boolean> = {},
) {
  // 统计只做尽力记录，不能影响到账、生成和页面跳转。
  await enqueue(async () => {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const queue: QueuedEvent[] = JSON.parse(raw || '[]');
    const events = Array.isArray(queue) ? queue.slice(-499) : [];
    events.push({ name, sessionId, properties });
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(events));
  }).catch(() => {});
}
