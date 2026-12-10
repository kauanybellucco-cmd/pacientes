/** Sincronização com o app (web/). O app envia pedidos POST com JSON; a resposta também é JSON.
 *  Regra de conflito: vale a versão com atualizado_em mais recente. */
var UUID_ = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var MAX_LOTE_ = 200, MAX_TEXTO_ = 20000, MAX_ARQUIVO_B64_ = 12 * 1024 * 1024;

function doGet() {
  return ContentService.createTextOutput('ok');
}

function doPost(e) {
  var r;
  try {
    r = atender_(JSON.parse(e.postData.contents));
  } catch (err) {
    r = { erro: err.codigo ? err.message : 'Erro no servidor. Tente de novo.', codigo: err.codigo || 'servidor' };
    if (!err.codigo) console.error(err);
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function atender_(p) {
  if (!p || typeof p !== 'object') throw erro_('Pedido inválido.', 'pedido');
  if (p.acao === 'entrar') return entrar_(p);
  // Página da paciente (sem login): só com o código do link de um questionário.
  if (p.acao === 'questionario') return abrirQuestionario_(p);
  if (p.acao === 'responderQuestionario') return responderQuestionario_(p);
  validarToken_(p.token);
  if (p.acao === 'enviar') return enviar_(p.registros);
  if (p.acao === 'receber') return receber_(Number(p.desde) || 0);
  if (p.acao === 'enviarArquivo') return enviarArquivo_(p);
  if (p.acao === 'baixarArquivo') return baixarArquivo_(p);
  if (p.acao === 'relatorioExame') return relatorioExame_(p);
  throw erro_('Ação inválida.', 'pedido');
}

function enviar_(registros) {
  if (!Array.isArray(registros) || registros.length > MAX_LOTE_) throw erro_('Lote inválido.', 'pedido');
  var porTabela = {};
  registros.forEach(function (r) {
    var t = r && tabela_(r.entidade);
    if (!t || !UUID_.test(String(r.id))) throw erro_('Registro inválido.', 'pedido');
    if (t.comPaciente && !UUID_.test(String(r.paciente_id))) throw erro_('Registro sem paciente.', 'pedido');
    (porTabela[r.entidade] = porTabela[r.entidade] || []).push(r);
  });

  return comTrava_(function () {
    var agora = String(Date.now()), aplicados = 0;
    Object.keys(porTabela).forEach(function (chave) {
      var t = tabela_(chave);
      var aba = abaGarantida_(chave);
      var valores = aba.getDataRange().getDisplayValues();
      var cab = valores[0];
      var col = {}; cab.forEach(function (c, i) { col[c] = i; });
      var linhaDoId = {};
      for (var i = 1; i < valores.length; i++) if (valores[i][col.id]) linhaDoId[valores[i][col.id]] = i;
      var gravaveis = ['id'].concat(t.comPaciente ? ['paciente_id'] : []).concat(t.campos).concat(['criado_em', 'atualizado_em', 'excluido_em']);

      porTabela[chave].forEach(function (r) {
        var idx = linhaDoId[r.id], linha;
        if (idx !== undefined) {
          linha = valores[idx];
          if (String(r.atualizado_em || '') < linha[col.atualizado_em]) return;  // a planilha tem versão mais nova
        } else {
          linha = cab.map(function () { return ''; });
          valores.push(linha);
          linhaDoId[r.id] = valores.length - 1;
        }
        gravaveis.forEach(function (c) {
          if (Object.prototype.hasOwnProperty.call(r, c)) linha[col[c]] = String(r[c] === null || r[c] === undefined ? '' : r[c]).slice(0, MAX_TEXTO_);
        });
        linha[col.sincronizado_em] = agora;
        aplicados++;
      });

      var corpo = valores.slice(1).map(function (l) { return l.map(celula_); });
      if (corpo.length) aba.getRange(2, 1, corpo.length, cab.length).setValues(corpo);
    });
    return { ok: true, aplicados: aplicados };
  });
}

function receber_(desde) {
  return comTrava_(function () {
    var saida = [], maior = desde;
    tabelas_().forEach(function (chave) {
      abaGarantida_(chave);
      var cols = colunas_(chave).filter(function (c) { return c !== 'pasta_id' && c !== 'sincronizado_em'; });
      lerAba_(tabela_(chave).aba).forEach(function (o) {
        var s = Number(o.sincronizado_em) || 0;
        if (s <= desde && !(desde === 0 && s === 0)) return;  // na primeira carga vem tudo, até linhas antigas
        var r = { entidade: chave };
        cols.forEach(function (c) { if (o[c] !== undefined) r[c] = o[c]; });
        saida.push(r);
        if (s > maior) maior = s;
      });
    });
    return { registros: saida, desde: maior };
  });
}

/** Foto (JPEG) ou assinatura de termo (PNG, vira PDF). O registro precisa ter chegado antes pelo enviar. */
function enviarArquivo_(p) {
  if (['fotos', 'termos', 'laudos'].indexOf(p.entidade) < 0 || !UUID_.test(String(p.id)) ||
      typeof p.base64 !== 'string' || p.base64.length > MAX_ARQUIVO_B64_) throw erro_('Arquivo inválido.', 'pedido');
  var bytes = Utilities.base64Decode(p.base64);
  var jpeg = (bytes[0] & 255) === 0xFF && (bytes[1] & 255) === 0xD8;
  var png = (bytes[0] & 255) === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
  var pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;  // %PDF
  if (p.entidade === 'fotos' ? !jpeg : p.entidade === 'termos' ? !png : !pdf) throw erro_('Tipo de arquivo inesperado.', 'pedido');

  return comTrava_(function () {
    var t = tabela_(p.entidade);
    abaGarantida_(p.entidade);
    var reg = lerAba_(t.aba).filter(function (r) { return r.id === p.id; })[0];
    if (!reg) throw erro_('O registro ainda não chegou à nuvem; o arquivo será enviado na próxima vez.', 'ordem');
    if (reg.arquivo_id) return { arquivo_id: reg.arquivo_id };  // já enviado antes (pedido repetido)
    var pac = lerAba_('Pacientes').filter(function (x) { return x.id === reg.paciente_id; })[0];
    if (!pac) throw erro_('Paciente ainda não chegou à nuvem.', 'ordem');

    var pasta = pastaDoPaciente_(pac);
    var arquivo;
    if (p.entidade === 'fotos') {
      arquivo = pasta.createFile(Utilities.newBlob(bytes, 'image/jpeg',
        reg.data + '_' + (reg.momento === 'depois' ? 'depois' : 'antes') + '_' + reg.id.slice(0, 8) + '.jpg'));
    } else if (p.entidade === 'laudos') {
      var nome = String(reg.nome || 'laudo').replace(/\.pdf$/i, '').replace(/[^\wÀ-ú .-]/g, '_').slice(0, 60);
      arquivo = pasta.createFile(Utilities.newBlob(bytes, 'application/pdf', 'Laudo_' + reg.data + '_' + nome + '_' + reg.id.slice(0, 8) + '.pdf'));
    } else {
      arquivo = pasta.createFile(pdfDoTermo_(reg, pac, p.base64));
    }
    atualizar_(t.aba, reg.id, { arquivo_id: arquivo.getId(), link: arquivo.getUrl(), sincronizado_em: String(Date.now()) });
    return { arquivo_id: arquivo.getId() };
  });
}

function baixarArquivo_(p) {
  var t = ['fotos', 'termos', 'laudos'].indexOf(p.entidade) >= 0 ? tabela_(p.entidade) : null;
  if (!t || !UUID_.test(String(p.id))) throw erro_('Pedido inválido.', 'pedido');
  var reg = lerAba_(t.aba).filter(function (r) { return r.id === p.id; })[0];
  if (!reg || !reg.arquivo_id) throw erro_('Arquivo ainda não está na nuvem.', 'ordem');
  var blob = DriveApp.getFileById(reg.arquivo_id).getBlob();
  return { mime: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

function pastaDoPaciente_(pac) {
  if (pac.pasta_id) return DriveApp.getFolderById(pac.pasta_id);
  var raiz = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('PASTA_ID'));
  var pasta = raiz.createFolder(pac.nome + ' - ' + pac.id.slice(0, 8));
  atualizar_('Pacientes', pac.id, { pasta_id: pasta.getId() });
  return pasta;
}

function pdfDoTermo_(reg, pac, assinaturaB64) {
  var verificacao = sha256_(reg.texto + '|' + reg.assinado_em + '|' + assinaturaB64).slice(0, 16).toUpperCase();
  var html = '<html><head><meta charset="utf-8"></head><body style="font-family:Arial;font-size:12pt">' +
    '<h2>' + escapar_(reg.titulo) + '</h2>' +
    '<p>' + escapar_(reg.texto).replace(/\n/g, '<br>') + '</p>' +
    '<p><img src="data:image/png;base64,' + assinaturaB64 + '" width="320"><br>______________________________<br>' +
    escapar_(pac.nome) + '<br>Assinado na tela em ' + escapar_(reg.assinado_em) + ' (horário do aparelho)</p>' +
    '<p style="font-size:9pt;color:#666">Código de verificação: ' + verificacao + ' · Registro ' + escapar_(reg.id) + '</p>' +
    '</body></html>';
  return Utilities.newBlob(html, 'text/html', 'termo.html').getAs('application/pdf')
    .setName('Termo_' + reg.data + '_' + reg.id.slice(0, 8) + '.pdf');
}

function escapar_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
