import { useState } from "react";
import { Shell } from "./App";
import { LeagueApp } from "./league/LeagueApp";
import { leagueTokenFromLocation, setLeagueHash } from "./links";
import { useP2pGame } from "./p2p/useP2pGame";

export function P2pApp() {
  const game = useP2pGame();
  const [intent, setIntent] = useState<"friends" | "solo" | "link" | null>(() => (leagueTokenFromLocation() ? "link" : null));
  if (intent) {
    return (
      <LeagueApp
        intent={intent}
        onExit={() => {
          setLeagueHash(null);
          setIntent(null);
        }}
      />
    );
  }
  return <Shell game={game} onLeague={setIntent} />;
}
