# TW2 Companion

Aplicação para Windows que abre o Tribal Wars 2 em janela inteira, com a Estratega TW2 dentro do jogo. A Estratega pode jogar por ti nas partes que ligares.

## O que tem
- **Vários mundos em separadores**, que reabrem na vez seguinte e entram logo no mundo.
- **Ícone junto ao relógio**, para continuar ligada com a janela fechada.
- **Central de avisos**: tudo o que aconteceu fica guardado, e cada aviso pode ir para o Windows, para o Discord ou para nenhum. Há horas de silêncio e um alarme para possíveis nobres.
- **Página para o telemóvel**: ataques, aldeias, gráficos e ligar ou desligar cada parte, em casa ou na rua. Vive em `web/`, no Vercel; a app Android (`android/`) mostra a mesma página.
- **Definições**: avisos, Estratega TW2, telemóvel, arranque com o Windows, cópias e atualizações.

Os painéis de planeamento que existiam até à 0.8 saíram, porque a Estratega TW2 faz o mesmo dentro do jogo. O que lá estava continua guardado e segue nas cópias.

## Estratega TW2
É a mesma da extensão do browser: `npm run sync` copia-a de `../twoverflow/dist/extension` para `public/estratega`, e a aplicação carrega-a na página de cada mundo. Desliga-se em **Definições**. Na primeira vez, tudo o que joga sozinho está desligado; depois, a aplicação volta a ligar o que estava ligado (opção em **Definições**).

De 5 em 5 segundos a aplicação pergunta a cada mundo o que está ligado (`window.estrategaTW2`, em `electron/bridge.ts`). Com isso faz:
- **Ícone junto ao relógio**: o que trabalha em cada mundo e **Parar tudo**.
- **Avisos no Discord**, por um webhook teu, dos ataques a chegar e do resumo do dia. O endereço fica cifrado no computador.
- **Cópia diária das definições** em `%APPDATA%/tw2-companion/copias`, das últimas duas semanas.

Versão modificada do [TW2Overflow](https://gitlab.com/relaxeaza/twoverflow), de Relaxeaza, com a licença AGPL-3.0 (`public/estratega/LICENCE.txt`). Quem recebe a aplicação pode pedir o código-fonte.

As [regras do jogo, §5](https://support.innogames.com/kb/TribalWars2/pt_PT/1542) proíbem bots, com possível bloqueio permanente.

## Telemóvel
O computador e o telemóvel trocam mensagens por uma caixa de correio (`web/api/caixa.js`), cifradas com AES-256-GCM (`electron/remote.ts`). A chave está só no código QR, depois do `#`, e nunca chega ao servidor. Sem ninguém a ver, o computador pergunta de 12 em 12 segundos; com alguém a ver, manda dados de 2,5 em 2,5. A última mensagem fica guardada até 7 dias. Só dá para ver, ligar, desligar e parar partes da Estratega TW2.
- Publicar a página: `npx vercel deploy --prod` em `web/`.
- Criar o APK: `android/build.sh`, sem o Android Studio.

## Atualizações
Ao abrir e de 30 em 30 segundos, a aplicação lê `<updateUrl>/versions.json` (endereço em `package.json`; vazio desliga). Só aceita ficheiros assinados com a nossa chave e com o SHA-512 certo.
- **Estratega TW2**: entra em vigor ao recarregar o jogo, sem instalar nada.
- **Aplicação**: descarrega em segundo plano; instala com o botão no topo ou na abertura seguinte e volta ao mundo onde estavas.
- **Voltar atrás**: em **Definições**, para a versão anterior. A que correu mal não volta a ser instalada.

Também continua a vigiar `%APPDATA%/tw2-companion/updates` (`scripts/publish-local.mjs`). O `latest.json` desta pasta também tem de vir assinado; sem a chave a aplicação ignora-o.

O instalador Windows pode ser assinado com um certificado. Sem certificado a compilação segue na mesma, sem assinatura:
- `CSC_LINK` e `CSC_KEY_PASSWORD`: certificado `.pfx` (ficheiro ou base64) e a palavra-passe.
- Azure Trusted Signing: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_CODE_SIGNING_ENDPOINT`, `AZURE_CODE_SIGNING_ACCOUNT`, `AZURE_CERT_PROFILE_NAME` e, se quiseres, `AZURE_PUBLISHER_NAME`.

Não metas o certificado no repositório.

Para preparar uma versão, depois de `npm run build`:

```bash
node scripts/make-release.mjs "release/TW2 Companion Setup X.Y.Z.exe" <chave.pem> <pasta>
node scripts/publish-local.mjs "release/TW2 Companion Setup X.Y.Z.exe" X.Y.Z <pasta-updates> <chave.pem>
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
- Os dados ficam neste computador. O login é feito no site do jogo; a aplicação não lê a palavra-passe.

## Código
- `electron/`: janelas, ícone, segurança do separador do jogo e notificações.
- `src/`: separadores e definições. `src/lib/`: dados guardados e entrada no mundo (testes em `tests/`).
