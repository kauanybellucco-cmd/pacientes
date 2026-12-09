/* Telas do app. Tudo é lido e gravado no aparelho (Cofre), por isso a resposta é imediata;
   a Sincronia envia e recebe da nuvem por trás, sem travar a tela.
   Regra: nunca usar innerHTML com dados digitados; os elementos são criados com el(). */
(function () {
  'use strict';
  var BLOQUEIO_PARADO_MS = 5 * 60 * 1000;  // tranca após 5 min sem toque
  var BLOQUEIO_FUNDO_MS = 60 * 1000;       // tranca se ficou mais de 1 min em segundo plano
  var SINCRONIA_PERIODO_MS = 3 * 60 * 1000;
  var MAX_LISTA = 100;

  var estado = novoEstado();
  function novoEstado() { return { registros: new Map(), ficha: null, aba: 'dados', avaliacao: null, tela: null, busca: '', sinc: 'ok', sincErro: '' }; }
  var tela = document.getElementById('tela');
  var voltar = document.getElementById('voltar');
  var bloquearBtn = document.getElementById('bloquear');
  var status = document.getElementById('status');

  // ---------- utilidades ----------
  function el(tag, props, filhos) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (filhos || []).forEach(function (f) { if (f) n.append(f); });
    return n;
  }
  function botao(texto, acao, classe) { return el('button', { type: 'button', textContent: texto, onclick: acao, className: classe || '' }); }

  var timer;
  function avisar(msg) {
    var a = document.getElementById('aviso');
    a.textContent = msg; a.hidden = false;
    clearTimeout(timer); timer = setTimeout(function () { a.hidden = true; }, 4500);
  }
  // Imagens decifradas viram endereços temporários (blob:), liberados ao trocar de tela.
  var urls = [];
  function urlDe(blob) { var u = URL.createObjectURL(blob); urls.push(u); return u; }
  function mostrar(titulo, nos, aoVoltar, qualTela) {
    urls.splice(0).forEach(function (u) { URL.revokeObjectURL(u); });
    estado.tela = qualTela || null;
    document.getElementById('titulo').textContent = titulo;
    voltar.hidden = !aoVoltar; voltar.onclick = aoVoltar || null;
    tela.replaceChildren.apply(tela, nos);
    window.scrollTo(0, 0);
  }
  function dataBR(d) { var p = String(d || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : d; }
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function hoje() { return new Date().toLocaleDateString('en-CA'); }  // AAAA-MM-DD no fuso do aparelho
  function lista(entidade, filtro) {
    var r = [];
    estado.registros.forEach(function (x) { if (x.entidade === entidade && (!filtro || filtro(x))) r.push(x); });
    return r;
  }
  window.addEventListener('unhandledrejection', function (ev) { avisar('Erro: ' + (ev.reason && ev.reason.message || ev.reason)); });

  // ---------- identidade visual ----------
  function marca() {
    return el('div', { className: 'marca' }, [
      el('div', { className: 'marca-kb', textContent: 'KB' }),
      el('div', { className: 'marca-nome', textContent: 'KAUANY BELLUCCO' })
    ]);
  }
  function rodape() {
    return el('div', { className: 'rodape' }, [
      el('div', { textContent: 'KAUANY BELLUCCO' }),
      el('div', { textContent: 'ESTÉTICA E COSMETOLOGIA INTEGRATIVA' })
    ]);
  }

  // ---------- acesso (usuário e PIN) ----------
  function campoPin(id) {
    return el('input', { type: 'password', inputMode: 'numeric', pattern: '[0-9]{4}', maxLength: 4, autocomplete: 'off', id: id, className: 'pin', required: true });
  }

  // Primeiro uso neste aparelho: cria o acesso na nuvem (com código) ou entra no acesso que já existe.
  function telaPrimeiroAcesso() {
    var nome = el('input', { type: 'text', id: 'u_nome', autocomplete: 'off', required: true });
    var pin1 = campoPin('u_pin1'), pin2 = campoPin('u_pin2');
    var codigo = el('input', { type: 'text', id: 'u_cod', autocomplete: 'off', maxLength: 8 });
    var btn = el('button', { type: 'submit', className: 'principal', textContent: 'Entrar' });
    var form = el('form', {}, [
      el('p', { className: 'ajuda', textContent: 'Primeiro acesso neste aparelho. É preciso internet só agora; depois o app funciona sem ela.' }),
      el('label', { textContent: 'Nome de usuário', htmlFor: 'u_nome' }), nome,
      el('label', { textContent: 'PIN (4 números)', htmlFor: 'u_pin1' }), pin1,
      el('label', { textContent: 'Repita o PIN', htmlFor: 'u_pin2' }), pin2,
      el('label', { textContent: 'Código de ativação', htmlFor: 'u_cod' }), codigo,
      el('p', { className: 'ajuda', textContent: 'O código só é pedido na primeira vez que o app é ativado. ' +
        'Se você já usa o app em outro aparelho, deixe em branco e use o mesmo usuário e PIN: as fichas serão baixadas.' }),
      el('p', { className: 'ajuda', textContent: 'Importante: deixe a senha de bloqueio de tela do aparelho ligada. Ela é a principal proteção se o aparelho for perdido.' }),
      el('div', { className: 'linha' }, [btn])
    ]);
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      if (!nome.value.trim()) return avisar('Informe o nome de usuário.');
      if (!/^\d{4}$/.test(pin1.value)) return avisar('O PIN deve ter exatamente 4 números.');
      if (pin1.value !== pin2.value) return avisar('Os dois PINs não são iguais.');
      if (!navigator.onLine) return avisar('Sem internet. O primeiro acesso do aparelho precisa de internet.');
      btn.disabled = true; btn.textContent = 'Conectando...';
      try {
        var r = await Sincronia.entrar(nome.value.trim(), pin1.value, codigo.value);
        await Cofre.criarUsuario(nome.value.trim(), pin1.value);
        await Cofre.gravarSegredo('token', r.token);
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
        await destravado();
        avisar(r.nova ? 'App ativado.' : 'Conectado. Baixando as fichas...');
      } catch (e) { avisar(e.message); btn.disabled = false; btn.textContent = 'Entrar'; }
    };
    mostrar('Primeiro acesso', [marca(), form, rodape()]);
    nome.focus();
  }

  // Aparelho já tem usuário, mas a sessão da nuvem falta ou venceu.
  async function telaConectar() {
    var nome = await Cofre.usuario();
    var pin = campoPin('c_pin');
    var codigo = el('input', { type: 'text', id: 'c_cod', autocomplete: 'off', maxLength: 8 });
    var btn = el('button', { type: 'submit', className: 'principal', textContent: 'Conectar' });
    var form = el('form', {}, [
      el('p', { textContent: 'Conectar este aparelho à nuvem como "' + nome + '".' }),
      el('label', { textContent: 'PIN da nuvem', htmlFor: 'c_pin' }), pin,
      el('label', { textContent: 'Código de ativação (só se o app ainda não foi ativado)', htmlFor: 'c_cod' }), codigo,
      el('div', { className: 'linha' }, [btn])
    ]);
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      if (!/^\d{4}$/.test(pin.value)) return avisar('O PIN deve ter 4 números.');
      btn.disabled = true;
      try {
        var r = await Sincronia.entrar(nome, pin.value, codigo.value);
        await Cofre.gravarSegredo('token', r.token);
        avisar('Conectado.');
        inicio();
        sincronizarAgora();
      } catch (e) { avisar(e.message); btn.disabled = false; }
    };
    mostrar('Conectar à nuvem', [form], inicio);
    pin.focus();
  }

  function telaPin(nomeUsuario) {
    var pin = campoPin('pin');
    var ocupado = false;
    async function tentar() {
      if (ocupado || !/^\d{4}$/.test(pin.value)) return;
      ocupado = true; pin.disabled = true;
      try { await Cofre.entrar(pin.value); await destravado(); }
      catch (e) { avisar(e.message); pin.disabled = false; pin.value = ''; pin.focus(); }
      ocupado = false;
    }
    pin.oninput = function () { if (pin.value.length === 4) tentar(); };
    var form = el('form', { className: 'centro' }, [
      el('p', { textContent: 'Bem-vinda, ' + nomeUsuario + '! Digite seu PIN.' }),
      el('label', { textContent: 'PIN', htmlFor: 'pin' }), pin,
      el('div', { className: 'linha' }, [el('button', { type: 'submit', className: 'principal', textContent: 'Entrar' })]),
      botao('Esqueci o PIN', telaEsqueci, 'discreto')
    ]);
    form.onsubmit = function (ev) { ev.preventDefault(); tentar(); };
    mostrar('Acesso', [marca(), form, rodape()]);
    pin.focus();
  }

  async function telaEsqueci() {
    var pendentes = (await Cofre.contarFila()) + (await Cofre.contarEnvios());
    var conf = el('input', { type: 'text', id: 'conf', autocomplete: 'off' });
    mostrar('Esqueci o PIN', [
      el('p', { textContent: 'Por segurança, o PIN não pode ser recuperado: sem ele, os dados deste aparelho não podem ser abertos.' }),
      el('p', { textContent: 'A saída é apagar os dados deste aparelho e entrar de novo. As fichas que já estão na nuvem voltam ao entrar. ' +
        'Se você esqueceu o PIN de vez, o acesso precisa ser redefinido na conta Google (função redefinirAcesso), que gera um código para criar um PIN novo.' }),
      pendentes ? el('p', { className: 'aviso-forte', textContent: 'Atenção: há ' + pendentes + ' alteração(ões) neste aparelho que ainda não foram para a nuvem e serão perdidas.' }) : null,
      el('label', { textContent: 'Para confirmar, digite APAGAR', htmlFor: 'conf' }), conf,
      el('div', { className: 'linha' }, [botao('Apagar dados deste aparelho', async function () {
        if (conf.value.trim().toUpperCase() !== 'APAGAR') return avisar('Digite APAGAR para confirmar.');
        await Cofre.apagarTudo();
        location.reload();
      }, 'perigo')])
    ].filter(Boolean), iniciar);
  }

  async function destravado() {
    var regs = await Cofre.carregarTudo();
    estado.registros = new Map(regs.map(function (r) { return [r.id, r]; }));
    bloquearBtn.hidden = false;
    ultimoToque = Date.now();
    inicio();
    sincronizarAgora();
  }

  function bloquear() {
    Cofre.bloquear();
    if (versaoNova) return location.reload();
    estado = novoEstado();
    bloquearBtn.hidden = true; status.hidden = true;
    iniciar();
  }
  bloquearBtn.onclick = bloquear;

  async function iniciar() {
    var nome = await Cofre.usuario();
    if (nome) telaPin(nome); else telaPrimeiroAcesso();
  }

  // Tranca sozinho quando fica parado ou em segundo plano.
  var ultimoToque = Date.now(), ocultoDesde = 0;
  ['pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, function () { ultimoToque = Date.now(); }, true); });
  setInterval(function () { if (Cofre.aberto() && Date.now() - ultimoToque > BLOQUEIO_PARADO_MS) bloquear(); }, 15000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { ocultoDesde = Date.now(); return; }
    if (Cofre.aberto() && Date.now() - ocultoDesde > BLOQUEIO_FUNDO_MS) bloquear();
    else sincronizarAgora();
  });

  // ---------- sincronização ----------
  var agendada;
  function sincronizarEmBreve() { clearTimeout(agendada); agendada = setTimeout(sincronizarAgora, 800); }

  async function sincronizarAgora() {
    if (!Cofre.aberto()) return;
    if (!navigator.onLine) { estado.sinc = 'ok'; return atualizarStatus(); }
    estado.sinc = 'enviando'; atualizarStatus();
    try {
      await Sincronia.sincronizar({
        obter: function (id) { return estado.registros.get(id); },
        aplicar: aplicarDaNuvem
      });
      estado.sinc = 'ok'; estado.sincErro = '';
    } catch (e) {
      estado.sinc = e.codigo === 'token' ? 'desconectado' : e.codigo === 'rede' ? 'ok' : 'erro';
      estado.sincErro = e.message;
    }
    atualizarStatus();
  }
  setInterval(function () { if (Cofre.aberto() && !document.hidden) sincronizarAgora(); }, SINCRONIA_PERIODO_MS);
  window.addEventListener('online', sincronizarAgora);
  window.addEventListener('offline', atualizarStatus);

  // Guarda o que veio da nuvem, se for mais novo que o do aparelho.
  async function aplicarDaNuvem(regs) {
    if (!Cofre.aberto()) return;
    var novos = [];
    regs.forEach(function (r) {
      var l = estado.registros.get(r.id);
      if (!l || String(r.atualizado_em) > String(l.atualizado_em)) novos.push(r);
      // Campos que só a nuvem preenche (ex.: arquivo já está no Drive) entram mesmo sem versão nova.
      else if (r.arquivo_id && r.arquivo_id !== l.arquivo_id) novos.push(Object.assign({}, l, { arquivo_id: r.arquivo_id, link: r.link }));
    });
    if (!novos.length) return;
    novos.forEach(function (r) { estado.registros.set(r.id, r); });
    await Cofre.gravarDaNuvem(novos);
    if (estado.tela === 'lista') inicio();
    else if (estado.tela === 'ficha') ficha();
    else if (estado.tela === 'avaliacao' && estado.registros.get(estado.avaliacao)) verAvaliacao(estado.registros.get(estado.avaliacao));
  }

  async function atualizarStatus() {
    if (!Cofre.aberto()) return;
    var n = (await Cofre.contarFila()) + (await Cofre.contarEnvios());
    var txt, classe = '';
    status.onclick = null;
    if (estado.sinc === 'desconectado') {
      txt = 'Não conectado à nuvem' + (n ? ' · ' + n + ' alteração(ões) só neste aparelho' : '') + ' — toque para conectar';
      classe = 'problema'; status.onclick = telaConectar;
    } else if (estado.sinc === 'erro') {
      txt = 'Falha ao sincronizar: ' + estado.sincErro + ' — toque para tentar de novo';
      classe = 'problema'; status.onclick = sincronizarAgora;
    } else if (estado.sinc === 'enviando') {
      txt = 'Sincronizando...'; classe = n ? 'pendente' : '';
    } else if (n) {
      txt = (navigator.onLine ? 'Aguardando envio' : 'Sem internet') + ' · ' + n + ' alteração(ões) guardada(s) neste aparelho';
      classe = 'pendente';
    } else {
      txt = 'Tudo salvo na nuvem ✓' + (navigator.onLine ? '' : ' · sem internet agora');
    }
    status.textContent = txt;
    status.className = classe;
    status.hidden = false;
  }

  // ---------- pacientes ----------
  function inicio() {
    estado.ficha = null;
    var resultado = el('div');
    var busca = el('input', { type: 'search', placeholder: 'Buscar por nome, CPF ou telefone', value: estado.busca, oninput: filtrar });
    var todos = lista('pacientes').sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); });
    var indice = todos.map(function (p) { return semAcento(p.nome + ' ' + p.cpf + ' ' + p.telefone); });
    function filtrar() {
      estado.busca = busca.value;
      var q = semAcento(busca.value.trim());
      var achados = todos.filter(function (p, i) { return indice[i].indexOf(q) >= 0; });
      var nos = achados.slice(0, MAX_LISTA).map(function (p) {
        return el('button', { type: 'button', className: 'cartao', onclick: function () { abrir(p.id, 'dados'); } },
          [el('strong', { textContent: p.nome }), el('small', { textContent: p.telefone || '' })]);
      });
      if (!achados.length) nos = [el('p', { className: 'vazio', textContent: todos.length ? 'Nenhum paciente encontrado.' : 'Nenhum paciente cadastrado ainda.' })];
      else if (achados.length > MAX_LISTA) nos.push(el('p', { className: 'vazio', textContent: 'Mostrando ' + MAX_LISTA + ' de ' + achados.length + '. Digite mais para filtrar.' }));
      resultado.replaceChildren.apply(resultado, nos);
    }
    mostrar('Pacientes', [
      el('div', { className: 'linha' }, [
        botao('+ Novo paciente', function () { formulario('pacientes', {}, inicio); }, 'principal'),
        botao('Modelos de termos', telaModelos)
      ]),
      busca, resultado, rodape()], null, 'lista');
    filtrar();
  }

  // Opções padrão + tudo que já foi digitado nesse campo (vem dos registros, então vale em todos os aparelhos).
  function sugestoes(chave, c) {
    var vistos = {};
    var todas = [];
    function juntar(v) {
      v = String(v || '').trim();
      var k = semAcento(v);
      if (v && !vistos[k]) { vistos[k] = true; todas.push(v); }
    }
    (c.opcoes || []).forEach(juntar);
    estado.registros.forEach(function (r) { if (r.entidade === chave) juntar(r[c.id]); });
    return todas.sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
  }

  function formulario(chave, registro, aoVoltar) {
    var e = ENTIDADES[chave];
    var entradas = {};
    var form = el('form');
    e.campos.forEach(function (c) {
      var campo;
      if (c.tipo === 'textarea') campo = el('textarea');
      else if (c.tipo === 'select') campo = el('select', {}, c.opcoes.map(function (o) { return el('option', { textContent: o, value: o }); }));
      else if (c.tipo === 'sugestao') {
        campo = el('input', { type: 'text', autocomplete: 'off' });
        var lista = el('datalist', { id: 'l_' + c.id }, sugestoes(chave, c).map(function (o) { return el('option', { value: o }); }));
        campo.setAttribute('list', lista.id);
        form.append(lista);
      }
      else campo = el('input', { type: c.tipo });
      campo.id = 'c_' + c.id;
      campo.required = !!c.obrigatorio;
      if (registro[c.id]) campo.value = registro[c.id];
      else if (c.id === 'data') campo.value = hoje();
      entradas[c.id] = campo;
      form.append(el('label', { textContent: c.rotulo + (c.obrigatorio ? ' *' : ''), htmlFor: campo.id }), campo);
    });
    var salvarBtn = el('button', { type: 'submit', className: 'principal', textContent: 'Salvar' });
    form.append(el('div', { className: 'linha' }, [salvarBtn]));
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      var reg = Object.assign({}, registro);
      Object.keys(entradas).forEach(function (k) { reg[k] = entradas[k].value.trim(); });
      for (var i = 0; i < e.campos.length; i++) {
        var c = e.campos[i];
        if (c.obrigatorio && !reg[c.id]) { entradas[c.id].focus(); return avisar('Preencha: ' + c.rotulo); }
      }
      var agora = new Date().toISOString();
      if (!reg.id) { reg.id = crypto.randomUUID(); reg.entidade = chave; reg.criado_em = agora; }
      reg.atualizado_em = agora;
      salvarBtn.disabled = true;
      if (!await salvarRegistro(reg)) { salvarBtn.disabled = false; return; }
      avisar('Salvo.');
      if (chave === 'pacientes') abrir(reg.id, 'dados');
      else if (chave === 'avaliacoes') {  // abre a avaliação salva, para já poder pôr as fotos
        estado.ficha = reg.paciente_id;
        if (!registro.id) estado.aba = 'avaliacoes';
        verAvaliacao(reg);
      }
      else abrir(reg.paciente_id, chave);
    };
    mostrar(e.titulo, [form], aoVoltar, 'formulario');
  }

  // Grava no aparelho e agenda o envio. A memória é atualizada antes de gravar,
  // para a sincronização nunca trazer uma versão mais antiga por cima.
  async function salvarRegistro(reg, anexos) {
    var anterior = estado.registros.get(reg.id);
    estado.registros.set(reg.id, reg);
    try { await Cofre.gravar(reg, anexos); }
    catch (e) {
      if (anterior) estado.registros.set(reg.id, anterior); else estado.registros.delete(reg.id);
      avisar('Não foi possível salvar: ' + e.message);
      return false;
    }
    atualizarStatus();
    sincronizarEmBreve();
    return true;
  }

  function abrir(id, aba) { estado.ficha = id; estado.aba = aba; ficha(); }
  function maisRecentes(a, b) { return String(b.data).localeCompare(String(a.data)) || String(b.criado_em).localeCompare(String(a.criado_em)); }

  var ABAS = { dados: 'Cadastro', avaliacoes: 'Avaliações', planos: 'Planos', termos: 'Termos' };
  var NO_HISTORICO = { avaliacoes: true, planos: true, termos: true };

  function mostrarCampos(chave, r, alvo) {
    ENTIDADES[chave].campos.forEach(function (c) {
      var v = c.tipo === 'date' ? dataBR(r[c.id]) : r[c.id];
      alvo.append(el('label', { textContent: c.rotulo }), el('div', { className: 'valor', textContent: v || '—' }));
    });
  }

  function fotosDa(av) { return lista('fotos', function (f) { return f.avaliacao_id === av.id; }).sort(maisRecentes); }

  // Um cartão para qualquer atendimento (avaliação, plano ou termo); tocar abre o registro.
  function cartaoAtendimento(r) {
    var titulo, texto, acao;
    if (r.entidade === 'avaliacoes') {
      var n = fotosDa(r).length;
      titulo = r.tipo || 'Avaliação';
      texto = [String(r.anotacoes || '').slice(0, 120), n ? '📷 ' + n + ' foto(s)' : ''].filter(Boolean).join(' · ');
      acao = function () { verAvaliacao(r); };
    } else if (r.entidade === 'planos') {
      titulo = 'Plano de tratamento' + (r.status ? ' (' + r.status + ')' : '');
      texto = String(r.objetivo || '').slice(0, 120);
      acao = function () { formulario('planos', r, ficha); };
    } else {
      titulo = 'Termo: ' + r.titulo;
      texto = r.arquivo_id ? 'PDF salvo na nuvem' : '⏳ aguardando envio para a nuvem';
      acao = function () { verTermo(r); };
    }
    return el('button', { type: 'button', className: 'cartao', onclick: acao },
      [el('strong', { textContent: dataBR(r.data) + ' — ' + titulo }), el('small', { textContent: texto })]);
  }

  function historico(p, corpo) {
    var itens = [];
    estado.registros.forEach(function (r) { if (r.paciente_id === p.id && NO_HISTORICO[r.entidade]) itens.push(r); });
    itens.sort(maisRecentes);
    corpo.append(el('h2', { textContent: 'Histórico de atendimento' }));
    if (!itens.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum atendimento ainda.' }));
    itens.forEach(function (r) { corpo.append(cartaoAtendimento(r)); });
  }

  function ficha() {
    var p = estado.registros.get(estado.ficha);
    if (!p) return inicio();
    if (!ABAS[estado.aba]) estado.aba = 'dados';
    var abas = el('div', { className: 'linha abas' }, Object.keys(ABAS).map(function (k) {
      var b = botao(ABAS[k], function () { estado.aba = k; ficha(); });
      b.setAttribute('aria-selected', String(k === estado.aba));
      return b;
    }));
    var corpo = el('div');
    var k = estado.aba;
    if (k === 'dados') {
      mostrarCampos('pacientes', p, corpo);
      corpo.append(el('div', { className: 'linha' }, [botao('Editar cadastro', function () { formulario('pacientes', p, ficha); }, 'principal')]));
      historico(p, corpo);
    } else if (k === 'termos') {
      abaTermos(p, corpo);
    } else {
      var novo = k === 'avaliacoes' ? '+ Nova avaliação' : '+ Novo plano';
      corpo.append(el('div', { className: 'linha' }, [botao(novo, function () { formulario(k, { paciente_id: p.id }, ficha); }, 'principal')]));
      var itens = lista(k, function (r) { return r.paciente_id === p.id; }).sort(maisRecentes);
      if (!itens.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum registro ainda.' }));
      itens.forEach(function (r) { corpo.append(cartaoAtendimento(r)); });
    }
    mostrar(p.nome, [abas, corpo], inicio, 'ficha');
  }

  // Avaliação aberta: dados + as fotos dela.
  function verAvaliacao(av) {
    av = estado.registros.get(av.id) || av;
    estado.avaliacao = av.id;
    var corpo = el('div');
    mostrarCampos('avaliacoes', av, corpo);
    corpo.append(el('div', { className: 'linha' }, [botao('Editar', function () { formulario('avaliacoes', av, function () { verAvaliacao(av); }); }, 'principal')]));
    corpo.append(el('h2', { textContent: 'Fotos' }));
    blocoFotos(av, corpo);
    mostrar((av.tipo || 'Avaliação') + ' — ' + dataBR(av.data), [corpo], ficha, 'avaliacao');
  }

  // ---------- fotos ----------
  function reduzirImagem(blob, maximo, qualidade) {
    return new Promise(function (ok, erro) {
      var img = new Image();
      var u = URL.createObjectURL(blob);
      img.onload = function () {
        URL.revokeObjectURL(u);
        var escala = Math.min(1, maximo / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * escala); c.height = Math.round(img.naturalHeight * escala);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { if (b) ok(b); else erro(new Error('Não consegui processar a imagem.')); }, 'image/jpeg', qualidade);
      };
      img.onerror = function () { URL.revokeObjectURL(u); erro(new Error('Não consegui ler essa imagem. Use JPG ou PNG.')); };
      img.src = u;
    });
  }

  function rotuloFoto(r) { return dataBR(r.data) + ' — ' + (r.momento === 'depois' ? 'Depois' : 'Antes') + (r.arquivo_id ? '' : ' ⏳'); }

  // Foto inteira: do aparelho; se não estiver (feita em outro aparelho), baixa da nuvem e guarda.
  async function fotoCheia(r) {
    var b = await Cofre.lerArquivo(r.id);
    if (b) return b;
    if (!r.arquivo_id || !navigator.onLine) return null;
    try { b = await Sincronia.baixarArquivo(r.id, 'fotos'); } catch (e) { return null; }
    await Cofre.guardarArquivo(r.id, b);
    return b;
  }
  async function miniatura(r) {
    var b = await Cofre.lerArquivo('mini_' + r.id);
    if (b) return b;
    var cheia = await fotoCheia(r);
    if (!cheia) return null;
    b = await reduzirImagem(cheia, 320, 0.7);
    await Cofre.guardarArquivo('mini_' + r.id, b);
    return b;
  }

  function blocoFotos(av, corpo) {
    var momento = el('select', { id: 'f_momento' }, [el('option', { value: 'antes', textContent: 'Antes' }), el('option', { value: 'depois', textContent: 'Depois' })]);
    var arquivo = el('input', { type: 'file', accept: 'image/*', id: 'f_arq' });
    arquivo.onchange = function () { var f = arquivo.files[0]; arquivo.value = ''; if (f) adicionarFoto(av, f, momento.value); };
    corpo.append(el('label', { textContent: 'Momento', htmlFor: 'f_momento' }), momento,
      el('label', { textContent: 'Tirar ou escolher foto', htmlFor: 'f_arq' }), arquivo);
    var fotos = fotosDa(av);
    if (!fotos.length) return corpo.append(el('p', { className: 'vazio', textContent: 'Nenhuma foto ainda.' }));
    if (fotos.some(function (r) { return !r.arquivo_id; })) corpo.append(el('p', { className: 'ajuda', textContent: '⏳ = ainda não enviada para a nuvem' }));
    var grade = el('div', { className: 'grade' });
    fotos.forEach(function (r) {
      var img = el('img', { alt: rotuloFoto(r) });
      grade.append(el('button', { type: 'button', className: 'foto', onclick: function () { verFoto(r); } }, [img, el('small', { textContent: rotuloFoto(r) })]));
      miniatura(r).then(function (b) { if (b) img.src = urlDe(b); }).catch(function () {});
    });
    corpo.append(grade);
  }

  async function adicionarFoto(av, file, momento) {
    avisar('Preparando foto...');
    try {
      var cheia = await reduzirImagem(file, 1600, 0.82);
      var mini = await reduzirImagem(cheia, 320, 0.7);
      var agora = new Date().toISOString();
      var reg = {
        id: crypto.randomUUID(), entidade: 'fotos', paciente_id: av.paciente_id, avaliacao_id: av.id,
        momento: momento, data: hoje(), criado_em: agora, atualizado_em: agora
      };
      if (!await salvarRegistro(reg, [{ id: reg.id, blob: cheia, enviar: 'fotos' }, { id: 'mini_' + reg.id, blob: mini }])) return;
      avisar('Foto salva.');
      if (estado.tela === 'avaliacao' && estado.avaliacao === av.id) verAvaliacao(av);
    } catch (e) { avisar(e.message); }
  }

  async function verFoto(r) {
    var area = el('div', { className: 'foto-cheia' }, [el('p', { className: 'vazio', textContent: 'Carregando...' })]);
    mostrar(rotuloFoto(r), [area], function () {
      var av = estado.registros.get(r.avaliacao_id);
      if (av) verAvaliacao(av); else ficha();
    }, 'foto');
    var b = null;
    try { b = await fotoCheia(r); } catch (e) { /* bloqueado no meio */ }
    if (estado.tela !== 'foto') return;
    area.replaceChildren(b ? el('img', { src: urlDe(b), alt: rotuloFoto(r) })
      : el('p', { className: 'vazio', textContent: 'Esta foto foi feita em outro aparelho e só pode ser baixada com internet.' }));
  }

  // ---------- termos ----------
  function preencherTermo(texto, p) {
    var troca = { nome: p.nome, cpf: p.cpf || '(não informado)', data: dataBR(hoje()) };
    return String(texto).replace(/\{\{(\w+)\}\}/g, function (tudo, k) { return Object.prototype.hasOwnProperty.call(troca, k) ? troca[k] : tudo; });
  }
  function porTitulo(a, b) { return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR'); }

  function abaTermos(p, corpo) {
    var modelos = lista('modelos').sort(porTitulo);
    if (modelos.length) {
      var sel = el('select', { id: 't_modelo' }, modelos.map(function (m) { return el('option', { value: m.id, textContent: m.titulo }); }));
      corpo.append(el('label', { textContent: 'Modelo de termo', htmlFor: 't_modelo' }), sel,
        el('div', { className: 'linha' }, [botao('Abrir para assinatura', function () { assinatura(p, estado.registros.get(sel.value)); }, 'principal')]));
    } else {
      corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum modelo de termo. Cadastre em "Modelos de termos", na tela inicial.' }));
    }
    var termos = lista('termos', function (r) { return r.paciente_id === p.id; }).sort(maisRecentes);
    if (!termos.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum termo assinado ainda.' }));
    termos.forEach(function (t) {
      corpo.append(el('button', { type: 'button', className: 'cartao', onclick: function () { verTermo(t); } }, [
        el('strong', { textContent: dataBR(t.data) + ' — ' + t.titulo }),
        el('small', { textContent: t.arquivo_id ? 'PDF salvo na nuvem' : '⏳ aguardando envio para a nuvem' })]));
    });
  }

  function assinatura(p, modelo) {
    if (!modelo) return avisar('Escolha um modelo.');
    var texto = preencherTermo(modelo.texto, p);
    var canvas = el('canvas', { className: 'assinatura' }), desenhou = false, ativo = false, ctx;
    function ponto(ev) { var r = canvas.getBoundingClientRect(); return [(ev.clientX - r.left) * canvas.width / r.width, (ev.clientY - r.top) * canvas.height / r.height]; }
    canvas.onpointerdown = function (ev) { ativo = true; canvas.setPointerCapture(ev.pointerId); ctx.beginPath(); ctx.moveTo.apply(ctx, ponto(ev)); };
    canvas.onpointermove = function (ev) { if (!ativo) return; ctx.lineTo.apply(ctx, ponto(ev)); ctx.stroke(); desenhou = true; };
    canvas.onpointerup = canvas.onpointercancel = function () { ativo = false; };
    function limpar() {
      canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight;
      ctx = canvas.getContext('2d'); ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      desenhou = false;
    }
    var confirmar = botao('Confirmar assinatura', async function () {
      if (!desenhou) return avisar('Falta assinar no quadro.');
      confirmar.disabled = true;
      var png = await new Promise(function (ok) { canvas.toBlob(ok, 'image/png'); });
      var agora = new Date();
      var reg = {
        id: crypto.randomUUID(), entidade: 'termos', paciente_id: p.id, modelo_id: modelo.id, titulo: modelo.titulo,
        texto: texto, data: hoje(), assinado_em: agora.toLocaleString('pt-BR'),
        criado_em: agora.toISOString(), atualizado_em: agora.toISOString()
      };
      if (!png || !await salvarRegistro(reg, [{ id: reg.id, blob: png, enviar: 'termos' }])) { confirmar.disabled = false; return; }
      avisar('Termo assinado e salvo.');
      abrir(p.id, 'termos');
    }, 'principal');
    mostrar(modelo.titulo, [
      el('div', { className: 'termo', textContent: texto }),
      el('label', { textContent: 'Assine com o dedo' }), canvas,
      el('div', { className: 'linha' }, [botao('Limpar', limpar), confirmar])
    ], ficha, 'assinatura');
    limpar();
  }

  async function verTermo(t) {
    var area = el('div');
    var pdf = el('div', { className: 'linha' });
    if (t.arquivo_id) {
      var b = botao('Baixar PDF', async function () {
        b.disabled = true; b.textContent = 'Baixando...';
        try {
          var blob = await Sincronia.baixarArquivo(t.id, 'termos');
          pdf.replaceChildren(el('a', { href: urlDe(blob), download: 'Termo_' + t.data + '.pdf', target: '_blank', className: 'botao principal', textContent: 'Abrir o PDF' }));
        } catch (e) { avisar(e.message); b.disabled = false; b.textContent = 'Baixar PDF'; }
      });
      pdf.append(b);
    }
    mostrar(t.titulo, [
      el('div', { className: 'termo', textContent: t.texto }), area,
      el('p', { className: 'ajuda', textContent: 'Assinado na tela em ' + t.assinado_em + '. ' +
        (t.arquivo_id ? 'O PDF está salvo na nuvem (Drive).' : 'Aguardando envio para a nuvem; o PDF é gerado lá.') }),
      pdf
    ], ficha, 'termo');
    var assin = null;
    try { assin = await Cofre.lerArquivo(t.id); } catch (e) { /* bloqueado no meio */ }
    if (assin && estado.tela === 'termo') area.append(el('img', { src: urlDe(assin), alt: 'Assinatura', className: 'assinatura-img' }));
  }

  function telaModelos() {
    var modelos = lista('modelos').sort(porTitulo);
    mostrar('Modelos de termos', [
      el('p', { className: 'ajuda', textContent: 'O texto dos termos deve ser revisado por quem responde por eles. ' +
        'Use {{nome}}, {{cpf}} e {{data}}: são preenchidos na hora da assinatura. Mudar um modelo não altera termos já assinados.' }),
      el('div', { className: 'linha' }, [botao('+ Novo modelo', function () { editarModelo({}); }, 'principal')])
    ].concat(modelos.map(function (m) {
      return el('button', { type: 'button', className: 'cartao', textContent: m.titulo, onclick: function () { editarModelo(m); } });
    })), inicio, 'modelos');
  }

  function editarModelo(m) {
    var titulo = el('input', { type: 'text', id: 'm_tit', value: m.titulo || '' });
    var texto = el('textarea', { id: 'm_txt', value: m.texto || '', rows: 14 });
    var salvar = botao('Salvar', async function () {
      if (!titulo.value.trim() || !texto.value.trim()) return avisar('Preencha o título e o texto.');
      var agora = new Date().toISOString();
      var reg = Object.assign({}, m, { titulo: titulo.value.trim(), texto: texto.value, atualizado_em: agora });
      if (!reg.id) { reg.id = crypto.randomUUID(); reg.entidade = 'modelos'; reg.criado_em = agora; }
      salvar.disabled = true;
      if (!await salvarRegistro(reg)) { salvar.disabled = false; return; }
      avisar('Salvo.');
      telaModelos();
    }, 'principal');
    mostrar('Modelo de termo', [
      el('label', { textContent: 'Título', htmlFor: 'm_tit' }), titulo,
      el('label', { textContent: 'Texto', htmlFor: 'm_txt' }), texto,
      el('div', { className: 'linha' }, [salvar])
    ], telaModelos, 'formulario');
  }

  // ---------- partida ----------
  // Versão nova do app: recarrega na hora se estiver trancado; se estiver em uso, recarrega ao trancar.
  var versaoNova = false;
  if ('serviceWorker' in navigator) {
    var jaControlado = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!jaControlado) { jaControlado = true; return; }  // primeira instalação, não é atualização
      if (Cofre.aberto()) versaoNova = true; else location.reload();
    });
    navigator.serviceWorker.register('sw.js');
  }
  iniciar();
})();
