/**
 * Pesos da nota de time.
 *
 * A nota de elenco é a média crua dos picos, sem formação.
 * A nota de time começa na média já descontada quando alguém joga fora
 * da posição, e recebe o ajuste de equilíbrio e o do técnico.
 *
 * Tudo aqui é opinião do jogo, de propósito fácil de mudar.
 * As notas de cada lenda ficam em shared/data/.
 */
export const ratingConfig = {
  /** Lateral direita na esquerda, ponta invertida, meia do outro lado. */
  mirrorPenalty: 3,
  /** Função vizinha: ala na lateral, volante no meia, ponta no centroavante. */
  closePenalty: 5,
  /** Mesma faixa, outra função (zagueiro aberto na lateral). */
  sameLinePenalty: 6,
  /** Uma faixa de distância (zagueiro de volante, meia de ponta). */
  oneLinePenalty: 11,
  /** Duas faixas. */
  twoLinePenalty: 17,
  /** Três ou mais, ou qualquer troca que envolva o goleiro. */
  farPenalty: 26,
  gkPenalty: 34,

  /** Diferença máxima entre defesa, meio e ataque para o bônus cheio. */
  balanceFullSpread: 5,
  balanceFullBonus: 2.4,
  balanceOkSpread: 9,
  balanceOkBonus: 1,
  /** A partir daqui o time "fica curto" e perde ponto. */
  balanceBadSpread: 14,
  balanceBadPenalty: 2,

  /** (pico do técnico - baseline) × peso. Técnico 94 rende pouco menos de 2 pontos. */
  coachBaseline: 84,
  coachWeight: 0.18,
  missingCoachPenalty: 3,

  teamScoreCap: 100,
};

export const PICK_SECOND_OPTIONS = [0, 30, 45, 60] as const;
export const FREE_MINUTE_OPTIONS = [0, 3, 5, 8] as const;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

/** Se quem tem a vez cair da sala e o tempo estiver desligado, escolhe sozinho depois deste prazo. */
export const DISCONNECT_AUTOPICK_MS = 20_000;

export const BANK_NOTE =
  "As notas de pico são opinião editorial do jogo: o auge de cada um na própria função, não um ranking oficial. Dá para mudar os nomes em shared/data e os pesos em shared/config.ts.";
