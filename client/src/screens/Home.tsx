import { useState } from "react";
import { BANK_NOTE } from "../../../shared/config";
import { coaches } from "../../../shared/data/coaches";
import { legends } from "../../../shared/legends";
import { extractToken } from "../links";
import { codeFromLocation, type Game } from "../useGame";

export function Home({ game }: { game: Game }) {
  const [nick, setNick] = useState(() => {
    try {
      return (JSON.parse(localStorage.getItem("draft-lendas-session") ?? "{}") as { nick?: string }).nick ?? "";
    } catch {
      return "";
    }
  });
  const [code, setCode] = useState(codeFromLocation);
  const [pending, setPending] = useState<"create" | "join" | "watch" | null>(null);

  async function run(kind: "create" | "join" | "watch") {
    setPending(kind);
    try {
      if (kind === "create") await game.create(nick);
      else if (kind === "join") await game.join(nick, code);
      else await game.watch(code);
    } catch {
      /* o aviso fica no topo */
    } finally {
      setPending(null);
    }
  }

  return (
    <main className="screen home">
      <header className="brand">
        <Ball />
        <p className="eyebrow">Entre amigos, cada um no seu celular</p>
        <h1>Draft de Lendas</h1>
        <p className="lede">Monta o time dos sonhos no auge de cada um. No fim, o comentarista diz quem entende de bola.</p>
      </header>

      <section className="card">
        <label className="field">
          <span>Apelido</span>
          <input
            value={nick}
            maxLength={16}
            autoComplete="nickname"
            enterKeyHint="done"
            placeholder="Como a mesa te chama"
            onChange={(event) => setNick(event.target.value)}
          />
        </label>
        <button className="btn gold" disabled={pending !== null} onClick={() => run("create")}>
          {pending === "create" ? "Abrindo a sala…" : "Criar sala"}
        </button>
      </section>

      <section className="card">
        <label className="field">
          <span>Código da sala</span>
          <input
            value={code}
            maxLength={200}
            autoCapitalize="characters"
            autoCorrect="off"
            placeholder="Link ou código da sala"
            onChange={(event) => {
              const value = event.target.value;
              setCode(value.includes("~") || value.includes("/") || value.includes("#") ? value : value.toUpperCase());
            }}
          />
        </label>
        <div className="split">
          <button className="btn gold" disabled={pending !== null} onClick={() => run("join")}>
            {pending === "join" ? "Entrando…" : "Entrar"}
          </button>
          <button className="btn ghost" disabled={pending !== null || extractToken(code).length < 4} onClick={() => run("watch")}>
            Só ver
          </button>
        </div>
      </section>

      <p className="fine">
        {legends.length} lendas e {coaches.length} técnicos no banco. Sem conta. De 2 a 8 pessoas. Quem cria a sala segura a mesa no próprio celular: manda o link e, se a tela fechar, abre de novo que a partida reconhece.
      </p>
      <p className="fine">{BANK_NOTE}</p>
    </main>
  );
}

export function Splash() {
  return (
    <main className="screen splash">
      <Ball />
      <h1>Draft de Lendas</h1>
      <p>Entrando no gramado…</p>
    </main>
  );
}

function Ball() {
  return (
    <svg className="ball" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="22" fill="#f2d15a" />
      <path
        d="M10 32h44M32 10c8 8 8 36 0 44M32 10c-8 8-8 36 0 44M16 20c10 5 22 5 32 0M16 44c10-5 22-5 32 0"
        fill="none"
        stroke="#123d22"
        strokeWidth="2"
      />
    </svg>
  );
}
