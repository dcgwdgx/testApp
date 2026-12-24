import AsyncStorage from '@react-native-async-storage/async-storage';
import { createQueue } from './serial';

const KEY = '@portrait_wallet_v1';
const LEGACY_KEYS = ['@free_used', '@remaining_credits', '@processed_purchases'];
const enqueue = createQueue();

export interface Balance {
  free: boolean;
  credits: number;
}

interface Wallet extends Balance {
  processed: string[];
}

const listeners = new Set<(balance: Balance) => void>();

export function subscribeBalance(listener: (balance: Balance) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function read(): Promise<Wallet> {
  const raw = await AsyncStorage.getItem(KEY);
  let wallet: Wallet;
  if (raw === null) {
    // 旧版三个键只在新账本尚未落盘时读取，升级时保留余额和已处理订单。
    const [[, used], [, credits], [, processed]] = await AsyncStorage.multiGet(LEGACY_KEYS);
    wallet = { free: used === null || used === '0', credits: Number(credits), processed: JSON.parse(processed ?? '[]') };
  } else {
    wallet = JSON.parse(raw);
  }
  if (typeof wallet?.free !== 'boolean' || !Number.isSafeInteger(wallet.credits) || wallet.credits < 0 ||
      !Array.isArray(wallet.processed) || !wallet.processed.every(id => typeof id === 'string')) {
    throw new Error('Unable to read your balance.');
  }
  return wallet;
}

async function save(wallet: Wallet) {
  // 余额和去重标识必须一次写入。落盘失败时保留商店交易，等待下一次回调。
  await AsyncStorage.setItem(KEY, JSON.stringify(wallet));
  const { free, credits } = wallet;
  listeners.forEach(listener => listener({ free, credits }));
}

export function getBalance(): Promise<Balance> {
  return enqueue(async () => {
    const { free, credits } = await read();
    return { free, credits };
  });
}

export function spendPortrait() {
  return enqueue(async () => {
    const wallet = await read();
    if (wallet.free) wallet.free = false;
    else if (wallet.credits > 0) wallet.credits--;
    else throw new Error('No credits available.');
    await save(wallet);
  });
}

export function grantPurchase(id: string, amount: number, previousId?: string) {
  return enqueue(async () => {
    const wallet = await read();
    if (!id || !Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(wallet.credits + amount)) {
      throw new Error('Invalid purchase.');
    }
    if (wallet.processed.includes(id) || (previousId && wallet.processed.includes(previousId))) return false;
    wallet.credits += amount;
    wallet.processed = [...wallet.processed.slice(-199), id];
    await save(wallet);
    return true;
  });
}
