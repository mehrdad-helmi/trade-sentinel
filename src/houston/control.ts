import { createConnection } from "node:net";
import { z } from "zod";

export const command = z.strictObject({
  service: z.enum(["production", "staging"]),
  action: z.enum(["stop", "resume", "restart"]),
  started: z.string().max(40).datetime(),
});
export type Command = z.infer<typeof command>;

export function control(input: Command) {
  return new Promise<"completed" | "conflict" | "unavailable">((resolve) => {
    const socket = createConnection("/run/houston-control/command.sock");
    socket.setTimeout(56000, () => socket.destroy());
    socket.once("connect", () => socket.write(JSON.stringify(input) + "\n"));
    let reply = "";
    socket.setEncoding("utf8").on("data", (part) => {
      reply += part;
      if (reply.includes("\n")) {
        const status = reply.trim();
        if (status === "completed" || status === "conflict") resolve(status);
        socket.destroy();
      }
    });
    socket.once("error", () => socket.destroy());
    socket.once("close", () => resolve("unavailable"));
  });
}
