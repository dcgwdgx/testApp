// 仅在结果页明确选择再创作时，通知重新聚焦的生成页更换草稿。
let next: string | null | undefined;

export function editPhoto(original: string | null) {
  next = original;
}

export function takePhoto() {
  const value = next;
  next = undefined;
  return value;
}
