import { Home, Splash } from "./screens/Home";
import { Lobby } from "./screens/Lobby";
import { Draft } from "./screens/Draft";
import { Results } from "./screens/Results";
import type { Game } from "./useGame";

export function Shell({ game, onLeague }: { game: Game; onLeague?: (mode: "friends" | "solo") => void }) {
  const phase = game.room?.phase;

  return (
    <div className="app">
      {game.error ? (
        <div className="toast" role="status">
          {game.error}
        </div>
      ) : null}
      {game.room && !game.connected && !game.booting ? <div className="offline">Reconectando…</div> : null}
      {game.booting && !game.room ? <Splash /> : null}
      {!game.room && !game.booting ? <Home game={game} onLeague={onLeague} /> : null}
      {phase === "lobby" ? <Lobby game={game} /> : null}
      {phase === "formation" || phase === "draft" ? <Draft game={game} /> : null}
      {phase === "results" ? <Results game={game} /> : null}
    </div>
  );
}
