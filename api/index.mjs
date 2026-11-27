import { createApp } from "../server/app.js";

const app = await createApp({ logger: false });
await app.ready();

export default function handler(req, res) {
  app.server.emit("request", req, res);
}
