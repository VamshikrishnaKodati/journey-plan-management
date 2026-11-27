import { createApp } from "./server/app.js";

const app = await createApp({ logger: false });
const port = Number(process.env.PORT || 3001);
try {
  await app.listen({ host: "0.0.0.0", port });
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await app.close();
  });
