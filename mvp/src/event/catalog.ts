/**
 * 默认事件池。数据来自已注册的数据源，来源变更后索引跟着重建。
 */

import { createEventPool } from './pool.ts';
import type { EventPool } from './pool.ts';
import { loadRegisteredEvents, onSourcesChanged } from './registry.ts';
import './setup.ts';

let inner: EventPool = createEventPool(loadRegisteredEvents());

onSourcesChanged(() => {
  inner = createEventPool(loadRegisteredEvents());
});

export const eventPool: EventPool = {
  get size() {
    return inner.size;
  },
  all: () => inner.all(),
  list: () => inner.list(),
  byId: (id) => inner.byId(id),
  byRealm: (realm) => inner.byRealm(realm),
  byRealmStage: (realm, stage) => inner.byRealmStage(realm, stage),
  eligible: (query) => inner.eligible(query),
  byKind: (query) => inner.byKind(query),
};
