import { createGameServer } from "./app";

const port = Number(process.env.PORT ?? 3788);
const { httpServer } = createGameServer();

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Draft de Lendas em http://localhost:${port}`);
});
