# Sistema de gestão de pacientes (estética)

Responda em português. O dono do projeto não é desenvolvedor: explique em linguagem simples.
Siga as decisões do dono; quando discordar tecnicamente, diga a ressalva, sem trocar a decisão dele pela sua.

## O que é
Uso: só a profissional, em celular, tablet e computador. Requisito: custo zero. Sem módulo financeiro (caixa/contas); formação de preço e custos de produtos entram (pedido da dona, 09/12/2026).
Requisitos do dono: parecer um app, entrar com usuário + PIN de 4 números (sem depender do login Google),
resposta imediata ao clique e funcionar sem internet sem perder dados.

Arquitetura "local primeiro":
- `web/`: app instalável (PWA), publicado no GitHub Pages (código público, nenhum dado no código).
  Dados ficam no aparelho (IndexedDB), criptografados com chave derivada do PIN; tela responde sem esperar a rede.
- Nuvem: planilha Google (banco) + Drive (pasta por paciente), via Apps Script (`src/`).
  Cada gravação local entra numa fila, que a sincronização envia quando houver internet.

## Arquivos
web/ (o app):
- config.js: campos de cada entidade (mesmos ids de src/Config.js = colunas da planilha; mude nos dois) e NUVEM.url.
  Tipo `sugestao` (ex.: profissão): texto livre com lista = opcoes + valores já digitados nos registros.
  Cadastro do paciente definido pela dona (08/12/2026): só nome obrigatório; validações ficam para depois.
  Endereço em campos (09/12/2026): cep, numero, endereco (rua), complemento, bairro, cidade, uf. O CEP completo
  busca no ViaCEP (só o CEP sai do aparelho; liberado no connect-src da CSP) e preenche rua/bairro/cidade/UF.
  Coluna antiga "observacoes" pode ficar vazia na planilha (o servidor só acrescenta colunas, não apaga).
  Estrutura da ficha definida pela dona (08/12/2026): abas Cadastro (dados + histórico de atendimento com tudo do
  paciente), Avaliações (consultas e acompanhamentos juntos; fotos ficam dentro de cada avaliação, campo
  avaliacao_id), Planos (o que se apresenta à paciente após a consulta), Termos. A entidade "consultas" foi
  retirada (a aba Consultas da planilha ficou vazia). Fichas de anamnese/reavaliação: a dona vai enviar os campos.
  Próximo sobre termos: acompanhar documentos pendentes para não caírem no esquecimento.
  Avaliação (09/12/2026): tipos Consulta, Reavaliação e Outros (filtro junto com período no módulo Avaliações);
  data vem com o dia do lançamento. É o caderno de anotações da profissional; a dona vai enviar um roteiro.
  Salvamento automático (config autosalvar): grava 0,5 s após parar de digitar, ao sair do campo, ao trocar de
  tela, em segundo plano e antes de bloquear; campo oculto situacao = Em aberto / Concluída ("Concluir avaliação").
  Avaliação em aberto: aviso na ficha, linha na Visão geral, filtro "Só em aberto". Fila de envio guarda só a
  versão mais recente de cada registro (cofre.gravar apaga entradas antigas do mesmo id).
  Excluir (09/12/2026): marca excluido_em (coluna em todas as abas; a linha continua na planilha). ativo() esconde
  o registro e tudo de paciente excluída; menu Lixeira restaura. Termos assinados não podem ser excluídos.
  Avaliação em aberto tem "Descartar"; demais telas têm "Excluir" (avaliação, foto, plano, paciente, modelo).
  Retorno (tipo "retorno" em config.js): data digitada, atalhos 15/30/60/90 dias ou nº de dias (contados da data da
  avaliação) e "Sem retorno" (campo oculto sem_retorno = "sim").
  Visual (09/12/2026): fiel ao modelo HTML da dona (paleta oliva/dourado/creme, Georgia + Arial, menu lateral
  que vira coluna de ícones em telas < 700px, cabeçalho com título/subtítulo/perfil, cartões e selos do modelo).
  Menu = módulos: Visão geral, Pacientes, Avaliações, Planos de tratamento, Termos (+ Bloquear).
  Visão geral é provisória (a dona vai definir o uso): indicadores, próximos retornos (campo retorno da
  avaliação), acompanhamentos e acessos rápidos. Campos de formulário ficam em 16px (iPhone dá zoom abaixo).
  Redesign do dev (09/12/2026, CSS anexado ao fim de estilos.css): cabeçalho = módulo; page-head = sobretítulo,
  título da tela e ações (Voltar + botão principal); formulários com etapas (uma por seção), seções com ícone
  (SECOES em config.js), campos em 2 colunas (largura 3-4 ou textarea = linha inteira) e rodapé Cancelar/Salvar.
  Refinamento (10/12/2026, pedido da dona: visual mais profissional): bloco "Refinamento visual" no fim de estilos.css
  com escala menor (texto 13,5px, botões 34px, campos 36px, menu 212px). Em tela de toque (pointer: coarse) os campos
  continuam com 16px por causa do zoom do iPhone. Menu lateral recolhível (botão « / », só ícones; preferência em
  localStorage menuRecolhido, que é só aparência).
- cofre.js: banco local criptografado (AES-GCM, PBKDF2), usuário/PIN local, bloqueio por tentativas, fila de envio,
  segredos (token da nuvem). Gravações em série (emOrdem) para uma versão antiga nunca sobrescrever a nova.
  Lojas: registros, fila (registros a enviar), arquivos (fotos, miniaturas `mini_<id>`, assinaturas; criptografados),
  envios (arquivos a enviar). gravar(reg, anexos) grava registro + arquivos + filas numa só transação.
- sincronia.js: envia a fila (só tira da fila o que a nuvem confirmou), depois os arquivos (um por vez),
  depois recebe mudanças desde o cursor `desde`. baixarArquivo traz foto/PDF da nuvem sob demanda.
- app.js: telas (pacientes, fichas, fotos, termos com assinatura, modelos de termo). index.html (com CSP),
  estilos.css, manifest.webmanifest, ícones. Fotos reduzidas a 1600 px (JPEG) no aparelho; miniatura de 320 px.
- sw.js: guarda o app no aparelho. **Ao mudar qualquer arquivo de web/, aumente VERSAO em sw.js.**
  O app recarrega sozinho na versão nova quando está trancado.
src/ (Apps Script, enviado com `clasp push`; depois `clasp update-deployment <id>` mantém o mesmo link):
- Config.js: ENTIDADES (formulários) + EXTRAS (modelos, termos, fotos); tabela_(chave) descreve qualquer uma.
  Campos `servidor` (pasta_id, arquivo_id, link) só o servidor grava.
- Setup.js (planilha, pastas, backup semanal), Db.js (planilha; colunas_, abaGarantida_, garantirColunas_).
- Acesso.js: usuário + PIN da nuvem, bloqueio crescente (5 erros: 15 min, dobrando até 24 h) com e-mail de alerta,
  token por aparelho (90 dias), gerarCodigoAtivacao / redefinirAcesso (rodar no editor).
- Sync.js: doPost (entrar, enviar, receber, enviarArquivo, baixarArquivo). Conflito: vale o atualizado_em mais
  recente. Coluna sincronizado_em = cursor (na 1ª carga, desde=0, vêm também linhas sem ela).
  enviarArquivo: foto (só JPEG) vai para a pasta do paciente no Drive (criada na hora); assinatura (só PNG) vira
  PDF do termo, gerado na nuvem a partir do texto assinado, com código de verificação. Pedido repetido não duplica.
antigo/: telas antigas do Apps Script, fora de src/ para não ficarem públicas (só referência).
Antes de rodar função no editor do Apps Script depois de um `clasp push`, recarregue a página do editor
(uma aba antiga pode salvar o código velho por cima).
ferramentas/servidor-local.js: servidor de teste (`.claude/launch.json` da pasta acima, nome "app-local").
Para simular um 2º aparelho no teste, use http://127.0.0.1:8123 (outra origem = outro banco local).

## Regras (dados de saúde, LGPD)
- Não colocar dados reais de pacientes no código, em testes, no git ou na conversa. Testar só com pacientes fictícios.
- Nada de senhas, chaves ou tokens no código (o repositório é público). Conferir o que vai ao git antes de cada envio.
- Nas telas, não usar innerHTML com dados digitados (usar el()). Manter a Content-Security-Policy do index.html.
- Nada gravado em texto aberto no aparelho, exceto o nome de usuário. Nunca apagar da fila antes da nuvem confirmar.
- Gravar na planilha só por inserir_/atualizar_ (evita injeção de fórmula). Funções internas do Apps Script terminam em `_`.
- Apps Script com `access: ANYONE_ANONYMOUS` (decisão do dono, ciente do risco): toda função sem `_` pode ser
  chamada por qualquer um se houver página HTML servida. Não servir HTML (doGet responde só "ok");
  toda ação do doPost, exceto entrar, exige token válido. Erros inesperados não devolvem detalhes.
- Linhas editadas à mão na planilha não chegam aos aparelhos (falta sincronizado_em).
- PIN de 4 números protege pouco contra quem copiar o aparelho: a senha de tela do aparelho é obrigatória (orientar).

## Etapas
1. [feita] App instalável, usuário + PIN, cadastro e fichas funcionando sem internet.
2. [feita] Sincronização com a planilha (enviar fila, baixar em outro aparelho, recuperar após "Esqueci o PIN").
3. [feita] Fotos e termos sem internet (assinatura guardada no aparelho; PDF gerado na nuvem ao enviar).
4. [feita] Publicado: https://kauanybellucco-cmd.github.io/pacientes/ (repositório público kauanybellucco-cmd/pacientes).
   `.github/workflows/pages.yml` publica só web/ a cada push na main que mexa em web/.
   Commits com e-mail noreply do GitHub (não usar o e-mail pessoal). Push: `git push` (credencial já guardada).
   Dados de teste apagados da planilha e do Drive (pasta na lixeira) em 08/12/2026.
   Próximo: ativar com a profissional (gerarCodigoAtivacao).
   `clasp push` não apaga da nuvem um arquivo removido de src/: exclua também no editor do Apps Script.
Tabela de exames (09/12/2026): módulo "Tabela de exames" (entidade referencias, aba Referencias_Exames). web/faixas.js lê as
faixas por regras fixas, sem IA ("70 a 110", "<5", "2,5 ou +", "H: ...", "= rótulo", alternativas "ou" em outra unidade),
avalia um valor (referência + ideal) e faz as checagens (linha não entendida, unidade diferente, ideal fora da referência,
buraco entre faixas com nome, nome repetido). Decisão da dona (09/12/2026): a tabela está correta, todo marcador é
"Conferido" (sem Precisa de ajuste / A conferir); checagem com achado vira só um asterisco (lista, filtro "Com asterisco",
comparativo, fora da impressão). Divergências são explicadas nas considerações do exame. Ao entrar (e ao receber da
nuvem), marcarTabelaConferida grava conferido_em em todo marcador que não tiver, e isso vai para a planilha.
Enviar à paciente (09/12/2026): botão no comparativo → salva, sincroniza, app manda o relatório já montado (textos)
para a ação relatorioExame (src/Relatorio.js: escapa tudo, HTML → PDF, guarda na pasta da paciente; gerar de novo
substitui o anterior, que vai para a lixeira do Drive) e recebe o PDF. No celular abre o compartilhar (WhatsApp/e-mail
com o arquivo); sem compartilhar: Baixar o PDF + Abrir o WhatsApp/e-mail com a mensagem pronta. Precisa de internet.
PDF em A4 (pedido da dona): src/Relatorio.js monta num Google Docs A4 (margens 2 cm, colunas de largura fixa,
considerações e conclusão justificadas), exporta PDF e manda o Docs para a lixeira. Usa DocumentApp (permissão nova):
a dona autorizou rodando autorizarRelatorioA4 no editor (09/12/2026); publicado na implantação @18.
"Imprimir / salvar PDF" não imprime a tela: monta .rel-a4 (relatório A4 em tabela, considerações justificadas,
mesmo conteúdo do PDF da nuvem), põe no body com a classe rel-imprimindo e chama window.print (estilos no fim de estilos.css).
Colunas (pedido da dona): Exame, Referência, Ideal, Resultado (tela, impressão e PDF da nuvem). Campo anotacoes no
exame ("Anotações da profissional"): só sai no relatório e no PDF quando preenchido.
Exame fora da tabela (pedido da dona): na conferência, opção "+ Exame que não está na tabela (cadastrar)" abre nome,
grupo, referência, ideal e unidade (prévia ao vivo); ao gerar, vira marcador da tabela já conferido (nota "Cadastrado a
partir de um laudo", apelido = nome do laudo se diferente) e entra no comparativo.
Etiquetas do resumo do comparativo são filtros (pedido da dona): tocar mostra só aqueles exames (referência ou ideal),
tocar de novo ou "Ver todos" volta. Só na tela; impressão e PDF sempre têm tudo. Importa CSV (grupo;marcador;referencia;ideal;nota;conferido; várias faixas na célula com " | ");
marcador que já existe é atualizado (considerações e apelidos ficam); conferido=sim entra conferido. A tabela da dona
foi entregue pronta (09/12/2026): 4 ambíguos resolvidos (Albumina ≥4, Tiroglobulina <40, HOMA-beta e 1,25-D3 ideal
virou observação, 25-OH D3 em ng/mL), decisões registradas na nota de cada marcador.
A tabela da dona é material de curso com marca d'água de terceiros: NUNCA no repositório (fica em tabela-referencia-exames.csv,
ignorado pelo git, e nos dados dela).
Exames da paciente (09/12/2026): aba Exames na ficha → "Importar laudo (PDF)" (vários de uma vez). web/laudo.js lê o texto do
PDF com pdf.js (web/vendor/pdfjs, build legacy, Apache 2.0; .mjs precisa de MIME JavaScript) e acha "nome → valor → unidade"
por regras fixas (número decidido um a um: "5.20" decimal, "7.250" milhar). Reconhece pelo nome do marcador, APELIDOS
padrão (laudo.js) e apelidos ensinados (campo apelidos do marcador: ao escolher o marcador de um nome novo, "Lembrar").
Tela "Conferir leitura" (tudo editável) → registro exames (resultados em JSON com a faixa da tabela no dia) → comparativo
com selo, coluna Anterior, considerações (padrão = texto_abaixo/ideal/acima do marcador), conclusão e Imprimir/salvar PDF.
PDF em imagem (digitalizado) não é lido. Testado com laudos dos dois formatos da dona (sem expor dados) e laudos fictícios.
PDF original (09/12/2026): entidade laudos (exame_id, nome, data; um registro por PDF), arquivo criptografado no aparelho e
enviado à pasta da paciente no Drive (enviarArquivo aceita só %PDF; até 8 MB, maior fica só no aparelho). Comparativo
mostra "Laudo original (PDF)" para abrir (baixa da nuvem se veio de outro aparelho); não sai na impressão.
Comparativo considera as duas colunas (pedido da dona): selo próprio em "Sua referência" (Dentro/Abaixo/Acima) e em
"Seu ideal" (No ideal/Abaixo/Acima), resumo em duas linhas; o selo geral do item continua.
Separar por data (pedido da dona): laudo.js acha a data da coleta ("Coleta"/"Data Coleta" + data) e liga cada resultado a
ela (coleta no cabeçalho vale para o que vem depois; no rodapé de cada exame, para o que veio antes). A conferência
mostra uma leitura por data (data e laboratório editáveis) e gera um comparativo por data; o PDF fica ligado a todos
os comparativos que vieram dele (laudos.exame_id = ids separados por vírgula). PDF sem data de coleta: data digitada.
Falta: mostrar exames no painel da avaliação.
## Pendências definidas pela dona (09/12/2026), nesta ordem de lista
1. Modelo de avaliação: a dona vai enviar o roteiro (avaliação = caderno de anotações; tipo Consulta/Reavaliação/Outros).
   Na avaliação, mostrar material da paciente para conduzir o atendimento: questionários respondidos e imagens
   (fotos de avaliações anteriores). FEITO (09/12/2026): painel "Material da paciente" no formulário
   da avaliação (lado a lado em telas >= 1100px; recolhível em cima no celular): questionários respondidos com
   "Importar nesta avaliação" e a avaliação anterior.
2. Questionários (módulo próprio) — FEITO o teste (09/12/2026): modelo "Questionário de teste" em QUESTIONARIOS
   (web/config.js); página pública web/q.html + q.js (link q.html#c=código, 32 hex; sw.js não intercepta q.*).
   Nuvem: src/Questionarios.js (ações públicas questionario/responderQuestionario, só com código; planilha guarda
   sha256 do código; uso único; validade 7 dias; fotos JPEG viram linhas em Fotos com questionario_id).
   App: módulo Questionários, aba na ficha, envio por WhatsApp/e-mail/copiar, "Importar na avaliação"
   (campo avaliacao_id; respostas e fotos aparecem na avaliação). Código do link só no aparelho (campo local codigo).
   Falta: a dona enviar os Google Forms atuais para virarem modelos; editor de modelos; texto de consentimento revisado.
   Original: Proposta já apresentada: modelos de
   questionário; envio por WhatsApp/e-mail com link exclusivo de uso único e validade; página pública para a
   paciente responder (com consentimento LGPD); respostas na ficha; situação Enviado/Respondido/Vencido.
3. Lista de produtos com nomes genéricos, para montar o plano de tratamento mais rápido.
   Foco da dona: consulta + venda de homecare (procedimentos são exceção, ficam para depois).
   Produto: nome genérico, nome comercial/marca, custo, rendimento (para a formação de preço) e duração estimada
   de uso (para o lembrete de reposição).
   Vendas por paciente: registrar o que foi vendido (sem intuito financeiro) para gerar alerta perto do fim da
   duração do produto, com ação de lembrar a paciente (ex.: mensagem pronta no WhatsApp).
4. Formação de preço: custos dos produtos para consultar rápido e montar propostas.
5. Estoque.
6. Central de tutoriais para pacientes: vídeos e instruções de uso dos produtos; a dona envia link + senha.
   Monitorar só se a paciente acessa (quantidade e data dos acessos com a senha), NÃO o que ela assiste (decisão da
   dona). Mesma área da paciente dos questionários; mostrar os tutoriais dos produtos que ela comprou; avisar que os
   acessos são registrados (LGPD). Link do vídeo não deve ficar visível: proposta = vídeos privados no Drive da dona,
   entregues pelo Apps Script só depois da senha (a página recebe o arquivo, sem link compartilhável). Limites:
   vídeos curtos e comprimidos (até ~25 MB cada), carregamento mais lento que o YouTube. YouTube "não listado"
   seria mais leve, mas o link pode ser descoberto. Paciente não precisa de conta Google.
   Visual combinado: página com a identidade da clínica, boas-vindas com o nome, cartões por produto comprado,
   player próprio + passo a passo escrito + avisos, botão de WhatsApp; textos editáveis pela dona no sistema.
7. Agenda ligada ao Google Agenda (por último). Proposta já apresentada: agenda separada "Atendimentos KB" na conta
   dela, marcar a partir da paciente, situação do horário, botão de confirmação por WhatsApp. Faltam tipos/durações
   e horários de trabalho.

Pendências antigas: campos reais da ficha de avaliação; termos reais (revisados por quem responde por eles);
ligar a automação existente da ficha; PDF do plano e do relatório; histórico de alterações;
comparação antes/depois; trocar o PIN.
