import { parentPort } from "node:worker_threads";
import { analyzer, type Job } from "./analysis.ts";
import { backtest } from "./engine.ts";
const analyze = analyzer();
parentPort!.on("message", ({ id, job }: { id: number; job: Job }) => {
  try {
    const result = "test" in job ? backtest(...job.test) : analyze(job);
    parentPort!.postMessage({ id, result });
  } catch {
    parentPort!.postMessage({ id, error: true });
  }
});
