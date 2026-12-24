import { Platform } from 'react-native';
import type { Purchase } from 'react-native-iap';
import { trackEvent } from './analytics';
import { grantPurchase } from './wallet';

export const TIERS = [
  { id: 'gen_10_1', credits: 10 },
  { id: 'gen_30', credits: 30 },
  { id: 'gen_60', credits: 60 },
];

const skus = TIERS.map(tier => tier.id);
type Store = typeof import('react-native-iap');
let connection: Promise<Store> | undefined;

function store(): Store {
  if (Platform.OS === 'web') throw new Error('Purchases require the mobile app.');
  return require('react-native-iap');
}

function connect() {
  if (!connection) {
    const iap = store();
    connection = iap.initConnection().then(ready => {
      if (!ready) throw new Error('Store unavailable.');
      return iap;
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function loadPrices(): Promise<Record<string, string>> {
  const iap = await connect();
  const products = await iap.fetchProducts({ skus, type: 'in-app' });
  const prices: Record<string, string> = {};
  products?.forEach(product => {
    if (product?.displayPrice && skus.includes(product.id)) prices[product.id] = product.displayPrice;
  });
  return prices;
}

type Outcome = 'cancelled' | 'failed' | 'pending' | 'credited' | 'unconfirmed';
type Listener = (outcome: Outcome, id?: string) => void;
const listeners = new Set<Listener>();
export function subscribePurchases(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify(outcome: Outcome, id?: string) {
  listeners.forEach(listener => listener(outcome, id));
}

const processing = new Set<string>();

async function handlePurchase(purchase: Purchase) {
  const tier = TIERS.find(item => item.id === purchase.productId);
  if (!tier) return;
  if (purchase.purchaseState !== 'purchased') {
    notify('pending', tier.id);
    return;
  }

  // 与原生 finishTransaction 使用相同标识，兼容旧版记录的交易号。
  const id = Platform.OS === 'android' ? purchase.purchaseToken : purchase.id;
  if (!id) {
    notify('unconfirmed', tier.id);
    return;
  }
  if (processing.has(id)) return;
  processing.add(id);
  try {
    const oldId = purchase.transactionId || purchase.purchaseToken || purchase.id;
    const added = await grantPurchase(id, tier.credits, oldId);
    if (added) {
      void trackEvent('purchase_succeeded', { productId: tier.id, added: tier.credits });
      notify('credited', tier.id);
    }
    // 积分已落盘，商店确认失败时下次只补确认，不再重复发放。
    await store().finishTransaction({ purchase, isConsumable: true }).catch(() => {
      void trackEvent('purchase_failed', { productId: tier.id, reason: 'finish_failed' });
    });
  } catch {
    void trackEvent('purchase_failed', { productId: tier.id, reason: 'local_credit_failed' });
    notify('unconfirmed', tier.id);
  } finally {
    processing.delete(id);
  }
}

let request: { id: string } | undefined;

function handleError(code?: string, productId?: string) {
  if (!request || (productId && request.id !== productId)) return;
  const id = request.id;
  const cancelled = code === 'user-cancelled';
  if (!cancelled) void trackEvent('purchase_failed', { productId: id, reason: code || 'store_error' });
  notify(cancelled ? 'cancelled' : 'failed', id);
}

export function listenForPurchases() {
  if (Platform.OS === 'web') return;
  try {
    const iap = store();
    const updated = iap.purchaseUpdatedListener(handlePurchase);
    const failed = iap.purchaseErrorListener(error => handleError(error.code, error.productId ?? undefined));
    let active = true;
    // 仅补处理未完成的消耗品，不恢复已消费订单。
    void connect().then(async api => {
      const pending = Platform.OS === 'ios'
        ? await api.getPendingTransactionsIOS()
        : await api.getAvailablePurchases();
      if (active) pending.forEach(item => { void handlePurchase(item); });
    }).catch(() => {});
    return () => {
      active = false;
      updated.remove();
      failed.remove();
    };
  } catch {
    // Expo Go 等缺少内购模块的环境仍可体验免费生成。
    return;
  }
}

export async function purchaseTier(id: string) {
  if (request || !skus.includes(id)) return;
  const current = { id };
  request = current;
  void trackEvent('purchase_started', { productId: id });
  try {
    const iap = await connect();
    await iap.requestPurchase({ request: { apple: { sku: id }, google: { skus: [id] } }, type: 'in-app' });
  } catch (error) {
    if (request === current) handleError((error as { code?: string })?.code, id);
  }
}

subscribePurchases((_, id) => {
  if (request?.id === id) request = undefined;
});

export function currentPurchase() {
  return request?.id;
}
