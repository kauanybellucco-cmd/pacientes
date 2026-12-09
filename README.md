# Instalação

## Nuvem (uma vez, na conta Google da profissional, com verificação em duas etapas)

1. Instale o Node.js (nodejs.org) e, no terminal: `npm install -g @google/clasp`
2. Ative a API do Apps Script em https://script.google.com/home/usersettings
3. Nesta pasta: `clasp login`, depois `clasp create-script --type standalone --title "Gestao de Pacientes" --rootDir src`
   e `clasp push --force`. O create sobrescreve `src/appsscript.json`: restaure a versão do projeto (fuso America/Sao_Paulo, acesso ANYONE_ANONYMOUS) e rode `clasp push --force` de novo.
4. No editor (`clasp open-script`): execute `setup` e autorize; depois `agendarBackup`.
5. Publique: `clasp create-deployment --description "v1"`. Anote o código da implantação e coloque a URL
   `https://script.google.com/macros/s/<código>/exec` em `web/config.js` (NUVEM.url).
   Confira em Implantar > Gerenciar implantações: Executar como **eu**, Quem pode acessar **Qualquer pessoa**.

Atualizar a nuvem depois de mudar `src/`: `clasp push` e `clasp update-deployment <código>` (o link continua o mesmo).

## Publicar o app

Endereço: https://kauanybellucco-cmd.github.io/pacientes/
Cada `git push` que mude `web/` publica sozinho (GitHub Actions). Lembre de aumentar VERSAO em `web/sw.js`.

## Ativar o app

1. No editor, execute `gerarCodigoAtivacao`. O código aparece no registro de execução e vale 30 minutos.
2. No primeiro aparelho, abra o app e preencha usuário, PIN (4 números) e o código.
3. Nos outros aparelhos: mesmo usuário e PIN, código em branco. As fichas são baixadas.
4. Instale na tela inicial (Android: menu ⋮ > Adicionar à tela inicial; iPhone/iPad: Compartilhar > Adicionar à Tela de Início).
5. Deixe a senha de bloqueio de tela do aparelho ligada.

Esqueceu o PIN: no editor, execute `redefinirAcesso` (desconecta todos os aparelhos e gera um código novo).
Os dados continuam na planilha. No aparelho, "Esqueci o PIN" > apagar dados > entrar com o PIN novo.

## Testar neste computador

`node ferramentas/servidor-local.js` e abra http://localhost:8123. Use só pacientes fictícios.
