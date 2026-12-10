/** Questionário respondido pela paciente, pela página pública web/q.html (sem login).
 *  A paciente só tem o código do link: a planilha guarda o hash dele (codigo_hash), nunca o código.
 *  Cada link vale até a data de validade e só pode ser respondido uma vez. */
var CODIGO_Q_ = /^[0-9a-f]{32}$/;
var MAX_FOTOS_Q_ = 8, MAX_FOTO_Q_B64_ = 4 * 1024 * 1024, MAX_RESPOSTA_Q_ = 5000;

function hojeSP_() { return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'); }

/** Acha o envio pelo código e confere se ainda pode ser respondido. */
function envioDoCodigo_(codigo) {
  if (!CODIGO_Q_.test(String(codigo || ''))) throw erro_('Link inválido. Confira se copiou o link inteiro.', 'link');
  abaGarantida_('questionarios');
  var hash = sha256_(codigo);
  var q = lerAba_(tabela_('questionarios').aba).filter(function (r) { return r.codigo_hash === hash && !r.excluido_em; })[0];
  if (!q) throw erro_('Link inválido ou cancelado. Peça um novo link à profissional.', 'link');
  if (q.respondido_em) throw erro_('Este questionário já foi respondido. Obrigada!', 'respondido');
  if (q.validade && hojeSP_() > q.validade) throw erro_('Este link venceu. Peça um novo link à profissional.', 'vencido');
  return q;
}

function abrirQuestionario_(p) {
  var q = envioDoCodigo_(p.codigo);
  var pac = lerAba_('Pacientes').filter(function (x) { return x.id === q.paciente_id; })[0];
  return {
    titulo: q.titulo,
    perguntas: JSON.parse(q.perguntas || '[]'),
    nome: pac ? String(pac.nome).split(' ')[0] : '',
    validade: q.validade
  };
}

function responderQuestionario_(p) {
  var fotos = Array.isArray(p.fotos) ? p.fotos : [];
  if (fotos.length > MAX_FOTOS_Q_) throw erro_('Envie no máximo ' + MAX_FOTOS_Q_ + ' fotos.', 'pedido');
  var blobs = fotos.map(function (f) {
    if (!f || typeof f.base64 !== 'string' || f.base64.length > MAX_FOTO_Q_B64_) throw erro_('Foto inválida ou grande demais.', 'pedido');
    var bytes = Utilities.base64Decode(f.base64);
    if ((bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8) throw erro_('Foto em formato inesperado.', 'pedido');
    return { pergunta: String(f.pergunta || ''), bytes: bytes };
  });

  return comTrava_(function () {
    var q = envioDoCodigo_(p.codigo);  // de novo dentro da trava: dois envios ao mesmo tempo não passam
    var perguntas = JSON.parse(q.perguntas || '[]');
    var entrada = p.respostas && typeof p.respostas === 'object' ? p.respostas : {};
    var respostas = {};
    perguntas.forEach(function (pg) {
      var v = entrada[pg.id];
      if (pg.tipo === 'fotos') return;
      if (pg.tipo === 'multipla') {
        respostas[pg.id] = (Array.isArray(v) ? v : []).map(String).filter(function (x) { return (pg.opcoes || []).indexOf(x) >= 0; });
      } else if (pg.tipo === 'escolha' || pg.tipo === 'simnao') {
        var ops = pg.tipo === 'simnao' ? ['Sim', 'Não'] : (pg.opcoes || []);
        respostas[pg.id] = ops.indexOf(String(v)) >= 0 ? String(v) : '';
      } else if (pg.tipo === 'escala') {
        var n = Number(v);
        respostas[pg.id] = v !== '' && v !== null && v !== undefined && n >= 0 && n <= 10 ? String(Math.round(n)) : '';
      } else {
        respostas[pg.id] = String(v === undefined || v === null ? '' : v).slice(0, MAX_RESPOSTA_Q_);
      }
    });

    var agora = new Date().toISOString(), ms = String(Date.now()), hoje = hojeSP_();
    if (blobs.length) {
      var pac = lerAba_('Pacientes').filter(function (x) { return x.id === q.paciente_id; })[0];
      if (!pac) throw erro_('Não foi possível guardar as fotos agora. Tente de novo mais tarde.', 'ordem');
      var pasta = pastaDoPaciente_(pac);
      abaGarantida_('fotos');
      blobs.forEach(function (b, i) {
        var id = Utilities.getUuid().toLowerCase();
        var arq = pasta.createFile(Utilities.newBlob(b.bytes, 'image/jpeg', hoje + '_questionario_' + (i + 1) + '_' + id.slice(0, 8) + '.jpg'));
        inserir_(tabela_('fotos').aba, {
          id: id, paciente_id: q.paciente_id, avaliacao_id: '', questionario_id: q.id, momento: 'questionario', data: hoje,
          arquivo_id: arq.getId(), link: arq.getUrl(), criado_em: agora, atualizado_em: agora, sincronizado_em: ms
        });
      });
    }
    atualizar_(tabela_('questionarios').aba, q.id, {
      respostas: JSON.stringify(respostas), respondido_em: agora, atualizado_em: agora, sincronizado_em: ms
    });
    return { ok: true };
  });
}
