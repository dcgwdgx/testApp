import { launchImageLibraryAsync } from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

const MAX_SIZE = 1024;
const JPEG_QUALITY = 0.8;

export async function pickAndResizeImage() {
  const result = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
  });

  if (result.canceled || !result.assets[0]) {
    return null;
  }

  const asset = result.assets[0];

  // 一些平台会忽略系统裁剪选项。先居中裁正方形，避免拉伸和小图放大。
  const side = Math.min(asset.width, asset.height);
  const crop = {
    originX: Math.floor((asset.width - side) / 2),
    originY: Math.floor((asset.height - side) / 2),
    width: side,
    height: side,
  };
  const resized = await manipulateAsync(
    asset.uri,
    [
      ...(side && asset.width !== asset.height ? [{ crop }] : []),
      ...(!side || side > MAX_SIZE ? [{ resize: { width: MAX_SIZE } }] : []),
    ],
    { format: SaveFormat.JPEG, compress: JPEG_QUALITY, base64: true },
  );
  if (!resized.base64) throw new Error('Missing image data.');
  return { uri: resized.uri, base64: resized.base64 };
}
