// 同一份本地数据的读改写按调用顺序执行，单次失败不能阻断后续任务。
export function createQueue() {
  let tail = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = tail.then(task);
    tail = result.then(() => {}, () => {});
    return result;
  };
}
