# Draft de Lendas

Jogo entre amigos, no celular, em português do Brasil. Cada um monta um time de lendas no auge da carreira. No fim o jogo diz quem montou o melhor: campo com camisa e nome, nota de elenco, nota de time, ranking, placar de campo neutro e o que cada time acertou ou onde ficou curto.

O jogo publicado está em [https://gabriel7z.github.io/draft-de-lendas/](https://gabriel7z.github.io/draft-de-lendas/).

## Como jogar

Não precisa de conta. Abre o site, escolhe um apelido e cria a sala. O botão **Copiar link** manda o endereço da mesa. Cada amigo abre esse link no próprio celular, coloca o apelido e entra. De 2 a 8 pessoas.

A sala fica no celular de quem criou. Esse aparelho é quem confirma as escolhas, o relógio e o resultado, e todo mundo vê a mesma coisa. Se a tela fechar, abre o mesmo link de novo: a mesa reconhece o celular. Se quem criou sair de vez, o próximo da mesa assume.

No site, o comentarista escreve o texto sozinho, com os números da partida. Não há chave de inteligência artificial no navegador.

## Como rodar

É preciso Node 22.

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Esse modo usa o servidor Node da sala, em `http://localhost:3788`, e é o caminho em que o comentarista pode pedir um texto a uma API se existir chave no ambiente.

Para testar no mesmo computador como se fossem três celulares, abre a sala em uma janela normal e em janelas anônimas, ou usa o atalho:

```bash
npm test
npm run sim
```

`npm test` cobre a busca (Fenômeno, Gaúcho, Noer, Croyff, Kross), a nota, um jogo de três pessoas e a sincronização por sala. `npm run sim` imprime o comentarista de um jogo de exemplo.

O build que vai para o GitHub Pages é estático e joga direto entre os celulares, sem esse servidor:

```bash
npm run build:pages
npm run preview
```

Abre `http://127.0.0.1:4173/draft-de-lendas/`.

Para subir o site junto com o servidor Node, ainda na sua máquina:

```bash
npm run build:server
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

No GitHub Pages o texto sai das regras do jogo. A chave de uma API não entra no site.

Quem roda o servidor Node (`npm run dev` ou `npm run build:server && npm start`) pode definir `OPENAI_API_KEY` ou `LLM_API_KEY`. O servidor pede um texto no estilo de transmissão para uma API compatível com a da OpenAI. O endereço e o modelo saem de `OPENAI_BASE_URL` e `OPENAI_MODEL` (ou `LLM_BASE_URL` e `LLM_MODEL`). O exemplo está em `.env.example`. Sem chave, o servidor também escreve o texto sozinho.

## Placar

Os gols do campo neutro saem de um sorteio com semente. A semente usa a sala e os elencos, então todo mundo vê o mesmo placar. O vencedor do ranking é quem tem a maior nota de time. Se o campeão do turno simulado for outro, o comentarista avisa.

## Modo liga

Na tela inicial, a aba **Liga** abre duas formas de jogar. O draft rápido continua no outro botão.

**Liga com amigos.** Cada pessoa cria um clube: nome, sigla e duas cores. O escudo é só a sigla, sem logo. O comissário, quem criou, escolhe o caixa (520, 720 ou 980), o tamanho do elenco e se a temporada é turno único ou ida e volta. De 2 a 8 clubes. O draft gasta o caixa. Depois abre a janela: dá para vender ao mercado com deságio, contratar quem está livre e mandar proposta a outro clube, que aceita ou recusa. O comissário joga a rodada. A tabela, a artilharia e o texto da rodada aparecem para todo mundo. A premiação entra no caixa.

A liga fica no celular do comissário e chega nos outros pelo mesmo caminho direto do draft, pelo link `#l/`. Cada celular guarda uma cópia para olhar o clube se a conexão cair. Uma ação feita sem o comissário fica pendente até ele confirmar. **Copiar backup** ou **Baixar arquivo** guarda a temporada. Noutro aparelho, cola o backup e usa **Assumir a comissão neste celular**, ou o comissário passa a comissão para outro clube ainda na liga.

**Liga solo.** Você dirige um clube contra a CPU, no estilo do Brasileirão: 10, 16 ou 20 clubes, turno único ou ida e volta (20 clubes em ida e volta são 38 rodadas). O porte muda o começo. **Modesto** é clube pequeno: pouco caixa operacional, estrutura no nível 1 e meta na parte de baixo. **Médio** pede a metade da tabela. **Grande** chega com elenco e estrutura mais fortes e a diretoria cobra o G4; o caixa de transferência é menor porque o time já veio montado. Os rivais têm nomes inventados e as cores de camisa dos clubes da Série A. Não há escudo, mascote nem nome oficial. Os jogadores são as lendas de verdade, com as notas que já estão no jogo. A banca também compra, vende e responde proposta. No fim da temporada dá para seguir: quem cai pode ir para a Série B, e a seguinte abre com o mesmo elenco. Se a confiança da diretoria cair demais, você é demitido e aparece convite de outro clube. Tudo fica neste celular, com o mesmo backup. Uma liga antiga, guardada antes desta gestão, abre e ganha folha, estrutura e diretoria.

**Gestão**, na liga solo e na liga com amigos. A aba separa o caixa de transferência da folha, da bilheteria, do patrocínio e da obra. Dá para melhorar estádio, centro de treino, base e departamento médico com o dinheiro do clube. O olheiro acha jovem com potencial e a base revela um nome por temporada. Treino, idade, forma, moral, fôlego, lesão e suspensão entram na nota da partida. A tática (defensivo, equilibrado, ofensivo) também. **Levar à mesa** abre negociação de verdade: valor, salário, anos, bônus, percentual de revenda, empréstimo ou um reserva entregue na troca. A banca desconta o valor de quem sai. A banca contrapropõe conforme a necessidade e o caixa, e o agente pode recusar o salário. **Enviar proposta** continua o caminho antigo, só com o valor, para fechar rápido. A tabela narra o placar e os lances. A janela de transferências tem prazo, escolhido pelo comissário (1, 3, 5 ou 10 minutos), com contagem na tela. Quando ela fecha, proposta pendente expira e o mercado trava até a próxima: a pré-temporada e o meio da temporada. Um jogador livre ou do elenco pode ir a leilão, com lance mínimo, histórico e aviso de lance superado. O maior lance leva no fim do tempo, e um lance nos segundos finais empurra o relógio um pouco. Na liga solo a banca também cobre. O celular do comissário é o relógio.

A Copa do Brasil substitui o mata-mata antigo. É ida e volta, com pênaltis se o agregado empata, e o sorteio da chave anima na aba Copas. Na liga solo entram clubes da Série A, nomes da Série B e convidados. Entre amigos, a chave junta os clubes da liga e convidados da banca. Quem termina no G4 da Série A joga a Libertadores na temporada seguinte, com fase de grupos e mata-mata contra clubes sul-americanos de nome inventado e cor de camisa real. Premiação, cansaço e suspensão contam. Os títulos ficam no histórico.

No espírito de um manager de celular, a tabela abre com o pré-jogo: nota do adversário, ponto fraco e a forma recente. Depois do apito, o jogo do seu clube passa lance a lance. Dá para marcar capitão, cobrador de pênalti e de falta. A comissão técnica (auxiliar, preparador e treinador de goleiros) sai do caixa operacional. O empréstimo pode trazer opção de compra, exercida antes da temporada seguinte. A cobrança na tela do clube, uma por rodada, sobe a forma de quem acerta o canto. Não há compra com dinheiro real, moeda premium, anúncio nem vantagem paga.

Nada de clube, cor, jogador ou nota é buscado numa API. Está escrito no repositório.

## Onde o jogo está no ar

O site público é o GitHub Pages: [https://gabriel7z.github.io/draft-de-lendas/](https://gabriel7z.github.io/draft-de-lendas/). Cada push na `main` gera o site de novo, pelo workflow `.github/workflows/pages.yml`.

A partida não passa por um servidor nosso. Os celulares se acham por relays públicos (sem conta e sem chave) e, a partir daí, falam direto entre si. Quem criou a sala guarda a mesa. Se todo mundo fechar o jogo ao mesmo tempo, a sala acaba. Em algumas redes muito fechadas o celular pode não completar a ligação direta; aí vale tentar outra rede.

O servidor Node continua no repositório para quem quiser rodar a mesa num computador só, com o comentarista por IA. Nesse modo as salas ficam na memória daquele processo: reiniciar apaga a mesa, e mais de uma instância pediria um lugar compartilhado para as salas.

Não há conta, banco de dados nem aplicativo nas lojas. O atalho de “adicionar à tela inicial” usa o manifesto que já está no site.
