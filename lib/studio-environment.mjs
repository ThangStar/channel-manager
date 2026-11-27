import { AsyncLocalStorage } from "node:async_hooks";

const workerEnvironment = new AsyncLocalStorage();

export function runWithStudioEnvironment(env, handle) {
  return workerEnvironment.run(env, handle);
}

export function getStudioEnvironment() {
  return workerEnvironment.getStore() ?? process.env;
}
