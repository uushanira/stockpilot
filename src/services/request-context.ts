import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
interface RequestContext { requestId: string; userId?: string }
const storage = new AsyncLocalStorage<RequestContext>();
export const runWithRequestContext = (requestId: string, next: () => void): void => storage.run({ requestId }, next);
export const setRequestActor = (userId: string): void => { const context = storage.getStore(); if (context) context.userId = userId; };
export const currentRequestContext = (): RequestContext => storage.getStore() ?? { requestId: randomUUID() };
