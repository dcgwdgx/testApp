import storage from '@react-native-async-storage/async-storage';
import * as iap from 'react-native-iap';
import { Platform } from 'react-native';
import { listenForPurchases, subscribePurchases, purchaseTier, currentPurchase, loadPrices } from '../lib/purchases';
import { getBalance, spendPortrait, grantPurchase } from '../lib/wallet';

const purchase = { purchaseState: 'purchased', productId: 'gen_30', id: 'order', purchaseToken: 'token' };
let stop;
let receive;
const platform = Platform.OS;
beforeEach(() => {
  stop = listenForPurchases();
  receive = iap.purchaseUpdatedListener.mock.calls[0][0];
});
afterEach(() => {
  Platform.OS = platform;
  stop();
});

test('旧用户的积分和去重记录均保留，充值与扣次不会互相覆盖', async () => {
  await storage.multiSet([['@free_used', '1'], ['@remaining_credits', '4'], ['@processed_purchases', '["old"]']]);
  await Promise.all([grantPurchase('old', 10), grantPurchase('new', 60), spendPortrait(), grantPurchase('new', 60)]);
  expect(await getBalance()).toEqual({ free: false, credits: 63 });
});

test('有积分时优先使用免费机会，余额不足无法继续扣除', async () => {
  await grantPurchase('test', 1);
  await spendPortrait();
  expect(await getBalance()).toEqual({ free: false, credits: 1 });
  await spendPortrait();
  await expect(spendPortrait()).rejects.toThrow();
  expect((await getBalance()).credits).toBe(0);
});

test.each(['ios', 'android'])('%s 同一订单并发回调和确认失败重放只发一次', async os => {
  Platform.OS = os;
  iap.finishTransaction.mockRejectedValueOnce(new Error('offline'));
  await Promise.all([receive(purchase), receive(purchase)]);
  await receive(purchase);
  expect(iap.finishTransaction).toHaveBeenCalledTimes(2);
  expect((await getBalance()).credits).toBe(30);
});

test('未完成、未知状态、无标识及其他商品都不能发积分', async () => {
  for (const fields of [{ purchaseState: 'pending' }, { purchaseState: 'unknown' }, { id: '', purchaseToken: '' }, { productId: 'other' }]) {
    await receive({ ...purchase, ...fields });
  }
  expect(iap.finishTransaction).not.toHaveBeenCalled();
  expect((await getBalance()).credits).toBe(0);
});

test('写入失败不确认交易，再次回调仍可入账', async () => {
  storage.setItem.mockRejectedValueOnce(new Error('full'));
  await receive(purchase);
  expect(iap.finishTransaction).not.toHaveBeenCalled();
  await receive(purchase);
  expect((await getBalance()).credits).toBe(30);
});

test('取消购买结束等待，双击仅请求一次，跳过未返回价格的商品', async () => {
  const callback = jest.fn();
  const unsubscribe = subscribePurchases(callback);
  iap.fetchProducts.mockResolvedValueOnce([{ id: 'gen_30', displayPrice: '¥15.00' }, { id: 'gen_60' }]);
  expect(await loadPrices()).toEqual({ gen_30: '¥15.00' });
  await Promise.all([purchaseTier('gen_30'), purchaseTier('gen_30')]);
  expect(iap.requestPurchase).toHaveBeenCalledTimes(1);
  expect(currentPurchase()).toBe('gen_30');
  iap.purchaseErrorListener.mock.calls[0][0]({ code: 'user-cancelled' });
  expect(currentPurchase()).toBeUndefined();
  expect(callback).toHaveBeenCalledWith('cancelled', 'gen_30');
  unsubscribe();
});
