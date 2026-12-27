# TW2 Companion

Aplicação para Windows que abre o Tribal Wars 2 e carrega dentro dele a **Estratega TW2**.

**[Descarregar a última versão](../../releases/latest)**: abre o ficheiro `TW2-Companion-Setup-….exe`. O Windows pode avisar que não conhece o autor, porque o instalador não tem certificado pago. A partir daí, a aplicação atualiza-se sozinha.

> As [regras do jogo, §5](https://support.innogames.com/kb/TribalWars2/pt_PT/1542), proíbem ferramentas que jogam por ti, com possível bloqueio permanente da conta. Usa por tua conta e risco. Este projeto não tem ligação à InnoGames.

## O que está aqui
- `companion/`: a aplicação (Electron, React, TypeScript).
- `twoverflow/`: a Estratega TW2, versão modificada do [TW2Overflow](https://gitlab.com/relaxeaza/twoverflow), de Relaxeaza.

## Gerar a partir do código
```bash
cd twoverflow && npm ci && node make.js --lint --minify --extension
cd ../companion && npm ci && npm run build
```

## Licença
AGPL-3.0, como o projeto original. Ver `LICENSE`.
