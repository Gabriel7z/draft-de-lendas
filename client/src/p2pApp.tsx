import { Shell } from "./App";
import { useP2pGame } from "./p2p/useP2pGame";

export function P2pApp() {
  const game = useP2pGame();
  return <Shell game={game} />;
}
