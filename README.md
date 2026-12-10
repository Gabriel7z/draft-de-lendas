# Draft de Lendas

Jogo entre amigos, no celular, em português do Brasil. Cada um monta um time de lendas no auge da carreira. No fim o jogo diz quem montou o melhor: campo com camisa e nome, nota de elenco, nota de time, ranking, placar de campo neutro e o que cada time acertou ou onde ficou curto.

Não precisa de conta. Entra com apelido, cria uma sala ou entra pelo código. De 2 a 8 pessoas, cada uma no próprio celular, com o estado sincronizado na hora.

## Como rodar

É preciso Node 22.

```bash
npm install
npm run dev
```

Abre `http://localhost:5173` no computador e no celular (os dois precisam alcançar essa máquina). O servidor da sala fica em `http://localhost:3788`. No modo de desenvolvimento o Vite encaminha a conexão em tempo real para lá.

Para testar no mesmo computador como se fossem três celulares, abre a sala em uma janela normal e em janelas anônimas, ou usa o atalho:

```bash
npm test
npm run sim
```

`npm test` cobre a busca (Fenômeno, Gaúcho, Noer, Croyff, Kross), a nota, um jogo de três pessoas e a sincronização por sala. `npm run sim` imprime o comentarista de um jogo de exemplo.

Para subir do jeito que iria para um servidor, ainda na sua máquina:

```bash
npm run build
npm start
```

Aí o site e as salas saem juntos em `http://localhost:3788`.

## Regras da mesa

O anfitrião escolhe antes de começar:

- **Serpentina.** A vez vai e volta. Quem escolhe o nome primeiro leva, e ninguém repete jogador nem técnico.
- **Livre.** Todo mundo monta ao mesmo tempo. Pode repetir craque, como na resenha do grupo.
- **Tempo.** Na serpentina, 30, 45 ou 60 segundos por escolha. No livre, 3, 5 ou 8 minutos para fechar o elenco. Dá para deixar sem tempo. Se a conexão de quem tem a vez cair e o tempo estiver desligado, o jogo escolhe sozinho depois de 20 segundos para a mesa não travar.

Cada um escolhe a formação (4-3-3, 4-4-2, 4-2-3-1, 4-1-2-3, 3-5-2, 3-4-3 e outras). O ataque fica para cima. Dá para arrastar o jogador de uma vaga para outra.

## Notas

As notas de pico são opinião editorial do jogo, o auge de cada um na própria função. Não são ranking oficial.

- A nota de elenco é a média crua desses picos.
- A nota de time parte da média já com desconto de quem joga fora de posição, soma o equilíbrio entre defesa, meio e ataque, e o ajuste do técnico. Não passa de 100.

Para mudar um nome, um apelido ou uma nota, edita `shared/data/`. Para mudar o peso da penalidade, do equilíbrio ou do técnico, edita `shared/config.ts`.

O banco começa com mais de 400 lendas e craques, de várias eras, e uma lista de técnicos. A busca ignora acento e aceita apelido e erro pequeno de digitação: Fenômeno, Gaúcho, Noer, Croyff, Kross.

## Comentarista

Se existir `OPENAI_API_KEY` ou `LLM_API_KEY`, o servidor pede um texto no estilo de transmissão para uma API compatível com a da OpenAI. O endereço e o modelo saem de `OPENAI_BASE_URL` e `OPENAI_MODEL` (ou `LLM_BASE_URL` e `LLM_MODEL`). O exemplo está em `.env.example`.

Sem chave, o jogo escreve o texto sozinho, com os números da partida. Os dois celulares continuam vendo o mesmo resultado.

## Placar

Os gols do campo neutro saem de um sorteio com semente. A semente usa a sala e os elencos, então todo mundo vê o mesmo placar. O vencedor do ranking é quem tem a maior nota de time. Se o campeão do turno simulado for outro, o comentarista avisa.

## O que falta para colocar online

Não há deploy feito. Para publicar:

1. Um processo só de Node (`npm run build && npm start`), com `PORT` definido pelo provedor.
2. As salas ficam na memória. Um servidor basta para a mesa. Se houver mais de uma instância, precisa de sala compartilhada (por exemplo Redis) e de sessão grudada no mesmo processo. Do jeito que está, reiniciar o servidor apaga as salas abertas.
3. HTTPS na frente, para o celular confiar no link.
4. A chave do comentarista, se quiser o texto com IA. Sem ela o jogo funciona.
5. O repositório ainda está como rascunho privado. Publicar o nome é um passo à parte, e não foi feito.

Não há conta, banco de dados nem aplicativo nas lojas. O atalho de “adicionar à tela inicial” usa o manifesto que já está no site.
