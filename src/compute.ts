import { Worker } from "node:worker_threads";
import type { Analysis, Job, Scan } from "./analysis.ts";
import type { Result } from "./model.ts";

export function compute() {
  let worker: Worker | undefined,
    id = 0;
  const pending = new Map<
    number,
    { resolve: (r: Analysis | Result) => void; reject: (e: Error) => void }
  >();
  function run(job: Job) {
    if (!worker) {
      worker = new Worker(new URL("./worker.ts", import.meta.url), {
        execArgv: [],
      });
      worker.on("message", ({ id, error, result }) => {
        const task = pending.get(id);
        pending.delete(id);
        if (error) task?.reject(Error("Analysis failed"));
        else task?.resolve(result);
      });
      worker.on("error", () => console.warn("Analysis worker failed"));
      worker.on("exit", () => {
        worker = undefined;
        for (const task of pending.values())
          task.reject(Error("Worker stopped"));
        pending.clear();
      });
    }
    return new Promise<Analysis | Result>((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      worker!.postMessage({ id, job });
    });
  }
  return {
    analyze: (job: Scan) => run(job) as Promise<Analysis>,
    test: (...test: Parameters<typeof import("./engine.ts").backtest>) =>
      run({ test }) as Promise<Result>,
    stop: () => worker?.terminate(),
  };
}
