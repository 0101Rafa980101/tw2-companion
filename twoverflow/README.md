# Estratega TW2

Extensão privada para Tribal Wars 2: Farm, construção, recrutamento, planeador de guerra e avisos.

Versão modificada do [TW2Overflow](https://gitlab.com/relaxeaza/twoverflow), de Relaxeaza, com a licença AGPL-3.0 (ver `LICENCE`). Alterada desde 27/12/2026.

## Gerar

```
npm install
node make.js --lint --minify --extension
```

A extensão fica em `dist/extension`.

## Testar

```
node test/assist.js
node test/modules.js
node test/war.js
```

`test/new-modules.js` e `test/builder-queue.js` recebem um ficheiro com os custos dos edifícios do jogo.
