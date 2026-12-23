import { get } from "node:http";
const request = get(
  {
    hostname: "127.0.0.1",
    port: 3280,
    path: "/healthz",
    headers: { host: new URL(process.env.HOUSTON_ORIGIN!).host },
    timeout: 3000,
  },
  (response) => {
    response.resume();
    process.exitCode = response.statusCode === 200 ? 0 : 1;
  },
);
request.on("timeout", () => request.destroy(Error("timeout")));
request.on("error", () => {
  process.exitCode = 1;
});
