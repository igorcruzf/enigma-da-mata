# Enigma da mata

Jogo de dedução para 2 a 5 pessoas em volta da mesma mesa. O Saci se escondeu na mata, e cada um tem uma dica secreta de
onde ele está. Juntando todas as dicas, só sobra um lugar no mapa. Quem encontrar o Saci primeiro, ganha.

1. Cada pessoa recebe uma dica secreta, como "a até 2 passos de uma oca". Com 2 pessoas, cada uma joga com duas.
2. Para começar, cada um olha a própria dica e marca dois lugares onde o Saci não está.
3. Na sua vez, aponte um lugar e pergunte para alguém, em voz alta: "pode ser aqui?". A pessoa olha a dica dela e marca no
   próprio celular. A ficha redonda é "pode ser", e a quadrada é "não pode". Lugar com ficha quadrada está descartado.
4. Se a resposta for "não pode", você também marca um lugar onde, pela sua dica, o Saci não está.
5. Em vez de perguntar, dá para procurar o Saci: você marca que pode, e os outros respondem na roda. O primeiro "não pode"
   acaba com a procura, e você marca um lugar onde, pela sua dica, o Saci não está. Se ninguém disser que não pode, acabou:
   você achou.

**O jogo nunca responde por ninguém**, nem avisa quem marca errado: errar é risco da mesa. Por isso, uma procura em que
todos dizem que pode sempre acaba a partida. Se o Saci não estava lá, ele escapou e ninguém ganha. No fim as dicas se
abrem, e as marcas que não batiam com elas aparecem em laranja.

**Quem percebe um erro seu corrige**, mesmo que a marca seja antiga: troca "não pode" por "pode ser", ou tira. A mesa inteira
fica sabendo o que mudou e de quem era, e ninguém diz se estava certo. Só o dono mexe numa marca.

**A roda é da mesa.** O jogo não sabe de quem é a vez nem para quem é a pergunta: isso se diz em voz alta. A pergunta
aparece em todos os celulares, e quem não foi perguntado toca em "A pergunta não é para mim". Por isso ninguém trava a
partida: quem some só faz falta numa procura, e aí a mesa pode abrir a dica dessa pessoa e marcar por ela.

É uma versão digital, com tema, textos e desenhos próprios, da mecânica do jogo de tabuleiro Cryptid. Os mapas e as dicas
são sorteados pelo jogo a cada partida.

## Jeitos de jogar

- **Tela na mesa** (padrão): o mapa fica num tablet, na TV ou num celular que sobrar, à vista de todo mundo. No celular de
  cada um ficam a dica, o que já se sabe dos outros e, para apontar ou marcar, um mapa só com as próprias marcas. Também dá
  para apontar na tela da mesa: o toque escolhe o lugar, e ali aparecem Perguntar e Procurar. Marcar é sempre no celular.
  Se ela cair, a partida continua, e outra pode entrar no lugar.
- **Cada um no seu**: o mapa inteiro em todos os celulares.
- **Clássica ou assistida**: tocar numa pessoa mostra só as marcas dela no mapa. Na clássica, há uma folha para anotar à
  mão. Na assistida, a folha já vem com as dicas que ainda podem ser a dela, só pelas marcas que ela pôs.
- **Ajuda**: em qualquer momento da partida, um guia igual para todo mundo, com as dicas possíveis por escrito, o que tem no
  mapa e as regras.
- **Normal ou avançado**: no normal são 23 dicas possíveis. No avançado entram a oca e o ipê rosa, com mais uma
  dica (24), e o contrário de cada uma também vale: 48.

## Como funciona

Site 100% estático (GitHub Pages). A partida é um log de eventos que todos os aparelhos da sala guardam e trocam entre si
pela [biblioteca de salas da Igoteca](https://github.com/igorcruzf/academia_boardgame_backend) (`vendor/salas.js`). Por isso
fechar a aba não tira ninguém do jogo, e quem organiza pode sair. As dicas estão no log de todos, como em todo jogo da
Igoteca: a tela só mostra a cada pessoa o que ela pode ver, mas quem abrir as ferramentas do navegador acha o resto. É um
jogo entre amigos.

| Arquivo | O que faz |
|---|---|
| `nomes.js` | Os nomes: terrenos, bichos, ocas, ipês. Para trocar um nome, é só aqui |
| `mapa.js` | A grade, as distâncias, o que cada dica quer dizer e o sorteio de uma partida |
| `game.js` | As regras e o que cada tela pode ver |
| `falas.js` | As dicas e os lugares em português corrido |
| `desenho.js` | O mapa, as marcas, os ícones e a mata do fundo, em SVG. O chão é pintado uma vez e vira imagem, para o celular não sofrer |
| `app.js` | As telas dos celulares e a tela do meio da mesa |
| `vendor/salas.js` | Biblioteca de salas (cópia de `lib/dist/salas.js` do repositório do backend, 1.3 ou mais nova) |
| `/mesa.js`, `/base.js` | Da [Igoteca](https://github.com/igorcruzf/igorcruzf.github.io), os mesmos em todos os jogos |

O sorteio garante, em toda partida: um lugar só; nenhuma dica sobrando (sem qualquer uma delas, ficam pelo menos 2 a 4
lugares); e nenhuma dica que entregue o jogo (cada uma deixa de 22 a 84 dos 108 lugares).

## Rodar localmente

```bash
npm start   # http://localhost:3000
npm test    # as regras e o sorteio, sem navegador
```

`/mesa.js` e `/base.js` vêm da pasta `igorcruzf.github.io`, se ela estiver ao lado desta, ou do site.
