/** Funções chamadas pelas telas. Funções terminadas em _ não ficam expostas. */
function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(APP.nome)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function incluir_(arquivo) {
  return HtmlService.createHtmlOutputFromFile(arquivo).getContent();
}

function iniciar() {
  return { nome: APP.nome, entidades: ENTIDADES, pacientes: listarPacientes(), modelos: lerAba_('Termos_Modelos') };
}

function listarPacientes() {
  return lerAba_('Pacientes').sort(function (a, b) { return a.nome.localeCompare(b.nome); });
}

function buscarPaciente_(id) {
  var p = lerAba_('Pacientes').filter(function (x) { return x.id === id; })[0];
  if (!p) throw new Error('Paciente não encontrado.');
  return p;
}

function abrirPaciente(id) {
  var doPaciente = function (aba) {
    return lerAba_(aba).filter(function (r) { return r.paciente_id === id; })
      .sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); });
  };
  var paciente = buscarPaciente_(id);
  var fotos = [];
  var it = DriveApp.getFolderById(paciente.pasta_id).getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (String(f.getMimeType()).indexOf('image/') === 0) fotos.push({ nome: f.getName(), link: f.getUrl() });
  }
  fotos.sort(function (a, b) { return b.nome.localeCompare(a.nome); });
  return {
    paciente: paciente,
    avaliacoes: doPaciente('Avaliacoes'),
    consultas: doPaciente('Consultas'),
    planos: doPaciente('Planos'),
    termos: doPaciente('Termos_Assinados'),
    fotos: fotos
  };
}

/** Cria (sem id) ou atualiza (com id) um registro de qualquer entidade. */
function salvar(chave, dados) {
  var e = ENTIDADES[chave];
  if (!e) throw new Error('Tipo de registro inválido.');
  var obj = {};
  e.campos.forEach(function (c) {
    obj[c.id] = String(dados[c.id] || '').trim();
    if (c.obrigatorio && !obj[c.id]) throw new Error('Preencha: ' + c.rotulo);
  });
  var agora = new Date().toISOString();
  obj.atualizado_em = agora;

  return comTrava_(function () {
    if (dados.id) {
      atualizar_(e.aba, dados.id, obj);
      return dados.id;
    }
    obj.id = Utilities.getUuid();
    obj.criado_em = agora;
    if (chave === 'pacientes') {
      var raiz = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('PASTA_ID'));
      obj.pasta_id = raiz.createFolder(obj.nome + ' - ' + obj.id.slice(0, 8)).getId();
    } else {
      obj.paciente_id = buscarPaciente_(dados.paciente_id).id;
    }
    inserir_(e.aba, obj);
    return obj.id;
  });
}

function enviarFoto(pacienteId, momento, base64) {
  var p = buscarPaciente_(pacienteId);
  var nome = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd_HHmmss') +
    '_' + (momento === 'depois' ? 'depois' : 'antes') + '.jpg';
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', nome);
  DriveApp.getFolderById(p.pasta_id).createFile(blob);
}

function textoTermo_(texto, p) {
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy');
  var troca = { nome: p.nome, cpf: p.cpf || '(não informado)', data: hoje };
  return texto.replace(/\{\{(\w+)\}\}/g, function (tudo, k) { return k in troca ? troca[k] : tudo; });
}

function prepararTermo(pacienteId, modeloId) {
  var modelo = lerAba_('Termos_Modelos').filter(function (m) { return m.id === modeloId; })[0];
  if (!modelo) throw new Error('Modelo de termo não encontrado.');
  return { titulo: modelo.titulo, texto: textoTermo_(modelo.texto, buscarPaciente_(pacienteId)) };
}

function salvarModelo(dados) {
  if (!String(dados.titulo || '').trim() || !String(dados.texto || '').trim()) {
    throw new Error('Preencha o título e o texto do termo.');
  }
  comTrava_(function () {
    if (dados.id) atualizar_('Termos_Modelos', dados.id, { titulo: dados.titulo, texto: dados.texto });
    else inserir_('Termos_Modelos', { id: Utilities.getUuid(), titulo: dados.titulo, texto: dados.texto });
  });
  return lerAba_('Termos_Modelos');
}

function escapar_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function assinarTermo(pacienteId, modeloId, assinaturaDataUrl) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(assinaturaDataUrl)) throw new Error('Assinatura inválida.');
  var p = buscarPaciente_(pacienteId);
  var termo = prepararTermo(pacienteId, modeloId);
  var quando = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
  var html = '<html><head><meta charset="utf-8"></head><body style="font-family:Arial;font-size:12pt">' +
    '<h2>' + escapar_(termo.titulo) + '</h2>' +
    '<p>' + escapar_(termo.texto).replace(/\n/g, '<br>') + '</p>' +
    '<p><img src="' + assinaturaDataUrl + '" width="320"><br>______________________________<br>' +
    escapar_(p.nome) + '<br>Assinado na tela em ' + quando + ' (horário de Brasília)</p></body></html>';
  var nomeArquivo = 'Termo_' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd_HHmm') + '.pdf';
  var pdf = Utilities.newBlob(html, 'text/html', 'termo.html').getAs('application/pdf').setName(nomeArquivo);
  var arquivo = DriveApp.getFolderById(p.pasta_id).createFile(pdf);
  comTrava_(function () {
    inserir_('Termos_Assinados', {
      id: Utilities.getUuid(), paciente_id: p.id, titulo: termo.titulo,
      data: Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'),
      arquivo_id: arquivo.getId(), link: arquivo.getUrl(), criado_em: new Date().toISOString()
    });
  });
}
