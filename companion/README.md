# TW2 Companion

Aplicação para Windows que abre o Tribal Wars 2 em janela inteira e junta, num painel lateral, ferramentas de planeamento e avisos. Os painéis não enviam comandos. A Estratega TW2, carregada dentro do jogo, pode jogar por ti nas partes que ligares.

## O que tem
- **Mundos separados**, cada um com as suas aldeias, listas e velocidades. Os separadores reabrem na vez seguinte.
- **O que faço agora?**: tudo o que está pendente, por urgência.
- **Farm, Construção, Recrutamento, Mercado**: listas, custos oficiais, temporizadores, planos reutilizáveis, metas e aviso de armazém cheio.
- **Defesa**: linha do tempo, unidade mais lenta provável, quem chega a tempo de apoiar, pedido de apoio para colar e indício de fakes.
- **Comandos e Operações**: hora de envio, modo de envio com contagem, ataques coordenados, comboios de nobres, fakes, janela online, probabilidade de conquista e partilha por código.
- **Modo rápido**: um passo de cada vez por cima do jogo, com as coordenadas já copiadas. Fazes a ação no jogo e confirmas com Ctrl+Enter; Ctrl+Espaço salta. A aplicação não clica nem escreve no jogo.
- **Jogadores, Diário, Mapa**: fichas, gráficos por semana, tribos, alcance e zonas.
- **Janelas extra**: painel destacado, mini contador sempre visível e ícone junto ao relógio.
- **Atalhos**: Ctrl+0 abre a visão geral; Ctrl+1 a 6 os módulos; Ctrl+7 Operações; Ctrl+8 Aldeias; Ctrl+9 Mapa; Esc fecha.

## Estratega TW2
É a mesma da extensão do browser: `npm run sync` copia-a de `../twoverflow/dist/extension` para `public/estratega`, e a aplicação carrega-a na página de cada mundo. Desliga-se em **Definições**. Na primeira vez, tudo o que joga sozinho está desligado; depois, a aplicação volta a ligar o que estava ligado (opção em **Definições**).

De 5 em 5 segundos a aplicação pergunta a cada mundo o que está ligado (`window.estrategaTW2`, em `electron/bridge.ts`). Com isso faz:
- **Ícone junto ao relógio**: o que trabalha em cada mundo e **Parar tudo**.
- **Avisos no Discord**, por um webhook teu, dos ataques a chegar e do resumo do dia. O endereço fica cifrado no computador.
- **Cópia diária das definições** em `%APPDATA%/tw2-companion/copias`, das últimas duas semanas.

Versão modificada do [TW2Overflow](https://gitlab.com/relaxeaza/twoverflow), de Relaxeaza, com a licença AGPL-3.0 (`public/estratega/LICENCE.txt`). Quem recebe a aplicação pode pedir o código-fonte.

As [regras do jogo, §5](https://support.innogames.com/kb/TribalWars2/pt_PT/1542) proíbem bots, com possível bloqueio permanente.

## Deteção das aldeias
Vem desligada. Quando ligada em **Aldeias**, corre um script de leitura na página do jogo e copia nomes, coordenadas, recursos e níveis de produção. Não faz pedidos nem ações.

As [regras do jogo, §5](https://support.innogames.com/kb/TribalWars2/pt_PT/1542) proíbem scripts sem abrir exceção para os que só leem, com possível bloqueio permanente. Usa por tua conta e risco.

## Atualizações
Ao abrir e de hora a hora, a aplicação lê `<updateUrl>/versions.json` (endereço em `package.json`; vazio desliga). Só aceita ficheiros assinados com a nossa chave e com o SHA-512 certo.
- **Estratega TW2**: entra em vigor ao recarregar o jogo, sem instalar nada.
- **Aplicação**: descarrega em segundo plano; instala com o botão no topo ou na abertura seguinte e volta ao mundo onde estavas.
- **Voltar atrás**: em **Definições**, para a versão anterior. A que correu mal não volta a ser instalada.

Também continua a vigiar `%APPDATA%/tw2-companion/updates` (`scripts/publish-local.mjs`).

Para preparar uma versão, depois de `npm run build`:

```bash
node scripts/make-release.mjs "release/TW2 Companion Setup X.Y.Z.exe" <chave.pem> <pasta>
```

A chave privada fica fora do projeto. Sem ela não se podem lançar mais atualizações.

## Executar
Precisa de Node.js 22.12 ou superior.

```bash
npm install
npm run dev     # desenvolvimento
npm start       # versão compilada
npm test        # testes
npm run build   # instalador em release/
```

## Notas
- Unidades e edifícios vêm da [ajuda oficial](https://support.innogames.com/kb/TribalWars2/pt_PT/1537). A produção é a base, sem bónus.
- A distância assume o mapa hexagonal. Compara um tempo com o do jogo e, se for preciso, ajusta em Definições.
- As horas são as do computador.
- Os dados ficam neste computador. O login é feito no site do jogo; a aplicação não lê a palavra-passe.

## Código
- `electron/`: janelas, ícone, segurança do separador do jogo e notificações.
- `src/lib/`: regras do jogo, planeamento, deteção, dados e avisos (testes em `tests/`).
- `src/modules/`: painéis.
