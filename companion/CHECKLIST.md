# TW2 Companion: checklist de atualizações

Versão atual: **0.8.1** (27/12/2026), atualizações pelo GitHub, Discord, resumo do dia, voltar a ligar, abrir logo no mundo e voltar à versão anterior; a 0.7.0 foi a primeira com a Estratega TW2

## 1. Próximas versões

### 0.6.3: acertar com o jogo real
- [ ] Medir quanto demora a volta de um farm a uma aldeia bárbara e corrigir a hora de regresso
- [ ] Marcar cada alvo do Farm como bárbaro ou de jogador (hoje contam todos como bárbaros, salvo os que estão em Jogadores)
- [ ] Opção «aldeia bárbara» também em Operações (ataques coordenados e fakes)
- [ ] Ter em conta os oficiais que mudam a velocidade, depois de ler os valores no jogo
- [ ] Testar o login de raiz, incluindo pelo Facebook
- [ ] Testar com ataques reais: Defesa, linha do tempo e pedido de apoio

### 0.7.x: menos escrita
- [ ] Colar uma lista de aldeias com nomes e coordenadas e criá-las de uma vez
- [ ] Colar relatórios e ataques (precisa de exemplos reais copiados do jogo)
- [ ] Mostrar a origem dos dados em cada módulo: manual, colado ou código partilhado
- [ ] Decidir o futuro da deteção de aldeias: bloqueá-la até haver resposta da InnoGames, ou retirá-la

### 0.8: atualizações pela internet
- [x] Escolher onde alojar as versões: GitHub
- [x] Procurar e descarregar versões a partir daí
- [ ] Assinar o instalador, para o Windows deixar de avisar (o certificado é pago)

### Mais tarde
- [ ] Simulador de combate (precisa de fórmulas confirmadas com relatórios reais)
- [ ] Operações em grupo ao vivo (precisa de um servidor)

### Mudança de plano
- A partir da 0.7.0 a aplicação carrega a Estratega TW2, que pode jogar sozinha nas partes que forem ligadas. As regras (§5) proíbem-no: o risco é de quem liga.

## 2. Passos para lançar uma versão

### Antes de compilar
- [ ] Cada erro corrigido tem um teste, com valores lidos no jogo sempre que possível
- [ ] Dados guardados pela versão anterior continuam a abrir (campos novos têm valor por omissão)
- [ ] Número da versão subido no `package.json` e no `package-lock.json`
- [ ] `README.md` e esta checklist atualizados

### Compilar e testar
- [ ] `npm run build:app` sem erros. Se falhar, os testes seguintes correm a versão antiga
- [ ] `npm test` passa todo
- [ ] `npx electron-builder --publish never` cria o instalador (numa pasta com caminho curto, senão falha)
- [ ] A versão empacotada abre e os módulos funcionam

### Confirmar no jogo, sem enviar nada
- [ ] A sessão mantém-se e o mundo abre
- [ ] Tempos de viagem iguais aos do jogo para uma aldeia bárbara e uma de jogador
- [ ] Modo rápido: Ctrl+Enter confirma, Ctrl+Espaço salta, anular funciona
- [ ] Dados de teste apagados no fim

### Publicar
- [ ] Cópia dos dados guardada (Definições > Guardar cópia)
- [ ] `node scripts/publish-local.mjs <instalador.exe> <versão> "%APPDATA%\tw2-companion\updates"` (na Linha de comandos; no PowerShell, usar `$env:APPDATA`)
- [ ] O botão «Atualizar para X» aparece, instala e reabre a app
- [ ] A versão certa aparece em Definições e os dados continuam lá
- [ ] Instalador e código-fonte da versão guardados

## 3. Se uma atualização correr mal
- [ ] Fechar a app e instalar por cima o instalador da versão anterior
- [ ] Apagar `latest.json` da pasta de atualizações, para a app não voltar a instalar a versão com erro
- [ ] Se faltarem dados: Definições > Repor cópia
- [ ] Corrigir e lançar com um número novo, nunca o mesmo: a app só tenta instalar cada versão uma vez ao abrir
