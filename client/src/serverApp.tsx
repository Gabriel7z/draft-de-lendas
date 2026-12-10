import { useState } from "react";
import { Shell } from "./App";
import { LeagueApp } from "./league/LeagueApp";
import { leagueTokenFromLocation, setLeagueHash } from "./links";
import { useServerGame } from "./useServerGame";

export function ServerApp() {
  const game = useServerGame();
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
