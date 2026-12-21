import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { compare, type Experiment, type Comparison } from "./research.ts";
if (!isMainThread && workerData?.experiment)
  parentPort!.postMessage(compare(workerData.experiment));
export function experiment(input: Experiment) {
  return new Promise<Comparison>((resolve, reject) => {
    const worker = new Worker(new URL("./lab.ts", import.meta.url), {
      workerData: { experiment: input },
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 160 },
    });
    const timeout = setTimeout(() => void worker.terminate(), 45000);
    worker
      .once("error", reject)
      .once("message", resolve)
      .once("exit", () => {
        clearTimeout(timeout);
        reject(Error("Research interrupted"));
      });
  });
}
