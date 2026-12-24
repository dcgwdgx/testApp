import type { Portrait } from './history';

// 页面跳转只交接一次，不把大图塞进路由参数。每个结果页持有自己的快照。
let pending: (Portrait & { fromHistory?: boolean; historyFailed?: boolean; balanceFailed?: boolean }) | null = null;

export function setResult(value: NonNullable<typeof pending>) {
  pending = value;
}

export function getResult() {
  return pending;
}

export function releaseResult(value: typeof pending) {
  if (value === pending) pending = null;
}
