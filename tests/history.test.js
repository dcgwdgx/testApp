import storage from '@react-native-async-storage/async-storage';
import * as fs from 'expo-file-system/legacy';
import { saveToHistory, openPortrait, deleteFromHistory, clearHistory, loadHistory } from '../lib/history';

jest.mock('expo-file-system/legacy', () => {
  const files = new Map();
  return {
    documentDirectory: 'file:///data/', EncodingType: { Base64: 'base64' }, files,
    writeAsStringAsync: jest.fn(async (uri, data) => files.set(uri, data)),
    readAsStringAsync: jest.fn(async uri => files.get(uri)),
    deleteAsync: jest.fn(async uri => files.delete(uri)),
    readDirectoryAsync: jest.fn(async dir => Array.from(files.keys(), uri => uri.slice(dir.length))),
  };
});

const key = '@pet_portrait_history';
const photo = i => ({
  originalBase64: 'data:image/jpeg;base64,original' + i, resultBase64: 'data:image/jpeg;base64,result' + i,
  styleLabel: 'Royal', styleId: 'royal',
});

beforeEach(() => fs.files.clear());

test('并发保存保留最近十条，淘汰、单删和清空只删除历史文件', async () => {
  await Promise.all(Array.from({ length: 12 }, (_, i) => saveToHistory(photo(i))));
  const list = await loadHistory();
  expect(list).toHaveLength(10);
  expect(await storage.getItem(key)).not.toMatch(/base64/);
  expect(fs.files.size).toBe(20);
  expect(await openPortrait(list[0].id)).toEqual(expect.objectContaining(photo(11)));
  expect(await openPortrait(list[9].id)).toEqual(expect.objectContaining(photo(2)));
  await deleteFromHistory(list[1].id);
  expect(fs.files.size).toBe(18);
  fs.files.set('file:///data/other.jpg', 'keep');
  await clearHistory();
  expect(fs.files.size).toBe(1);
  expect(await loadHistory()).toEqual([]);
});

test('旧记录与新记录可以混用，写索引失败清理新文件并保留原记录', async () => {
  await storage.setItem(key, JSON.stringify([{ ...photo(1), id: 'legacy', timestamp: 1 }]));
  storage.setItem.mockRejectedValueOnce(new Error('full'));
  await expect(saveToHistory(photo(2))).rejects.toThrow('full');
  expect(fs.files.size).toBe(0);
  await saveToHistory(photo(3));
  expect(await openPortrait('legacy')).toEqual(expect.objectContaining(photo(1)));
  expect(await loadHistory()).toHaveLength(2);
});

test('损坏的索引不能覆盖，清空后可正常使用', async () => {
  await storage.setItem(key, 'oops');
  await expect(saveToHistory(photo(1))).rejects.toThrow();
  expect(await storage.getItem(key)).toBe('oops');
  await clearHistory();
  await saveToHistory(photo(2));
  expect(await loadHistory()).toHaveLength(1);
});
