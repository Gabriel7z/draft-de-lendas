import { Shell } from "./App";
import { useServerGame } from "./useServerGame";

export function ServerApp() {
  const game = useServerGame();
  return <Shell game={game} />;
}
