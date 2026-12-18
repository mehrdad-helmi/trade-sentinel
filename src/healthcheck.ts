import { get } from "node:http";

const request = get(
	{
		hostname: "127.0.0.1",
		port: process.env.PORT ?? 3000,
		path: "/healthz",
		headers: { host: new URL(process.env.PUBLIC_ORIGIN!).host },
		timeout: 3000,
	},
	(response) => {
		response.resume();
		process.exitCode = response.statusCode === 200 ? 0 : 1;
	},
);
request.on("timeout", () => request.destroy(new Error("timeout")));
request.on("error", () => {
	process.exitCode = 1;
});
