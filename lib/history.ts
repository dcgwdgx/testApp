import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { createQueue } from './serial';

const HISTORY_KEY = '@pet_portrait_history';
const MAX_ITEMS = 10;
const enqueue = createQueue();

interface Metadata {
  id: string;
  timestamp: number;
  styleId: string;
  styleLabel: string;
}

export interface Portrait {
  originalBase64: string;
  resultBase64: string;
}

type RecordItem = Metadata & (Portrait | { files: true });
export type HistoryEntry = Metadata & { thumbnail: string };

function files(id: string) {
  // 只保存内部标识，每次从应用当前沙盒目录还原路径。
  if (!/^[a-z0-9]+$/.test(id) || !FileSystem.documentDirectory) throw new Error('Invalid portrait location.');
  const prefix = `${FileSystem.documentDirectory}portrait-${id}`;
  return { original: prefix + '-original.jpg', result: prefix + '-result.jpg' };
}

async function read(): Promise<RecordItem[]> {
  const list = JSON.parse((await AsyncStorage.getItem(HISTORY_KEY)) ?? '[]');
  if (!Array.isArray(list) || !list.every(item =>
    typeof item?.id === 'string' && /^[a-z0-9]+$/.test(item.id) && typeof item.styleLabel === 'string' &&
    (item.files === true || (typeof item.originalBase64 === 'string' && typeof item.resultBase64 === 'string'))
  )) throw new Error('Cannot read history.');
  return list;
}

function removeFiles(entry: RecordItem) {
  if (!('files' in entry)) return;
  return Promise.all(Object.values(files(entry.id)).map(uri =>
    FileSystem.deleteAsync(uri, { idempotent: true })
  ));
}

export function loadHistory(): Promise<HistoryEntry[]> {
  return enqueue(async () => (await read()).map(entry => ({
    id: entry.id,
    timestamp: entry.timestamp,
    styleId: entry.styleId,
    styleLabel: entry.styleLabel,
    thumbnail: 'files' in entry ? files(entry.id).result : entry.resultBase64,
  })));
}

export function openPortrait(id: string): Promise<Portrait & Metadata> {
  return enqueue(async () => {
    const entry = (await read()).find(item => item.id === id);
    if (!entry) throw new Error('Portrait unavailable.');
    if (!('files' in entry)) return entry;
    const paths = files(id);
    const readImage = async (uri: string) =>
      'data:image/jpeg;base64,' + await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const [originalBase64, resultBase64] = await Promise.all([readImage(paths.original), readImage(paths.result)]);
    const { id: entryId, timestamp, styleId, styleLabel } = entry;
    return { id: entryId, timestamp, styleId, styleLabel, originalBase64, resultBase64 };
  });
}

export function saveToHistory({ originalBase64, resultBase64, styleId, styleLabel }: Portrait & Pick<Metadata, 'styleId' | 'styleLabel'>) {
  return enqueue(async () => {
    const list = await read();
    const timestamp = Date.now();
    const id = timestamp.toString(36) + Math.random().toString(36).slice(2, 10);
    const metadata = { id, timestamp, styleId, styleLabel };
    const entry: RecordItem = Platform.OS === 'web'
      ? { ...metadata, originalBase64, resultBase64 }
      : { ...metadata, files: true };

    try {
      if ('files' in entry) {
        const paths = files(id);
        const write = (uri: string, data: string) => FileSystem.writeAsStringAsync(
          uri, data.replace(/^data:image\/\w+;base64,/, ''), { encoding: FileSystem.EncodingType.Base64 },
        );
        await write(paths.original, originalBase64);
        await write(paths.result, resultBase64);
      }
      list.unshift(entry);
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_ITEMS)));
    } catch (error) {
      await removeFiles(entry)?.catch(() => {});
      throw error;
    }
    // 先提交索引，再淘汰旧图。旧版内嵌图片仍可打开，随使用自然轮换。
    await Promise.allSettled(list.slice(MAX_ITEMS).map(removeFiles));
  });
}

export function deleteFromHistory(id: string) {
  return enqueue(async () => {
    const list = await read();
    const entry = list.find(item => item.id === id);
    if (!entry) return;
    await removeFiles(entry);
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(list.filter(item => item.id !== id)));
  });
}

export function clearHistory() {
  return enqueue(async () => {
    if (Platform.OS !== 'web' && FileSystem.documentDirectory) {
      // 索引受损时也能清除本应用的历史文件，包括意外退出遗留的文件。
      const dir = FileSystem.documentDirectory;
      const names = await FileSystem.readDirectoryAsync(dir);
      await Promise.all(names.filter(name => /^portrait-[a-z0-9]+-(original|result)\.jpg$/.test(name))
        .map(name => FileSystem.deleteAsync(dir + name, { idempotent: true })));
    }
    await AsyncStorage.removeItem(HISTORY_KEY);
  });
}
