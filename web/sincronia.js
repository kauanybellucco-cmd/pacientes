/* Troca de dados com a nuvem (Apps Script -> planilha).
   1) envia o que está na fila; só tira da fila o que a nuvem confirmou;
   2) recebe o que mudou na nuvem desde a última vez (ex.: feito em outro aparelho). */
var Sincronia = (function () {
  'use strict';
  var LOTE = 100;
  var rodando = null, deNovo = false;

  function erro(msg, codigo) { var e = new Error(msg); e.codigo = codigo; return e; }

  async function chamar(corpo) {
    var r;
    try {
      r = await fetch(NUVEM.url, {
        method: 'POST', body: JSON.stringify(corpo),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },  // evita a checagem prévia (CORS) que o Apps Script não atende
        credentials: 'omit', cache: 'no-store', redirect: 'follow'
      });
    } catch (e) { throw erro('Sem conexão com a nuvem.', 'rede'); }
    if (!r.ok) throw erro('A nuvem respondeu com erro ' + r.status + '.', 'rede');
    var d;
    try { d = await r.json(); } catch (e) { throw erro('Resposta inesperada da nuvem.', 'rede'); }
    if (d.erro) throw erro(d.erro, d.codigo);
    return d;
  }

  function nomeAparelho() {
    var ua = navigator.userAgent;
    var so = /Android/.test(ua) ? 'Android' : /iPhone/.test(ua) ? 'iPhone' : /iPad|Macintosh/.test(ua) ? 'iPad/Mac' : /Windows/.test(ua) ? 'Windows' : 'Outro';
    return so + ' ' + new Date().toLocaleDateString('pt-BR');
  }

  function entrar(usuario, pin, codigo) {
    return chamar({ acao: 'entrar', usuario: usuario, pin: pin, codigo: codigo || '', aparelho: nomeAparelho() });
  }

  // o.obter(id): registro atual na memória do app; o.aplicar(regs): guarda o que veio da nuvem.
  function sincronizar(o) {
    if (rodando) { deNovo = true; return rodando; }
    rodando = (async function () {
      try {
        do { deNovo = false; await ciclo(o); } while (deNovo && Cofre.aberto());
      } finally { rodando = null; }
    })();
    return rodando;
  }

  async function ciclo(o) {
    if (!Cofre.aberto()) return;
    var token = await Cofre.lerSegredo('token');
    if (!token) throw erro('Este aparelho não está conectado à nuvem.', 'token');

    var ops = await Cofre.lerFila();
    var ids = Array.from(new Set(ops.map(function (x) { return x.id; })));
    for (var i = 0; i < ids.length; i += LOTE) {
      var regs = ids.slice(i, i + LOTE).map(o.obter).filter(Boolean);
      if (!regs.length) continue;
      await chamar({ acao: 'enviar', token: token, registros: regs });
      var enviados = new Set(regs.map(function (r) { return r.id; }));
      await Cofre.confirmarEnvio(ops.filter(function (x) { return enviados.has(x.id); }).map(function (x) { return x.op; }));
    }

    // Arquivos (fotos, assinaturas): um por vez, depois dos registros, que precisam chegar antes.
    var falha = null;
    var envios = await Cofre.lerEnvios();
    for (var j = 0; j < envios.length; j++) {
      if (!Cofre.aberto()) return;
      var e = envios[j];
      var blob = await Cofre.lerArquivo(e.id);
      if (!blob) { await Cofre.confirmarArquivo(e.id); continue; }
      try {
        await chamar({ acao: 'enviarArquivo', token: token, id: e.id, entidade: e.entidade, base64: await paraBase64(blob) });
        await Cofre.confirmarArquivo(e.id);
      } catch (err) {
        if (err.codigo === 'token' || err.codigo === 'rede') throw err;
        falha = falha || err;  // continua com os outros; este fica na fila para a próxima vez
      }
    }

    var desde = (await Cofre.lerValor('desde')) || 0;
    var d = await chamar({ acao: 'receber', token: token, desde: desde });
    if (d.registros.length) await o.aplicar(d.registros);
    await Cofre.gravarValor('desde', d.desde);
    if (falha) throw falha;
  }

  function paraBase64(blob) {
    return new Promise(function (ok, erro) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1]); };
      r.onerror = function () { erro(r.error); };
      r.readAsDataURL(blob);
    });
  }

  // Baixa uma foto ou o PDF de um termo que está na nuvem.
  async function baixarArquivo(id, entidade) {
    var token = await Cofre.lerSegredo('token');
    if (!token) throw erro('Este aparelho não está conectado à nuvem.', 'token');
    var d = await chamar({ acao: 'baixarArquivo', token: token, id: id, entidade: entidade });
    var bin = atob(d.base64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: d.mime });
  }

  // PDF do comparativo de exames, gerado na nuvem e guardado na pasta da paciente no Drive.
  async function relatorioExame(exameId, pacienteId, dados) {
    var token = await Cofre.lerSegredo('token');
    if (!token) throw erro('Este aparelho não está conectado à nuvem.', 'token');
    var d = await chamar({ acao: 'relatorioExame', token: token, exame_id: exameId, paciente_id: pacienteId, dados: dados });
    var bin = atob(d.base64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { arquivo: new File([bytes], d.nome, { type: 'application/pdf' }), link: d.link };
  }

  return { entrar: entrar, sincronizar: sincronizar, baixarArquivo: baixarArquivo, relatorioExame: relatorioExame };
})();
