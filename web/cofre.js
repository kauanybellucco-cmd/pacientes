/* Banco de dados no aparelho (IndexedDB), criptografado (AES-GCM) com chave derivada do PIN.
   Só o nome de usuário fica sem criptografia. A chave existe apenas na memória enquanto o app está destravado.
   Cada gravação também entra na "fila", que a sincronização com a nuvem vai enviar. */
var Cofre = (function () {
  'use strict';
  var NOME_DB = 'gestao-pacientes';
  var ITERACOES = 150000;          // custo para testar cada PIN (maior = mais lento para adivinhar e para entrar)
  var LIMITE_ERROS = 5;
  var ESPERA_MS = 5 * 60 * 1000;   // bloqueio após LIMITE_ERROS PINs errados
  var db = null, chave = null;
  var cod = new TextEncoder(), dec = new TextDecoder();

  function pedido(req) {
    return new Promise(function (ok, erro) {
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { erro(req.error); };
    });
  }
  function abrir() {
    if (db) return Promise.resolve(db);
    var req = indexedDB.open(NOME_DB, 2);
    req.onupgradeneeded = function () {
      var d = req.result;
      var lojas = { meta: 'k', registros: 'id', fila: 'op', arquivos: 'id', envios: 'id' };
      Object.keys(lojas).forEach(function (n) { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: lojas[n] }); });
    };
    return pedido(req).then(function (d) {
      db = d;
      d.onversionchange = function () { d.close(); location.reload(); };  // outra aba atualizou o banco
      return d;
    });
  }
  function loja(nome, modo) { return db.transaction(nome, modo || 'readonly').objectStore(nome); }
  function lerMeta(k) { return pedido(loja('meta').get(k)); }
  function gravarMeta(obj) { return pedido(loja('meta', 'readwrite').put(obj)); }
  function aleatorio(n) { return crypto.getRandomValues(new Uint8Array(n)); }

  async function derivar(pin, sal, iteracoes) {
    var base = await crypto.subtle.importKey('raw', cod.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iteracoes, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function cifrar(k, obj) {
    var iv = aleatorio(12);
    var dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, cod.encode(JSON.stringify(obj)));
    return { iv: iv, dados: dados };
  }
  async function decifrar(k, c) {
    var claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: c.iv }, k, c.dados);
    return JSON.parse(dec.decode(claro));
  }

  async function usuario() {
    await abrir();
    var u = await lerMeta('usuario');
    return u ? u.nome : null;
  }

  async function criarUsuario(nome, pin) {
    await abrir();
    if (await lerMeta('usuario')) throw new Error('Já existe um usuário neste aparelho.');
    var sal = aleatorio(16);
    var k = await derivar(pin, sal, ITERACOES);
    var verificador = await cifrar(k, { ok: true });
    await gravarMeta({ k: 'usuario', nome: nome, sal: sal, iteracoes: ITERACOES, verificador: verificador });
    chave = k;
  }

  async function entrar(pin) {
    await abrir();
    var t = (await lerMeta('tentativas')) || { k: 'tentativas', erros: 0, ate: 0 };
    if (t.ate > Date.now()) {
      throw new Error('Muitas tentativas erradas. Tente de novo em ' + Math.ceil((t.ate - Date.now()) / 60000) + ' min.');
    }
    var u = await lerMeta('usuario');
    var k = await derivar(pin, u.sal, u.iteracoes);
    try {
      await decifrar(k, u.verificador);
    } catch (e) {
      t.erros++;
      if (t.erros >= LIMITE_ERROS) { t.erros = 0; t.ate = Date.now() + ESPERA_MS; }
      await gravarMeta(t);
      throw new Error(t.ate > Date.now() ? 'PIN errado. Acesso bloqueado por 5 minutos.'
        : 'PIN errado. Restam ' + (LIMITE_ERROS - t.erros) + ' tentativa(s).');
    }
    await gravarMeta({ k: 'tentativas', erros: 0, ate: 0 });
    chave = k;
  }

  function bloquear() { chave = null; }
  function aberto() { return chave !== null; }

  async function carregarTudo() {
    if (!chave) throw new Error('App bloqueado.');
    var linhas = await pedido(loja('registros').getAll());
    var k = chave;
    return Promise.all(linhas.map(function (l) { return decifrar(k, l); }));
  }

  function concluir(tx) {
    return new Promise(function (ok, erro) {
      tx.oncomplete = function () { ok(); };
      tx.onerror = tx.onabort = function () { erro(tx.error || new Error('Falha ao gravar.')); };
    });
  }

  // As gravações acontecem uma de cada vez, na ordem pedida (evita uma versão antiga sobrescrever uma nova).
  var ultimaEscrita = Promise.resolve();
  function emOrdem(fn) {
    var p = ultimaEscrita.then(fn);
    ultimaEscrita = p.catch(function () {});
    return p;
  }

  async function cifrarBytes(k, blob) {
    var iv = aleatorio(12);
    var dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, await blob.arrayBuffer());
    return { iv: iv, dados: dados };
  }

  // Grava o registro (e arquivos anexos, como foto ou assinatura) e as entradas nas filas de envio,
  // tudo junto: ou fica tudo salvo, ou nada.
  // anexos: [{ id, blob, enviar: 'fotos' | 'termos' | null }]
  function gravar(reg, anexos) {
    anexos = anexos || [];
    return emOrdem(async function () {
      if (!chave) throw new Error('App bloqueado.');
      var k = chave;
      var c = await cifrar(k, reg);
      var arqs = await Promise.all(anexos.map(function (a) {
        return cifrarBytes(k, a.blob).then(function (x) { return { id: a.id, iv: x.iv, dados: x.dados, mime: a.blob.type }; });
      }));
      var tx = db.transaction(['registros', 'fila', 'arquivos', 'envios'], 'readwrite');
      tx.objectStore('registros').put({ id: reg.id, iv: c.iv, dados: c.dados });
      var fila = tx.objectStore('fila');
      fila.getAll().onsuccess = function (ev) {
        ev.target.result.forEach(function (x) { if (x.id === reg.id) fila.delete(x.op); });
        fila.put({ op: crypto.randomUUID(), id: reg.id, quando: Date.now() });
      };
      arqs.forEach(function (a) { tx.objectStore('arquivos').put(a); });
      anexos.forEach(function (a) { if (a.enviar) tx.objectStore('envios').put({ id: a.id, entidade: a.enviar }); });
      await concluir(tx);
    });
  }

  // Arquivo baixado da nuvem (ou miniatura): guardado só no aparelho, sem entrar na fila.
  function guardarArquivo(id, blob) {
    return emOrdem(async function () {
      if (!chave) throw new Error('App bloqueado.');
      var x = await cifrarBytes(chave, blob);
      var tx = db.transaction('arquivos', 'readwrite');
      tx.objectStore('arquivos').put({ id: id, iv: x.iv, dados: x.dados, mime: blob.type });
      await concluir(tx);
    });
  }

  async function lerArquivo(id) {
    if (!chave) throw new Error('App bloqueado.');
    var a = await pedido(loja('arquivos').get(id));
    if (!a) return null;
    var claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.iv }, chave, a.dados);
    return new Blob([claro], { type: a.mime });
  }

  async function lerEnvios() { await abrir(); return pedido(loja('envios').getAll()); }
  async function contarEnvios() { await abrir(); return pedido(loja('envios').count()); }
  function confirmarArquivo(id) {
    return emOrdem(async function () {
      var tx = db.transaction('envios', 'readwrite');
      tx.objectStore('envios').delete(id);
      await concluir(tx);
    });
  }

  // Registros vindos da nuvem: gravados sem entrar na fila de envio.
  function gravarDaNuvem(regs) {
    return emOrdem(async function () {
      if (!chave) throw new Error('App bloqueado.');
      var k = chave;
      var cifrados = await Promise.all(regs.map(function (r) {
        return cifrar(k, r).then(function (c) { return { id: r.id, iv: c.iv, dados: c.dados }; });
      }));
      var tx = db.transaction('registros', 'readwrite');
      cifrados.forEach(function (c) { tx.objectStore('registros').put(c); });
      await concluir(tx);
    });
  }

  async function contarFila() { await abrir(); return pedido(loja('fila').count()); }
  async function lerFila() { await abrir(); return pedido(loja('fila').getAll()); }

  // Só depois que a nuvem confirmou o recebimento.
  function confirmarEnvio(ops) {
    return emOrdem(async function () {
      var tx = db.transaction('fila', 'readwrite');
      ops.forEach(function (op) { tx.objectStore('fila').delete(op); });
      await concluir(tx);
    });
  }

  // Segredos (ex.: a sessão da nuvem) ficam criptografados como os registros.
  async function gravarSegredo(k, valor) {
    if (!chave) throw new Error('App bloqueado.');
    var c = await cifrar(chave, valor);
    await gravarMeta({ k: 'seg_' + k, iv: c.iv, dados: c.dados });
  }
  async function lerSegredo(k) {
    if (!chave) throw new Error('App bloqueado.');
    var c = await lerMeta('seg_' + k);
    return c ? decifrar(chave, c) : null;
  }
  async function apagarSegredo(k) { await pedido(loja('meta', 'readwrite').delete('seg_' + k)); }

  // Valores sem sigilo (ex.: até onde já recebeu da nuvem).
  async function lerValor(k) { await abrir(); var o = await lerMeta('val_' + k); return o ? o.v : null; }
  function gravarValor(k, v) { return gravarMeta({ k: 'val_' + k, v: v }); }

  async function apagarTudo() {
    if (db) db.close();
    db = null; chave = null;
    await pedido(indexedDB.deleteDatabase(NOME_DB));
  }

  return {
    usuario: usuario, criarUsuario: criarUsuario, entrar: entrar, bloquear: bloquear, aberto: aberto,
    carregarTudo: carregarTudo, gravar: gravar, gravarDaNuvem: gravarDaNuvem,
    contarFila: contarFila, lerFila: lerFila, confirmarEnvio: confirmarEnvio,
    guardarArquivo: guardarArquivo, lerArquivo: lerArquivo, lerEnvios: lerEnvios, contarEnvios: contarEnvios,
    confirmarArquivo: confirmarArquivo,
    gravarSegredo: gravarSegredo, lerSegredo: lerSegredo, apagarSegredo: apagarSegredo,
    lerValor: lerValor, gravarValor: gravarValor, apagarTudo: apagarTudo
  };
})();
