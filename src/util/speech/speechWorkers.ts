import type { SpeechWorkerApi } from '../../lib/speech/speech.worker';
import type { Connector } from '../PostMessageConnector';

import { createConnector } from '../PostMessageConnector';

type PooledWorker = {
  connector: Connector<SpeechWorkerApi>;
  worker: Worker;
  fileNames: Set<string>;
  jobs: number;
  idleTimeout?: number;
};

// Each worker keeps its own copy of a model (about 45 MB), so the pool stays small
const MAX_ASR_WORKERS = 2;
// Wasm memory never shrinks, so an idle worker is terminated to free it
const IDLE_TIMEOUT = 60 * 1000;

const asrWorkers: PooledWorker[] = [];
let lidWorker: PooledWorker | undefined;

function createPooledWorker(onFail: NoneToVoidFunction): PooledWorker {
  const worker = new Worker(new URL('../../lib/speech/speech.worker.ts', import.meta.url), { type: 'module' });
  const pooled: PooledWorker = {
    connector: createConnector<SpeechWorkerApi>(worker),
    worker,
    fileNames: new Set(),
    jobs: 0,
  };

  // A script that failed to load, or an error nothing caught, answers no request, so the next job gets a new worker
  worker.addEventListener('error', () => {
    clearTimeout(pooled.idleTimeout);
    pooled.connector.rejectAll(new Error('Speech worker failed'));
    pooled.connector.destroy();
    worker.terminate();
    onFail();
  });

  return pooled;
}

function removeAsrWorker(pooled: PooledWorker) {
  const index = asrWorkers.indexOf(pooled);
  if (index !== -1) asrWorkers.splice(index, 1);
}

function acquire(pooled: PooledWorker, onTerminate: NoneToVoidFunction) {
  pooled.jobs++;
  clearTimeout(pooled.idleTimeout);

  let isReleased = false;
  return () => {
    if (isReleased) return;
    isReleased = true;

    pooled.jobs--;
    if (pooled.jobs) return;

    pooled.idleTimeout = window.setTimeout(() => {
      pooled.connector.destroy();
      pooled.worker.terminate();
      onTerminate();
    }, IDLE_TIMEOUT);
  };
}

// A worker for one recognition job on the file: an idle one that has it loaded, else a new one while the pool has
// room, else the least busy one. Jobs on the same worker interleave.
export function acquireAsrWorker(fileName: string) {
  const withFile = asrWorkers.filter((pooled) => pooled.fileNames.has(fileName));
  let pooled = withFile.find(({ jobs }) => !jobs);
  if (!pooled && asrWorkers.length < MAX_ASR_WORKERS) {
    const created = createPooledWorker(() => removeAsrWorker(created));
    pooled = created;
    asrWorkers.push(created);
  }
  pooled ??= [...asrWorkers].sort((a, b) => a.jobs - b.jobs)[0];
  pooled.fileNames.add(fileName);

  const instance = pooled;
  const release = acquire(instance, () => removeAsrWorker(instance));
  return { connector: instance.connector, release };
}

// Language ID, file saving and the library version run on a worker of their own
export function acquireLidWorker() {
  if (!lidWorker) {
    const created = createPooledWorker(() => {
      if (lidWorker === created) lidWorker = undefined;
    });
    lidWorker = created;
  }

  const instance = lidWorker;
  const release = acquire(instance, () => {
    if (lidWorker === instance) lidWorker = undefined;
  });
  return { connector: instance.connector, release };
}

export async function runOnLidWorker<T>(callback: (connector: Connector<SpeechWorkerApi>) => Promise<T>) {
  const { connector, release } = acquireLidWorker();
  try {
    return await callback(connector);
  } finally {
    release();
  }
}
