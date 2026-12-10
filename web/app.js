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
  function novoEstado() { return { registros: new Map(), ficha: null, aba: 'dados', avaliacao: null, modulo: null, voltarDetalhe: null, tela: null, busca: '', sinc: 'ok', sincErro: '' }; }
  var tela = document.getElementById('tela');
  var lateral = document.getElementById('lateral');
  var perfil = document.getElementById('perfil');
  var status = document.getElementById('status');

  // ---------- utilidades ----------
  function el(tag, props, filhos) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (filhos || []).forEach(function (f) { if (f) n.append(f); });
    return n;
  }
  function botao(texto, acao, classe) {
    var c = classe === 'principal' ? 'primary' : (classe || '');
    return el('button', { type: 'button', textContent: texto, onclick: acao, className: ('btn ' + c).trim() });
  }

  var timer;
  function avisar(msg) {
    var a = document.getElementById('aviso');
    a.textContent = msg; a.hidden = false;
    clearTimeout(timer); timer = setTimeout(function () { a.hidden = true; }, 4500);
  }
  // Imagens decifradas viram endereços temporários (blob:), liberados ao trocar de tela.
  var urls = [];
  function urlDe(blob) { var u = URL.createObjectURL(blob); urls.push(u); return u; }
  // Troca a tela. Título e subtítulo vão no cabeçalho; o conteúdo vai num cartão (exceto a Visão geral, que monta os seus).
  // Telas internas: o cabeçalho mostra o módulo e o page-head mostra a tela (sobretítulo, título e ações).
  function mostrar(titulo, nos, aoVoltar, qualTela, subtitulo, acoes) {
    if (rascunho) { var r = rascunho; rascunho = null; r.salvar(); }
    urls.splice(0).forEach(function (u) { URL.revokeObjectURL(u); });
    estado.tela = qualTela || null;
    var interna = qualTela && qualTela !== 'visao';
    var mod = interna ? MODULOS.filter(function (m) { return m.id === estado.modulo; })[0] : null;
    document.getElementById('titulo').textContent = mod ? mod.nome : titulo;
    document.getElementById('subtitulo').textContent = mod ? mod.descricao : (subtitulo || '');
    var filhos = qualTela === 'visao' ? nos : [el('section', { className: 'card' }, nos)];
    var botoes = [aoVoltar ? botao('‹ Voltar', aoVoltar) : null].concat(acoes || []).filter(Boolean);
    if (interna || botoes.length) {
      filhos.unshift(el('div', { className: 'page-head' }, [
        el('div', {}, interna ? [el('div', { className: 'eyebrow', textContent: subtitulo || '' }), el('h1', { textContent: titulo })] : []),
        el('div', { className: 'actions' }, botoes)
      ]));
    }
    tela.replaceChildren.apply(tela, filhos);
    marcarMenu();
    window.scrollTo(0, 0);
  }
  function dataBR(d) { var p = String(d || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : d; }
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function hoje() { return new Date().toLocaleDateString('en-CA'); }  // AAAA-MM-DD no fuso do aparelho
  // Excluir = marcar excluido_em (vai para a Lixeira e pode ser restaurado). Registro de paciente excluída também some.
  function ativo(r) {
    if (!r || r.excluido_em) return false;
    var p = r.paciente_id && estado.registros.get(r.paciente_id);
    return !(p && p.excluido_em);
  }
  function lista(entidade, filtro) {
    var r = [];
    estado.registros.forEach(function (x) { if (x.entidade === entidade && ativo(x) && (!filtro || filtro(x))) r.push(x); });
    return r;
  }
  window.addEventListener('unhandledrejection', function (ev) { avisar('Erro: ' + (ev.reason && ev.reason.message || ev.reason)); });

  // ---------- identidade visual ----------
  function marca() {
    return el('div', { className: 'marca' }, [
      el('div', { className: 'brand-name', textContent: 'KB' }),
      el('div', { className: 'brand-subtitle', textContent: 'KAUANY BELLUCCO' })
    ]);
  }

  // Menu lateral: um item por módulo.
  var MODULOS = [
    { id: 'inicio', icone: '⌂', nome: 'Visão geral', descricao: 'Seu espaço de gestão e cuidado integrativo.', abrir: function () { visaoGeral(); } },
    { id: 'pacientes', icone: '♙', nome: 'Pacientes', descricao: 'Cadastro e histórico de atendimento', abrir: function () { inicio(); } },
    { id: 'avaliacoes', icone: '▦', nome: 'Avaliações', descricao: 'Consultas e reavaliações, com as fotos', abrir: function () { moduloAvaliacoes(); } },
    { id: 'planos', icone: '▤', nome: 'Planos de tratamento', descricao: 'O que é apresentado à paciente depois da consulta', abrir: function () { moduloPlanos(); } },
    { id: 'termos', icone: '▥', nome: 'Termos', descricao: 'Modelos e documentos assinados', abrir: function () { moduloTermos(); } },
    { id: 'questionarios', icone: '☑', nome: 'Questionários', descricao: 'Envie para a paciente responder e veja as respostas', abrir: function () { moduloQuestionarios(); } },
    { id: 'referencias', icone: '⚗', nome: 'Tabela de exames', descricao: 'Valores de referência e ideais, com conferência', abrir: function () { moduloReferencias(); } },
    { id: 'lixeira', icone: '♲', nome: 'Lixeira', descricao: 'Registros excluídos: restaure se foi engano', abrir: function () { moduloLixeira(); } }
  ];
  var menu = document.getElementById('menu');
  function itemMenu(icone, nome, acao, id) {
    var a = el('a', { href: '#', title: nome }, [el('span', { className: 'menu-icon', textContent: icone }), el('span', { className: 'menu-text', textContent: nome })]);
    a.onclick = function (ev) { ev.preventDefault(); acao(); };
    if (id) a.dataset.modulo = id;
    return a;
  }
  // Menu recolhível (só ícones). A preferência fica no aparelho (é só aparência, não é dado de paciente).
  var botaoRecolher = document.getElementById('recolher');
  function aplicarRecolhido(sim) {
    document.querySelector('.layout').classList.toggle('recolhido', sim);
    botaoRecolher.textContent = sim ? '»' : '«';
    botaoRecolher.title = sim ? 'Abrir o menu' : 'Recolher o menu';
    botaoRecolher.setAttribute('aria-label', botaoRecolher.title);
  }
  aplicarRecolhido(localStorage.getItem('menuRecolhido') === 'sim');
  botaoRecolher.onclick = function () {
    var sim = !document.querySelector('.layout').classList.contains('recolhido');
    localStorage.setItem('menuRecolhido', sim ? 'sim' : 'nao');
    aplicarRecolhido(sim);
  };
  MODULOS.forEach(function (m) { menu.append(itemMenu(m.icone, m.nome, m.abrir, m.id)); });
  menu.append(el('div', { className: 'menu-separador' }), itemMenu('⊘', 'Bloquear', function () { bloquear(); }));
  function marcarMenu() {
    menu.querySelectorAll('a[data-modulo]').forEach(function (a) { a.classList.toggle('active', a.dataset.modulo === estado.modulo); });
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
    var btn = el('button', { type: 'submit', className: 'btn primary', textContent: 'Entrar' });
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
    mostrar('Primeiro acesso', [el('div', { className: 'acesso' }, [marca(), form])], null, null, 'Ative o app neste aparelho.');
    nome.focus();
  }

  // Aparelho já tem usuário, mas a sessão da nuvem falta ou venceu.
  async function telaConectar() {
    var nome = await Cofre.usuario();
    var pin = campoPin('c_pin');
    var codigo = el('input', { type: 'text', id: 'c_cod', autocomplete: 'off', maxLength: 8 });
    var btn = el('button', { type: 'submit', className: 'btn primary', textContent: 'Conectar' });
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
        visaoGeral();
        sincronizarAgora();
      } catch (e) { avisar(e.message); btn.disabled = false; }
    };
    mostrar('Conectar à nuvem', [form], visaoGeral, null, 'Sincronização com a planilha');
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
      el('div', { className: 'linha' }, [el('button', { type: 'submit', className: 'btn primary', textContent: 'Entrar' })]),
      botao('Esqueci o PIN', telaEsqueci, 'discreto')
    ]);
    form.onsubmit = function (ev) { ev.preventDefault(); tentar(); };
    mostrar('Bem-vinda!', [el('div', { className: 'acesso' }, [marca(), form])], null, null, 'Seu espaço de gestão e cuidado integrativo.');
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
    lateral.hidden = false; perfil.hidden = false;
    ultimoToque = Date.now();
    visaoGeral();
    await marcarTabelaConferida();
    sincronizarAgora();
  }

  // Decisão da dona: a tabela de exames está conferida. Todo marcador sem a data de conferência ganha a data
  // (no aparelho e, pela sincronização, na planilha), inclusive os que chegarem da nuvem ou forem importados.
  async function marcarTabelaConferida() {
    var faltam = lista('referencias', function (m) { return !m.conferido_em; });
    var agora = new Date().toISOString();
    for (var i = 0; i < faltam.length; i++) {
      if (!Cofre.aberto()) return;
      await salvarRegistro(Object.assign({}, faltam[i], { conferido_em: agora, atualizado_em: agora }));
    }
  }

  // Formulário com salvamento automático aberto: { salvar() } grava o que falta antes de sair ou bloquear.
  var rascunho = null;
  function salvarPendente() { return rascunho ? rascunho.salvar().catch(function () {}) : Promise.resolve(); }
  async function bloquear() {
    await salvarPendente();
    rascunho = null;
    Cofre.bloquear();
    if (versaoNova) return location.reload();
    estado = novoEstado();
    lateral.hidden = true; perfil.hidden = true; status.hidden = true;
    iniciar();
  }

  async function iniciar() {
    var nome = await Cofre.usuario();
    if (nome) telaPin(nome); else telaPrimeiroAcesso();
  }

  // Tranca sozinho quando fica parado ou em segundo plano.
  var ultimoToque = Date.now(), ocultoDesde = 0;
  ['pointerdown', 'keydown'].forEach(function (t) { document.addEventListener(t, function () { ultimoToque = Date.now(); }, true); });
  setInterval(function () { if (Cofre.aberto() && Date.now() - ultimoToque > BLOQUEIO_PARADO_MS) bloquear(); }, 15000);
  window.addEventListener('pagehide', function () { salvarPendente(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { ocultoDesde = Date.now(); salvarPendente(); return; }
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
      if (l && l.codigo && !r.codigo) r.codigo = l.codigo;  // o código do link existe só neste aparelho
      if (!l || String(r.atualizado_em) > String(l.atualizado_em)) novos.push(r);
      // Campos que só a nuvem preenche (ex.: arquivo já está no Drive) entram mesmo sem versão nova.
      else if (r.arquivo_id && r.arquivo_id !== l.arquivo_id) novos.push(Object.assign({}, l, { arquivo_id: r.arquivo_id, link: r.link }));
    });
    if (!novos.length) return;
    novos.forEach(function (r) { estado.registros.set(r.id, r); });
    await Cofre.gravarDaNuvem(novos);
    if (novos.some(function (r) { return r.entidade === 'referencias' && !r.conferido_em; })) await marcarTabelaConferida();
    if (estado.tela === 'lista' || estado.tela === 'visao' || estado.tela === 'modulo') MODULOS.filter(function (m) { return m.id === estado.modulo; })[0].abrir();
    else if (estado.tela === 'ficha') ficha();
    else if (estado.tela === 'questionario' && ativo(estado.registros.get(estado.questionario))) verQuestionario(estado.registros.get(estado.questionario));
    else if (estado.tela === 'avaliacao' && ativo(estado.registros.get(estado.avaliacao))) verAvaliacao(estado.registros.get(estado.avaliacao));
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
  // Linha de lista no estilo do modelo: título, detalhe e um selo à direita.
  function linhaLista(titulo, detalhe, selo, acao, seloOuro) {
    return el('button', { type: 'button', className: 'appointment', onclick: acao }, [
      el('div', {}, [el('strong', { textContent: titulo }), detalhe ? el('small', { textContent: detalhe }) : null]),
      selo ? el('span', { className: 'status' + (seloOuro ? ' ouro' : ''), textContent: selo }) : null
    ]);
  }
  function semRegistros(texto) { return el('p', { className: 'vazio', textContent: texto }); }

  // Busca de pacientes; tocar numa paciente chama aoEscolher(p).
  function buscaPacientes(aoEscolher) {
    var resultado = el('div');
    var busca = el('input', { type: 'search', placeholder: 'Buscar por nome, CPF ou telefone', value: estado.busca, oninput: filtrar });
    var todos = lista('pacientes').sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); });
    var indice = todos.map(function (p) { return semAcento(p.nome + ' ' + p.cpf + ' ' + p.telefone); });
    function filtrar() {
      estado.busca = busca.value;
      var q = semAcento(busca.value.trim());
      var achados = todos.filter(function (p, i) { return indice[i].indexOf(q) >= 0; });
      var nos = achados.slice(0, MAX_LISTA).map(function (p) {
        return linhaLista(p.nome, [p.telefone, p.profissao].filter(Boolean).join(' • '), null, function () { aoEscolher(p); });
      });
      if (!achados.length) nos = [semRegistros(todos.length ? 'Nenhuma paciente encontrada.' : 'Nenhuma paciente cadastrada ainda.')];
      else if (achados.length > MAX_LISTA) nos.push(semRegistros('Mostrando ' + MAX_LISTA + ' de ' + achados.length + '. Digite mais para filtrar.'));
      resultado.replaceChildren.apply(resultado, nos);
    }
    filtrar();
    return [busca, resultado];
  }

  function inicio() {
    estado.ficha = null; estado.modulo = 'pacientes'; estado.voltarLista = inicio;
    mostrar('Todas as pacientes', buscaPacientes(function (p) { abrir(p.id, 'dados'); }), null, 'lista', 'Pacientes',
      [botao('+ Nova paciente', function () { formulario('pacientes', {}, inicio); }, 'principal')]);
  }

  // Para criar algo a partir de um módulo: primeiro escolhe a paciente.
  function escolherPaciente(titulo, aoEscolher, aoVoltar) {
    mostrar('Escolha a paciente', buscaPacientes(aoEscolher), aoVoltar, 'escolher', titulo);
  }

  function nomeDe(id) { var p = estado.registros.get(id); return p ? p.nome : '(paciente)'; }

  // ---------- visão geral (o conteúdo definitivo será combinado depois) ----------
  function visaoGeral() {
    estado.modulo = 'inicio'; estado.voltarLista = visaoGeral; estado.voltarDetalhe = visaoGeral;
    var h = hoje(), mes = h.slice(0, 7);
    var pacientes = lista('pacientes'), avaliacoes = lista('avaliacoes'), planos = lista('planos'), termos = lista('termos');
    function indicador(rotulo, valor, detalhe) {
      return el('div', { className: 'card' }, [
        el('div', { className: 'stat-label', textContent: rotulo }),
        el('div', { className: 'stat-value', textContent: String(valor).padStart(2, '0') }),
        el('div', { className: 'stat-detail', textContent: detalhe })]);
    }
    var andamento = planos.filter(function (r) { return r.status === 'Em andamento'; });
    var retornos = avaliacoes.filter(function (r) { return r.retorno && r.retorno >= h; })
      .sort(function (a, b) { return String(a.retorno).localeCompare(String(b.retorno)); });
    var semPdf = termos.filter(function (t) { return !t.arquivo_id; });

    var proximos = el('section', { className: 'card' }, [el('h3', { className: 'module-title', textContent: 'Próximos retornos' })]);
    retornos.slice(0, 5).forEach(function (r) {
      proximos.append(linhaLista(nomeDe(r.paciente_id), (r.retorno === h ? 'Hoje' : dataBR(r.retorno)) + ' • ' + (r.tipo || 'Avaliação'),
        r.retorno === h ? 'Hoje' : 'Agendado', function () { estado.ficha = r.paciente_id; verAvaliacao(r); }, r.retorno === h));
    });
    if (!retornos.length) proximos.append(semRegistros('Nenhum retorno marcado. A data de retorno vem da avaliação.'));

    var acompanhar = el('section', { className: 'card' }, [
      el('h3', { className: 'module-title', textContent: 'Acompanhamentos' }),
      linhaLista('Questionários respondidos', 'Ainda não importados na avaliação', String(lista('questionarios', function (q) { return q.respondido_em && !q.avaliacao_id; }).length).padStart(2, '0'),
        function () { estado.filtroQ = { situacao: 'Respondido' }; moduloQuestionarios(); }, lista('questionarios', function (q) { return q.respondido_em && !q.avaliacao_id; }).length > 0),
      linhaLista('Questionários aguardando resposta', 'Links enviados às pacientes', String(lista('questionarios', function (q) { return situacaoQ(q) === 'Aguardando resposta'; }).length).padStart(2, '0'),
        function () { estado.filtroQ = { situacao: 'Aguardando resposta' }; moduloQuestionarios(); }),
      linhaLista('Avaliações em aberto', 'Retome para concluir', String(avaliacoes.filter(emAberto).length).padStart(2, '0'),
        function () { estado.filtroAval = { tipo: '', de: '', ate: '', aberto: true }; moduloAvaliacoes(); }, avaliacoes.some(emAberto)),
      linhaLista('Planos em andamento', 'Tratamentos ativos', String(andamento.length).padStart(2, '0'), function () { moduloPlanos(); }),
      linhaLista('Retornos marcados', 'Pacientes para reavaliação', String(retornos.length).padStart(2, '0'), function () { moduloAvaliacoes(); }),
      linhaLista('Termos aguardando envio', 'PDF ainda não gerado na nuvem', String(semPdf.length).padStart(2, '0'), function () { moduloTermos(); }, semPdf.length > 0)
    ]);

    function atalho(icone, texto, acao) {
      return el('button', { type: 'button', className: 'shortcut', onclick: acao }, [el('span', { textContent: icone }), el('p', { textContent: texto })]);
    }
    var atalhos = el('section', { className: 'card' }, [
      el('h3', { className: 'module-title', textContent: 'Acessos rápidos' }),
      el('div', { className: 'shortcuts' }, [
        atalho('＋', 'Nova avaliação', novaAvaliacao),
        atalho('♙', 'Nova paciente', function () { formulario('pacientes', {}, visaoGeral); }),
        atalho('▤', 'Novo plano', novoPlano),
        atalho('▥', 'Novo termo', novoTermo)
      ])
    ]);

    mostrar('Bem-vinda!', [
      el('h2', { className: 'section-title', textContent: 'Visão geral' }),
      el('div', { className: 'stats' }, [
        indicador('Pacientes', pacientes.length, 'Cadastradas'),
        indicador('Avaliações no mês', avaliacoes.filter(function (r) { return String(r.data).slice(0, 7) === mes; }).length, 'Consultas e reavaliações'),
        indicador('Planos em andamento', andamento.length, 'Tratamentos ativos'),
        indicador('Termos assinados', termos.length, 'Documentos')
      ]),
      el('div', { className: 'dashboard-grid' }, [proximos, acompanhar]),
      atalhos
    ], null, 'visao', 'Seu espaço de gestão e cuidado integrativo.');
  }

  function novaAvaliacao() {
    var volta = estado.voltarLista;
    escolherPaciente('Nova avaliação', function (p) {
      estado.ficha = p.id;
      formulario('avaliacoes', { paciente_id: p.id }, volta);
    }, volta);
  }
  function novoPlano() {
    var volta = estado.voltarLista;
    escolherPaciente('Novo plano de tratamento', function (p) {
      estado.ficha = p.id;
      formulario('planos', { paciente_id: p.id }, volta);
    }, volta);
  }
  function novoTermo() {
    var volta = estado.voltarLista;
    escolherPaciente('Novo termo', function (p) { abrir(p.id, 'termos'); }, volta);
  }

  // ---------- módulos ----------
  function listaGeral(entidade) {
    return lista(entidade).sort(maisRecentes);
  }
  // Filtro por tipo (Todas / Consulta / Reavaliação) e período; fica guardado enquanto o app está aberto.
  function moduloAvaliacoes() {
    estado.modulo = 'avaliacoes'; estado.voltarLista = moduloAvaliacoes; estado.voltarDetalhe = moduloAvaliacoes;
    var f = estado.filtroAval || (estado.filtroAval = { tipo: '', de: '', ate: '' });
    var todos = listaGeral('avaliacoes');
    var resultado = el('div'), contagem = el('small', { className: 'contagem' });
    var tipos = el('div', { className: 'abas filtro-tipos' }, [['', 'Todas'], ['Consulta', 'Consultas'], ['Reavaliação', 'Reavaliações'], ['Outros', 'Outros']].map(function (t) {
      return botao(t[1], function () { f.tipo = t[0]; marcar(); filtrar(); });
    }));
    var de = el('input', { type: 'date', value: f.de, onchange: function () { f.de = de.value; filtrar(); } });
    var ate = el('input', { type: 'date', value: f.ate, onchange: function () { f.ate = ate.value; filtrar(); } });
    function periodo(rotulo, dias) {
      return botao(rotulo, function () {
        var d = new Date(); d.setDate(d.getDate() - dias);
        f.de = de.value = dias === 'mes' ? hoje().slice(0, 8) + '01' : d.toLocaleDateString('en-CA'); f.ate = ate.value = ''; filtrar();
      });
    }
    var abertas = botao('Só em aberto', function () { f.aberto = !f.aberto; marcar(); filtrar(); });
    var limpar = botao('Limpar filtros', function () { f.tipo = f.de = f.ate = ''; f.aberto = false; de.value = ate.value = ''; marcar(); filtrar(); }, 'discreto');
    function marcar() {
      [].forEach.call(tipos.children, function (b, i) { b.setAttribute('aria-selected', String(['', 'Consulta', 'Reavaliação', 'Outros'][i] === f.tipo)); });
      abertas.classList.toggle('primary', !!f.aberto);
    }
    function filtrar() {
      var achados = todos.filter(function (r) {
        var d = String(r.data || '');
        return (!f.tipo || r.tipo === f.tipo) && (!f.de || d >= f.de) && (!f.ate || d <= f.ate) && (!f.aberto || emAberto(r));
      });
      contagem.textContent = achados.length + (achados.length === 1 ? ' avaliação' : ' avaliações');
      limpar.hidden = !(f.tipo || f.de || f.ate || f.aberto);
      var nos = achados.slice(0, MAX_LISTA).map(function (r) { return cartaoAtendimento(r, true); });
      if (!achados.length) nos = [semRegistros(todos.length ? 'Nenhuma avaliação com esses filtros.' : 'Nenhuma avaliação ainda.')];
      resultado.replaceChildren.apply(resultado, nos);
    }
    marcar(); filtrar();
    mostrar('Consultas e reavaliações', [
      el('div', { className: 'filtros' }, [
        tipos,
        el('div', { className: 'filtro-datas' }, [
          el('label', {}, [el('span', { textContent: 'De' }), de]),
          el('label', {}, [el('span', { textContent: 'Até' }), ate]),
          el('div', { className: 'filtro-atalhos' }, [periodo('Últimos 30 dias', 30), periodo('Este mês', 'mes'), abertas, limpar])
        ]),
        contagem
      ]),
      resultado
    ], null, 'modulo', 'Avaliações', [botao('+ Nova avaliação', novaAvaliacao, 'principal')]);
  }
  function moduloPlanos() {
    estado.modulo = 'planos'; estado.voltarLista = moduloPlanos; estado.voltarDetalhe = moduloPlanos;
    var itens = listaGeral('planos');
    mostrar('Todos os planos', itens.length ? itens.slice(0, MAX_LISTA).map(function (r) { return cartaoAtendimento(r, true); })
      : [semRegistros('Nenhum plano ainda.')], null, 'modulo', 'Planos de tratamento', [botao('+ Novo plano', novoPlano, 'principal')]);
  }
  function moduloTermos() {
    estado.modulo = 'termos'; estado.voltarLista = moduloTermos; estado.voltarDetalhe = moduloTermos;
    var modelos = lista('modelos').sort(porTitulo);
    var assinados = listaGeral('termos');
    var nos = [
      el('h3', { className: 'module-title', textContent: 'Modelos de termos' }),
      el('p', { className: 'ajuda', textContent: 'O texto dos termos deve ser revisado por quem responde por eles. ' +
        'Use {{nome}}, {{cpf}} e {{data}}: são preenchidos na hora da assinatura. Mudar um modelo não altera termos já assinados.' }),
    ];
    if (!modelos.length) nos.push(semRegistros('Nenhum modelo cadastrado.'));
    modelos.forEach(function (m) { nos.push(linhaLista(m.titulo, 'Modelo', null, function () { editarModelo(m); })); });
    nos.push(el('h3', { className: 'module-title', textContent: 'Termos assinados' }));
    if (!assinados.length) nos.push(semRegistros('Nenhum termo assinado ainda.'));
    assinados.slice(0, MAX_LISTA).forEach(function (t) { nos.push(cartaoAtendimento(t, true)); });
    mostrar('Modelos e termos assinados', nos, null, 'modulo', 'Termos',
      [botao('Assinar termo', novoTermo), botao('+ Novo modelo', function () { editarModelo({}); }, 'principal')]);
  }

  // ---------- excluir e lixeira ----------
  var NOME_ENTIDADE = { pacientes: 'Paciente', avaliacoes: 'Avaliação', planos: 'Plano de tratamento', fotos: 'Foto', modelos: 'Modelo de termo', questionarios: 'Questionário', referencias: 'Marcador de exame', exames: 'Comparativo de exames' };
  async function excluir(reg, pergunta, depois) {
    if (!confirm(pergunta + '\n\nO registro vai para a Lixeira e pode ser restaurado.')) return false;
    var agora = new Date().toISOString();
    if (!await salvarRegistro(Object.assign({}, reg, { excluido_em: agora, atualizado_em: agora }))) return false;
    avisar('Movido para a Lixeira.');
    if (depois) depois();
    return true;
  }
  function descricaoExcluido(r) {
    var dono = r.paciente_id ? ' • ' + nomeDe(r.paciente_id) : '';
    if (r.entidade === 'pacientes') return r.nome;
    if (r.entidade === 'modelos') return r.titulo;
    if (r.entidade === 'questionarios') return r.titulo + dono;
    if (r.entidade === 'exames') return 'Exames de ' + dataBR(r.data) + dono;
    if (r.entidade === 'referencias') return r.marcador + (r.grupo ? ' (' + r.grupo + ')' : '');
    if (r.entidade === 'avaliacoes') return (r.tipo || 'Avaliação') + ' — ' + dataBR(r.data) + dono;
    return dataBR(r.data) + dono;
  }
  function moduloLixeira() {
    estado.modulo = 'lixeira'; estado.voltarLista = moduloLixeira; estado.voltarDetalhe = moduloLixeira;
    var itens = [];
    estado.registros.forEach(function (r) { if (r.excluido_em && NOME_ENTIDADE[r.entidade]) itens.push(r); });
    itens.sort(function (a, b) { return String(b.excluido_em).localeCompare(String(a.excluido_em)); });
    var nos = [el('p', { className: 'ajuda', textContent: 'Toque num item para restaurar. Ao restaurar uma paciente, as avaliações, planos e fotos dela voltam junto.' })];
    if (!itens.length) nos.push(semRegistros('A Lixeira está vazia.'));
    itens.slice(0, MAX_LISTA).forEach(function (r) {
      nos.push(linhaLista(NOME_ENTIDADE[r.entidade] + ': ' + descricaoExcluido(r), 'Excluído em ' + new Date(r.excluido_em).toLocaleDateString('pt-BR'), 'Restaurar', async function () {
        if (!confirm('Restaurar ' + NOME_ENTIDADE[r.entidade].toLowerCase() + ' "' + descricaoExcluido(r) + '"?')) return;
        var reg = Object.assign({}, r, { excluido_em: '', atualizado_em: new Date().toISOString() });
        if (await salvarRegistro(reg)) { avisar('Restaurado.'); moduloLixeira(); }
      }, true));
    });
    mostrar('Itens excluídos', nos, null, 'modulo', 'Lixeira');
  }

  // ---------- questionários (a paciente responde pelo link q.html#c=código) ----------
  // O código do link fica só neste aparelho (campo local "codigo"); a nuvem guarda o hash dele.
  var VALIDADE_Q_DIAS = 7;
  function situacaoQ(r) { return r.respondido_em ? 'Respondido' : (r.validade && r.validade < hoje() ? 'Vencido' : 'Aguardando resposta'); }
  function linkQ(r) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'q.html#c=' + r.codigo; }
  function hexDe(bytes) { return Array.from(new Uint8Array(bytes), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  async function novoLink(reg) {
    reg.codigo = hexDe(crypto.getRandomValues(new Uint8Array(16)));
    reg.codigo_hash = hexDe(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(reg.codigo)));
    reg.validade = somarDias(hoje(), VALIDADE_Q_DIAS);
    reg.enviado_em = reg.atualizado_em = new Date().toISOString();
    return reg;
  }
  async function criarEnvio(p, modelo) {
    var agora = new Date().toISOString();
    var reg = await novoLink({ id: crypto.randomUUID(), entidade: 'questionarios', paciente_id: p.id, modelo_id: modelo.id,
      titulo: modelo.titulo, data: hoje(), perguntas: JSON.stringify(modelo.perguntas), criado_em: agora });
    if (!await salvarRegistro(reg)) return;
    estado.ficha = p.id;
    sincronizarAgora();
    verQuestionario(reg);
  }
  function escolherModeloQ(aoEscolher, aoVoltar) {
    mostrar('Escolha o questionário', QUESTIONARIOS.map(function (m) {
      return linhaLista(m.titulo, m.perguntas.length + ' perguntas', null, function () { aoEscolher(m); });
    }), aoVoltar, 'escolher', 'Enviar questionário');
  }
  function novoQuestionario() {
    var volta = estado.voltarLista;
    escolherModeloQ(function (m) { escolherPaciente('Enviar: ' + m.titulo, function (p) { criarEnvio(p, m); }, volta); }, volta);
  }

  function moduloQuestionarios() {
    estado.modulo = 'questionarios'; estado.voltarLista = moduloQuestionarios; estado.voltarDetalhe = moduloQuestionarios;
    var f = estado.filtroQ || (estado.filtroQ = { situacao: '' });
    var todos = lista('questionarios').sort(maisRecentes);
    var resultado = el('div');
    var opcoes = [['', 'Todos'], ['Aguardando resposta', 'Aguardando'], ['Respondido', 'Respondidos'], ['Vencido', 'Vencidos']];
    var chips = el('div', { className: 'abas' }, opcoes.map(function (o) { return botao(o[1], function () { f.situacao = o[0]; desenhar(); }); }));
    function desenhar() {
      [].forEach.call(chips.children, function (b, i) { b.setAttribute('aria-selected', String(opcoes[i][0] === f.situacao)); });
      var achados = todos.filter(function (r) { return !f.situacao || situacaoQ(r) === f.situacao; });
      var nos = achados.slice(0, MAX_LISTA).map(function (r) { return cartaoAtendimento(r, true); });
      resultado.replaceChildren.apply(resultado, nos.length ? nos : [semRegistros(todos.length ? 'Nenhum questionário nessa situação.' : 'Nenhum questionário enviado ainda.')]);
    }
    desenhar();
    mostrar('Questionários enviados', [el('div', { className: 'filtros' }, [chips]), resultado], null, 'modulo', 'Questionários',
      [botao('+ Enviar questionário', novoQuestionario, 'principal')]);
  }

  // Respostas no formato pergunta → resposta; fotos enviadas pela paciente em miniatura.
  function respostasQ(r, alvo, voltarFoto) {
    var perguntas = [], respostas = {};
    try { perguntas = JSON.parse(r.perguntas || '[]'); respostas = JSON.parse(r.respostas || '{}'); } catch (e) { /* registro antigo */ }
    var fotos = lista('fotos', function (f) { return f.questionario_id === r.id; });
    alvo.append(el('div', { className: 'respostas-q' }, perguntas.map(function (pg) {
      var corpo;
      if (pg.tipo === 'fotos') {
        corpo = fotos.length ? el('div', { className: 'grade' }, fotos.map(function (fo) {
          var img = el('img', { alt: 'Foto enviada pela paciente' });
          miniatura(fo).then(function (b) { if (b) img.src = urlDe(b); }).catch(function () {});
          return el('button', { type: 'button', className: 'foto', onclick: function () { verFoto(fo, voltarFoto); } }, [img]);
        })) : el('div', { className: 'valor vazio-campo', textContent: 'Nenhuma foto enviada' });
      } else {
        var v = respostas[pg.id];
        v = Array.isArray(v) ? v.join(', ') : v;
        corpo = el('div', { className: 'valor' + (v ? '' : ' vazio-campo'), textContent: v || '—' });
      }
      return el('div', { className: 'field' }, [el('label', { textContent: pg.texto }), corpo]);
    })));
  }

  function verQuestionario(r) {
    r = estado.registros.get(r.id) || r;
    estado.questionario = r.id;
    var p = estado.registros.get(r.paciente_id) || {};
    var sit = situacaoQ(r);
    var corpo = el('div');
    var detalhe = sit === 'Respondido' ? 'Respondido em ' + new Date(r.respondido_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
      : sit === 'Vencido' ? 'O link venceu em ' + dataBR(r.validade) + ' sem resposta.' : 'Link válido até ' + dataBR(r.validade) + '.';
    corpo.append(el('div', { className: 'situacao-q' }, [el('span', { className: 'status' + (sit === 'Respondido' ? '' : ' ouro'), textContent: sit }), el('span', { textContent: detalhe })]));
    var topo = [];
    if (!r.respondido_em) {
      if (sit === 'Vencido' || !r.codigo) {
        corpo.append(el('p', { className: 'ajuda', textContent: sit === 'Vencido' ? 'Gere um novo link para enviar de novo.'
          : 'Este link foi criado em outro aparelho. Gere um novo link para enviar daqui (o anterior deixa de funcionar).' }));
        topo.push(botao('Gerar novo link', async function () {
          var n = await novoLink(Object.assign({}, r));
          if (await salvarRegistro(n)) { sincronizarAgora(); verQuestionario(n); }
        }, 'principal'));
      } else {
        var link = linkQ(r), nome = String(p.nome || '').split(' ')[0];
        var msg = 'Olá' + (nome ? ', ' + nome : '') + '! Aqui é a Kauany Bellucco. Para preparar seu atendimento, responda este questionário ' +
          '(leva poucos minutos): ' + link + '\nO link vale até ' + dataBR(r.validade) + '.';
        var fone = String(p.telefone || '').replace(/\D/g, '');
        if (fone.length === 10 || fone.length === 11) fone = '55' + fone;
        var email = String(p.email || '').trim();
        var aviso = el('p', { className: 'ajuda' });
        Cofre.lerFila().then(function (fila) {
          if (fila.some(function (x) { return x.id === r.id; })) aviso.textContent = '⏳ O link só funciona depois que o app enviar este questionário para a nuvem (precisa de internet).';
        }).catch(function () {});
        corpo.append(
          el('h3', { className: 'module-title', textContent: 'Enviar para ' + (p.nome || 'a paciente') }),
          el('div', { className: 'linha' }, [
            el('a', { className: 'btn primary', href: 'https://wa.me/' + fone + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', textContent: 'Enviar pelo WhatsApp' }),
            email ? el('a', { className: 'btn', href: 'mailto:' + email.replace(/[\s?&]/g, '') + '?subject=' + encodeURIComponent(r.titulo) + '&body=' + encodeURIComponent(msg), textContent: 'Enviar por e-mail' }) : null,
            botao('Copiar link', function () {
              navigator.clipboard.writeText(link).then(function () { avisar('Link copiado.'); }, function () { avisar('Não consegui copiar. Use o WhatsApp ou o e-mail.'); });
            })
          ]),
          aviso);
        if (!fone) corpo.append(el('p', { className: 'ajuda', textContent: 'Sem telefone no cadastro: o WhatsApp vai pedir para escolher o contato.' }));
      }
    } else {
      var av = r.avaliacao_id && estado.registros.get(r.avaliacao_id);
      if (ativo(av)) {
        corpo.append(el('div', { className: 'alerta-aberto' }, [linhaLista('Importado na avaliação de ' + dataBR(av.data), (av.tipo || 'Avaliação') + ' — toque para abrir', 'Importado', function () { verAvaliacao(av); })]));
      } else {
        topo.push(botao('Importar na avaliação', function () { importarQ(r); }, 'principal'));
      }
      corpo.append(el('h3', { className: 'module-title', textContent: 'Respostas' }));
      respostasQ(r, corpo, function () { verQuestionario(r); });
    }
    corpo.append(el('div', { className: 'linha zona-excluir' }, [botao(r.respondido_em ? 'Excluir questionário' : 'Cancelar envio', function () {
      excluir(r, r.respondido_em ? 'Excluir este questionário respondido?' : 'Cancelar este envio? O link deixa de funcionar.', estado.voltarDetalhe || ficha);
    }, 'perigo')]));
    mostrar(r.titulo, [corpo], estado.voltarDetalhe || ficha, 'questionario', p.nome || '', topo);
  }

  // Importar: liga o questionário a uma avaliação da paciente (as respostas e fotos aparecem dentro dela).
  function importarQ(r) {
    var avs = lista('avaliacoes', function (a) { return a.paciente_id === r.paciente_id; }).sort(maisRecentes);
    async function ligar(av) {
      var n = Object.assign({}, estado.registros.get(r.id) || r, { avaliacao_id: av.id, atualizado_em: new Date().toISOString() });
      if (!await salvarRegistro(n)) return;
      avisar('Importado na avaliação.');
      estado.ficha = r.paciente_id;
      verAvaliacao(av);
    }
    var nos = [linhaLista('+ Nova avaliação', 'Cria uma avaliação de hoje (em aberto) com este questionário', null, async function () {
      var agora = new Date().toISOString();
      var av = { id: crypto.randomUUID(), entidade: 'avaliacoes', paciente_id: r.paciente_id, tipo: 'Consulta', data: hoje(),
        situacao: 'Em aberto', criado_em: agora, atualizado_em: agora };
      if (await salvarRegistro(av)) ligar(av);
    })];
    avs.forEach(function (av) { nos.push(linhaLista(dataBR(av.data) + ' • ' + (av.tipo || 'Avaliação'), String(av.anotacoes || '').slice(0, 100), emAberto(av) ? 'Em aberto' : 'Concluída', function () { ligar(av); }, emAberto(av))); });
    mostrar('Importar em qual avaliação?', nos, function () { verQuestionario(r); }, 'escolher', nomeDe(r.paciente_id));
  }

  // ---------- tabela de referência de exames ----------
  // A leitura das faixas é feita por regras fixas (faixas.js), sem IA. Cada marcador tem situação:
  // "Precisa de ajuste" (linha não entendida), "A conferir" (ainda não conferido pela profissional) ou "Conferido".
  function porOrdem(a, b) { return (parseFloat(a.ordem) || 0) - (parseFloat(b.ordem) || 0) || String(a.marcador).localeCompare(String(b.marcador), 'pt-BR'); }
  // A tabela é da profissional e foi conferida por ela (decisão de 09/12/2026): todo marcador é "Conferido".
  // O que a verificação automática encontrar vira só um asterisco; a explicação vai nas considerações do exame.
  function situacaoRef() { return 'Conferido'; }
  function temObservacao(m, todos) { return Faixas.checar(m, todos).length > 0; }
  function nomeComAsterisco(m, todos) { return m.marcador + (temObservacao(m, todos) ? ' *' : ''); }
  function resumoRef(m) {
    var r = Faixas.linhas(m.referencia).join(' / '), i = Faixas.linhas(m.ideal).join(' / ');
    return (r ? 'Ref.: ' + r : '') + (r && i ? '  •  ' : '') + (i ? 'Ideal: ' + i : '') || 'Sem valores';
  }

  function moduloReferencias() {
    estado.modulo = 'referencias'; estado.voltarLista = moduloReferencias;
    var f = estado.filtroRef || (estado.filtroRef = { situacao: '', busca: '' });
    var todos = lista('referencias').sort(porOrdem);
    var obs = new Set(todos.filter(function (m) { return temObservacao(m, todos); }).map(function (m) { return m.id; }));
    var opcoes = [['', 'Todos (' + todos.length + ')'], ['obs', 'Com asterisco * (' + obs.size + ')']];
    var chips = el('div', { className: 'abas' }, opcoes.map(function (o) { return botao(o[1], function () { f.situacao = o[0]; desenhar(); }); }));
    var busca = el('input', { type: 'search', placeholder: 'Buscar marcador (ex.: ferritina)', value: f.busca, oninput: function () { f.busca = busca.value; desenhar(); } });
    var resultado = el('div');
    function desenhar() {
      [].forEach.call(chips.children, function (b, i) { b.setAttribute('aria-selected', String(opcoes[i][0] === f.situacao)); });
      var q = semAcento(f.busca.trim());
      var achados = todos.filter(function (m) { return (f.situacao !== 'obs' || obs.has(m.id)) && (!q || semAcento(m.marcador + ' ' + m.grupo).indexOf(q) >= 0); });
      var nos = [], grupo = null;
      achados.forEach(function (m) {
        if (m.grupo !== grupo) { grupo = m.grupo; nos.push(el('h3', { className: 'module-title', textContent: grupo || 'Sem grupo' })); }
        nos.push(linhaLista(m.marcador + (obs.has(m.id) ? ' *' : ''), resumoRef(m), 'Conferido', function () { verMarcador(m); }));
      });
      if (!nos.length) nos.push(semRegistros(todos.length ? 'Nenhum marcador encontrado.' : 'Nenhum marcador cadastrado. Use "Importar tabela" ou "+ Novo marcador".'));
      resultado.replaceChildren.apply(resultado, nos);
    }
    desenhar();
    var arquivo = el('input', { type: 'file', accept: '.csv,text/csv', className: 'escondido' });
    arquivo.onchange = function () { var a = arquivo.files[0]; arquivo.value = ''; if (a) importarReferencias(a, todos); };
    mostrar('Tabela de referência de exames', [
      el('p', { className: 'ajuda', textContent: 'Tabela conferida: todos os marcadores valem como estão. O sistema lê cada faixa por regras fixas (sem IA). ' +
        '* = a verificação automática deixou uma observação (abra o marcador para ver); explique o que for preciso nas considerações do exame.' }),
      el('div', { className: 'filtros' }, [chips, busca]), resultado, arquivo
    ], null, 'modulo', 'Tabela de exames',
      [botao('Importar tabela (CSV)', function () { arquivo.click(); }), botao('+ Novo marcador', function () { verMarcador({}); }, 'principal')]);
  }

  // Planilha CSV com as colunas grupo; marcador; referencia; ideal; nota (unidade e conferido são opcionais).
  // Várias faixas na mesma célula: separe com " | ". Marcador que já existe (mesmo grupo e nome) é ATUALIZADO com os
  // valores do arquivo; suas considerações e os nomes ensinados (apelidos) ficam como estão.
  // Coluna conferido = "sim": o marcador entra como conferido.
  async function importarReferencias(arquivo, todos) {
    var linhasCsv;
    try { linhasCsv = Faixas.lerCSV(await arquivo.text()); } catch (e) { return avisar('Não consegui ler o arquivo.'); }
    if (!linhasCsv.length || !('marcador' in linhasCsv[0])) return avisar('O arquivo precisa ter a coluna "marcador" na primeira linha.');
    var chave = function (g, m) { return semAcento(g) + '|' + semAcento(m).trim(); };
    var porChave = new Map(todos.map(function (m) { return [chave(m.grupo, m.marcador), m]; }));
    var novos = [], mudados = [], iguais = 0, conferidos = 0;
    linhasCsv.forEach(function (l) {
      if (!l.marcador) return;
      var dados = { grupo: l.grupo || '', marcador: l.marcador, referencia: Faixas.linhas(l.referencia).join('\n'),
        ideal: Faixas.linhas(l.ideal).join('\n'), nota: l.nota || '' };
      if ('unidade' in l) dados.unidade = l.unidade || '';
      var conf = /^(sim|s|x|1|true|ok)$/i.test(String(l.conferido || '').trim());
      if (conf) conferidos++;
      var ex = porChave.get(chave(dados.grupo, dados.marcador));
      if (!ex) return novos.push({ dados: dados, conf: conf });
      var mudouValor = ['referencia', 'ideal', 'unidade'].some(function (k) { return k in dados && (ex[k] || '') !== dados[k]; });
      var mudou = mudouValor || Object.keys(dados).some(function (k) { return (ex[k] || '') !== dados[k]; }) || !ex.conferido_em;
      if (mudou) mudados.push({ ex: ex, dados: dados, conf: conf, mudouValor: mudouValor }); else iguais++;
    });
    if (!novos.length && !mudados.length) return avisar('Sua tabela já está igual ao arquivo (' + iguais + ' marcadores).');
    var msg = [];
    if (novos.length) msg.push('• ' + novos.length + ' marcadores novos');
    if (mudados.length) msg.push('• ' + mudados.length + ' marcadores atualizados com os valores do arquivo (suas considerações e os nomes ensinados continuam)');
    if (iguais) msg.push('• ' + iguais + ' já estavam iguais');
    if (!confirm('Importar a tabela?\n\n' + msg.join('\n') + '\n\n' + 'Todos entram como "Conferido".')) return;
    var base = todos.reduce(function (mx, m) { return Math.max(mx, parseFloat(m.ordem) || 0); }, 0);
    var total = novos.length + mudados.length, feitos = 0;
    for (var i = 0; i < novos.length; i++) {
      var agora = new Date().toISOString();
      var reg = Object.assign({ id: crypto.randomUUID(), entidade: 'referencias', unidade: '', texto_abaixo: '', texto_ideal: '', texto_acima: '',
        apelidos: '', ordem: String(base + i + 1), criado_em: agora }, novos[i].dados, { conferido_em: agora, atualizado_em: agora });
      if (!await salvarRegistro(reg)) return;
      if (++feitos % 20 === 0) avisar('Importando... ' + feitos + ' de ' + total);
    }
    for (var j = 0; j < mudados.length; j++) {
      var x = mudados[j], quando = new Date().toISOString();
      var conferido = x.ex.conferido_em || quando;
      if (!await salvarRegistro(Object.assign({}, x.ex, x.dados, { conferido_em: conferido, atualizado_em: quando }))) return;
      if (++feitos % 20 === 0) avisar('Importando... ' + feitos + ' de ' + total);
    }
    avisar('Tabela importada: ' + msg.join(' ').replace(/•/g, '').trim());
    moduloReferencias();
  }

  function verMarcador(m) {
    var todos = lista('referencias');
    var grupos = Array.from(new Set(todos.map(function (x) { return x.grupo; }).filter(Boolean)));
    var e = {};
    function entrada(id, rotulo, tipo, extra) {
      e[id] = el(tipo === 'textarea' ? 'textarea' : 'input', Object.assign({ id: 'r_' + id, value: m[id] || '' }, tipo === 'textarea' ? { rows: 3 } : { type: 'text' }, extra || {}));
      return el('div', { className: 'field' + (tipo === 'textarea' ? ' full' : '') }, [el('label', { textContent: rotulo, htmlFor: 'r_' + id }), e[id]]);
    }
    var listaGrupos = el('datalist', { id: 'r_grupos' }, grupos.map(function (g) { return el('option', { value: g }); }));
    var form = el('div', {}, [
      blocoSecao({ nome: 'Marcador' }, [
        entrada('marcador', 'Marcador *', 'text'), entrada('grupo', 'Grupo', 'text'), listaGrupos,
        entrada('unidade', 'Unidade da comparação', 'text', { placeholder: 'automática' }),
        el('p', { className: 'ajuda field full', textContent: 'Uma faixa por linha. Exemplos: "70 a 110 mg/dL", "<5", ">3,9", "2,5 ou +", "=6", ' +
          '"H: 13-17 g/dL" e "M: 12-15,5 g/dL", "0,1-0,7 = baixo risco". O que estiver entre parênteses vira observação. ' +
          'Uma linha só com texto fica como observação (sem comparação).' }),
        entrada('referencia', 'Valor de referência', 'textarea'), entrada('ideal', 'Valor ideal', 'textarea')
      ]),
      blocoSecao({ nome: 'Suas considerações' }, [
        el('p', { className: 'ajuda field full', textContent: 'Textos prontos que acompanham o resultado da paciente (você pode ajustar em cada caso).' }),
        entrada('texto_abaixo', 'Quando estiver abaixo', 'textarea'), entrada('texto_ideal', 'Quando estiver no ideal', 'textarea'),
        entrada('texto_acima', 'Quando estiver acima', 'textarea'), entrada('nota', 'Observações sobre o marcador', 'textarea')
      ])
    ]);
    var painel = el('div', { className: 'painel-material painel-ref' });
    var sexo = 'M', teste = el('input', { type: 'text', inputMode: 'decimal', placeholder: 'Ex.: 85', id: 'r_teste' });
    var atual = function () { var r = Object.assign({}, m); Object.keys(e).forEach(function (k) { r[k] = e[k].value.trim(); }); return r; };
    var t;
    function desenharPainel() {
      var r = atual(), u = Faixas.unidadeDe(r);
      e.unidade.placeholder = u ? 'automática: ' + u : 'automática';
      var nos = [el('div', { className: 'painel-titulo', textContent: 'Como o sistema entendeu' })];
      [['Referência', r.referencia], ['Ideal', r.ideal]].forEach(function (par) {
        var lido = Faixas.ler(par[1]);
        var itens = lido.faixas.map(function (f) { return el('li', { className: f.invertida ? 'ref-erro' : 'ref-ok', textContent: (f.invertida ? '⚠ ' : '✓ ') + Faixas.explicar(f) }); })
          .concat(lido.erros.map(function (l) { return el('li', { className: 'ref-erro', textContent: '⚠ Não entendi: "' + l + '"' }); }))
          .concat(lido.infos.map(function (l) { return el('li', { className: 'ref-info', textContent: 'ℹ Observação (sem comparação): "' + l + '"' }); }));
        nos.push(el('div', { className: 'ref-bloco' }, [el('strong', { textContent: par[0] }), itens.length ? el('ul', { className: 'ref-lista' }, itens) : el('p', { className: 'vazio', textContent: 'vazio' })]));
      });
      var ch = Faixas.checar(r, todos);
      nos.push(el('div', { className: 'ref-bloco' }, [el('strong', { textContent: 'Checagens automáticas' }),
        ch.length ? el('ul', { className: 'ref-lista' }, ch.map(function (x) { return el('li', { className: x.nivel === 'erro' ? 'ref-erro' : 'ref-aviso', textContent: (x.nivel === 'erro' ? '⚠ ' : '! ') + x.texto }); }))
          : el('p', { className: 'ref-ok', textContent: '✓ Nenhum problema encontrado.' })]));
      var sexoChips = el('div', { className: 'retorno-atalhos' }, [['M', 'Mulher'], ['H', 'Homem']].map(function (s) {
        return el('button', { type: 'button', className: 'chip' + (sexo === s[0] ? ' ativo' : ''), textContent: s[1], onclick: function () { sexo = s[0]; desenharPainel(); } });
      }));
      var saida = el('div', { className: 'ref-teste-saida' });
      function testar() {
        var v = parseFloat(teste.value.replace(',', '.'));
        if (isNaN(v)) return saida.replaceChildren(el('p', { className: 'ajuda', textContent: 'Digite um valor para ver o resultado.' }));
        saida.replaceChildren(resultadoRef(r, v, sexo));
      }
      teste.oninput = testar;
      var ex = Faixas.exemplos(r);
      nos.push(el('div', { className: 'ref-bloco' }, [el('strong', { textContent: 'Testar com um valor' }), sexoChips,
        el('div', { className: 'linha' }, [teste, u ? el('span', { className: 'ajuda', textContent: u }) : null]), saida,
        ex.length ? el('details', { className: 'ref-exemplos' }, [el('summary', { textContent: 'Exemplos automáticos (' + (sexo === 'H' ? 'homem' : 'mulher') + ')' }),
          el('table', {}, [el('tbody', {}, ex.map(function (v) {
            var a = Faixas.avaliar(r, v, sexo);
            return el('tr', {}, [el('td', { textContent: Faixas.fmt(v) + (u ? ' ' + u : '') }), el('td', {}, [el('span', { className: 'tom tom-' + a.tom, textContent: a.resumo })])]);
          }))])]) : null]));
      testar();
      painel.replaceChildren.apply(painel, nos);
    }
    e.grupo.setAttribute('list', 'r_grupos');
    form.addEventListener('input', function (ev) { if (ev.target === teste) return; clearTimeout(t); t = setTimeout(desenharPainel, 200); });
    desenharPainel();

    async function salvar() {
      var r = atual();
      if (!r.marcador) return avisar('Preencha o nome do marcador.');
      var agora = new Date().toISOString();
      r.conferido_em = m.conferido_em || agora;
      r.atualizado_em = agora;
      if (!r.id) { r.id = crypto.randomUUID(); r.entidade = 'referencias'; r.criado_em = agora; r.ordem = String(todos.reduce(function (mx, x) { return Math.max(mx, parseFloat(x.ordem) || 0); }, 0) + 1); }
      if (!await salvarRegistro(r)) return;
      avisar('Salvo.');
      moduloReferencias();
    }
    var situ = m.id ? situacaoRef(m, todos) : 'Novo';
    var rodape = el('div', { className: 'form-footer' }, [
      el('span', { className: 'ajuda', textContent: 'Conferido' + (m.conferido_em ? ' em ' + new Date(m.conferido_em).toLocaleDateString('pt-BR') : '') +
        (m.id && temObservacao(m, todos) ? ' • * tem observação da verificação automática (ao lado)' : '') }),
      el('div', { className: 'actions' }, [
        m.id ? botao('Excluir', function () { excluir(m, 'Excluir o marcador "' + m.marcador + '"?', moduloReferencias); }, 'perigo') : null,
        botao('Salvar', salvar, 'principal')
      ])]);
    mostrar(m.marcador || 'Novo marcador', [el('div', { className: 'com-painel' }, [el('div', {}, [form, rodape]), painel])],
      moduloReferencias, 'formulario', (m.grupo || 'Tabela de exames') + (m.id ? ' • ' + situ : ''));
  }

  // Selo do resultado + detalhe (referência e ideal separados).
  function resultadoRef(m, valor, sexo) {
    var a = Faixas.avaliar(m, valor, sexo);
    function txt(x) {
      if (!x) return '—';
      return { dentro: 'dentro', abaixo: 'abaixo', acima: 'acima', semFaixa: 'sem faixa para este valor', faltaSexo: 'depende do sexo' }[x.situacao] || x.rotulo;
    }
    return el('div', {}, [el('span', { className: 'tom tom-' + a.tom, textContent: a.resumo }),
      el('p', { className: 'ajuda', textContent: 'Referência: ' + txt(a.referencia) + '  •  Ideal: ' + txt(a.ideal) })]);
  }

  // ---------- exames da paciente: laudo em PDF → conferência da leitura → comparativo com a tabela ----------
  function sexoDe(p) { var s = String(p.sexo || '').toLowerCase(); return s.indexOf('fem') === 0 ? 'M' : s.indexOf('masc') === 0 ? 'H' : ''; }
  function numBR(v) { return v == null || isNaN(v) ? '' : String(Math.round(v * 10000) / 10000).replace('.', ','); }
  function lerNumero(s) {
    s = String(s || '').trim().replace(/\s/g, '');
    if (/,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');  // 7.250,5 / 13,9
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');  // 250.000 (milhar)
    return s === '' ? NaN : Number(s);
  }

  function escolherLaudos(p) {
    if (!lista('referencias').length) return avisar('Primeiro cadastre a tabela de referência (menu Tabela de exames).');
    var entrada = el('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, className: 'escondido' });
    entrada.onchange = function () { var fs = Array.from(entrada.files); entrada.remove(); if (fs.length) lerLaudos(p, fs); };
    document.body.append(entrada);
    entrada.click();
  }

  async function lerLaudos(p, arquivos) {
    avisar('Lendo o laudo...');
    var resultados = [], laboratorio = '', nomes = [];
    try {
      for (var i = 0; i < arquivos.length; i++) {
        var ex = Laudo.extrair(await Laudo.linhasDoPDF(arquivos[i]));
        ex.resultados.forEach(function (r) { r.arquivo = arquivos[i].name; r.laboratorio = ex.laboratorio; });
        resultados = resultados.concat(ex.resultados);
        laboratorio = laboratorio || ex.laboratorio;
        nomes.push(arquivos[i].name);
      }
    } catch (e) {
      return avisar('Não consegui ler este PDF. Se for uma foto ou digitalização (imagem), o sistema não consegue ler sem IA.');
    }
    if (!resultados.length) return avisar('Não encontrei resultados com números neste PDF. Ele pode ser uma imagem (digitalização).');
    conferirLeitura(p, { resultados: Laudo.reconhecer(resultados, lista('referencias')), laboratorio: laboratorio, arquivos: nomes.join(', '), pdfs: arquivos });
  }

  // Tela de conferência: o que foi lido no laudo, ao lado do marcador escolhido e do resultado.
  var NOVO = '__novo';
  function conferirLeitura(p, dados) {
    var marcadores = lista('referencias').sort(porOrdem);
    var sexo = sexoDe(p);
    var linhas = [];
    // Uma leitura por data de coleta (a data que está no PDF); sem data no PDF, vale a data digitada.
    var leituras = [];
    dados.resultados.forEach(function (r) {
      var g = leituras.find(function (x) { return x.chave === (r.data || ''); });
      if (!g) leituras.push(g = { chave: r.data || '', resultados: [], arquivos: [] });
      g.resultados.push(r);
      if (g.arquivos.indexOf(r.arquivo) < 0) g.arquivos.push(r.arquivo);
    });
    leituras.sort(function (a, b) { return String(b.chave).localeCompare(String(a.chave)); });
    leituras.forEach(function (g, n) {
      var lab = (g.resultados.find(function (r) { return r.laboratorio; }) || {}).laboratorio || dados.laboratorio || '';
      g.data = el('input', { type: 'date', id: 'x_data' + n, value: g.chave || hoje() });
      g.lab = el('input', { type: 'text', id: 'x_lab' + n, value: lab });
      g.linhas = [];
    });
    function opcoes(sel) {
      var s = el('select', {}, [el('option', { value: '', textContent: '— não usar —' }),
        el('option', { value: NOVO, textContent: '+ Exame que não está na tabela (cadastrar)' })]);
      var grupo = null, og = null;
      marcadores.forEach(function (m) {
        if (m.grupo !== grupo) { grupo = m.grupo; og = el('optgroup', { label: grupo || 'Sem grupo' }); s.append(og); }
        og.append(el('option', { value: m.id, textContent: m.marcador, selected: !!(sel && sel.id === m.id) }));
      });
      return s;
    }
    // Exame fora da tabela: cadastro rápido ali mesmo (vira marcador da tabela, já conferido, ao gerar o comparativo).
    function formNovo(r, aoMudar) {
      var gruposTabela = Array.from(new Set(marcadores.map(function (m) { return m.grupo; }).filter(Boolean)));
      var lista = 'x_grupos_' + Math.random().toString(36).slice(2);
      var f = {
        nome: el('input', { type: 'text', value: r.nome }),
        grupo: el('input', { type: 'text', value: 'Outros exames' }),
        unidade: el('input', { type: 'text', value: r.unidade || '' }),
        referencia: el('input', { type: 'text', placeholder: 'ex.: 70 a 110   ou   <5   ou   H: 13-17 | M: 12-15,5' }),
        ideal: el('input', { type: 'text', placeholder: 'ex.: 75 a 90 (opcional)' })
      };
      f.grupo.setAttribute('list', lista);
      Object.keys(f).forEach(function (k) { f[k].oninput = aoMudar; });
      var campo = function (rot, x, inteiro) { return el('div', { className: 'field' + (inteiro ? ' full' : '') }, [el('label', { textContent: rot }), x]); };
      f.caixa = el('div', { className: 'x-novo' }, [
        el('p', { className: 'ajuda', textContent: 'Preencha a referência e o ideal deste exame. Ele entra no relatório e fica salvo na sua tabela (já conferido).' }),
        el('div', { className: 'fields' }, [campo('Nome do exame', f.nome), campo('Grupo', f.grupo), campo('Referência', f.referencia, true),
          campo('Ideal', f.ideal, true), campo('Unidade', f.unidade)]),
        el('datalist', { id: lista }, gruposTabela.map(function (x) { return el('option', { value: x }); }))]);
      f.marcador = function () {
        return { marcador: f.nome.value.trim(), grupo: f.grupo.value.trim() || 'Outros exames', unidade: f.unidade.value.trim(),
          referencia: Faixas.linhas(f.referencia.value).join('\n'), ideal: Faixas.linhas(f.ideal.value).join('\n') };
      };
      return f;
    }
    function linha(r, g) {
      var sel = opcoes(r.marcador), valor = el('input', { type: 'text', inputMode: 'decimal', value: numBR(r.valor), className: 'x-valor' });
      var novo = formNovo(r, function () { atualizar(); });
      var lembrar = el('input', { type: 'checkbox' }), rotLembrar = el('label', { className: 'x-lembrar' }, [lembrar, document.createTextNode(' Lembrar que "' + r.nome + '" é este marcador')]);
      var saida = el('div', { className: 'x-saida' });
      var item = { r: r, sel: sel, valor: valor, lembrar: lembrar, novo: novo };
      function atualizar() {
        var ehNovo = sel.value === NOVO;
        novo.caixa.hidden = !ehNovo;
        var m = ehNovo ? novo.marcador() : marcadores.find(function (x) { return x.id === sel.value; });
        if (ehNovo && !m.referencia && !m.ideal) m = null;
        var v = lerNumero(valor.value);
        rotLembrar.hidden = ehNovo || !m || (r.marcador && r.marcador.id === m.id);
        if (!rotLembrar.hidden && !item.mexeu) lembrar.checked = true;
        var nos = [];
        if (m && !isNaN(v)) nos.push(resultadoRef(m, v, sexo));
        var av = m && Laudo.avisoUnidade(r, m);
        if (av) nos.push(el('p', { className: 'ref-aviso', textContent: '! ' + av }));
        if (r.repetido) nos.push(el('p', { className: 'ajuda', textContent: 'Este marcador já apareceu antes nesta data.' }));
        if (r.candidatos.length > 1 && !m) nos.push(el('p', { className: 'ref-aviso', textContent: '! Pode ser: ' + r.candidatos.map(function (c) { return c.marcador; }).join(' ou ') + '. Escolha.' }));
        saida.replaceChildren.apply(saida, nos);
      }
      sel.onchange = function () { item.mexeu = false; atualizar(); };
      lembrar.onchange = function () { item.mexeu = true; };
      valor.oninput = atualizar;
      atualizar();
      linhas.push(item);
      g.linhas.push(item);
      return el('div', { className: 'x-linha' }, [
        el('div', { className: 'x-laudo' }, [el('small', { textContent: 'No laudo' }), el('strong', { textContent: r.nome }),
          el('span', { textContent: ' ' + r.texto + (r.unidade ? ' ' + r.unidade : '') })]),
        el('div', { className: 'x-campos' }, [sel, valor]), novo.caixa, rotLembrar, saida]);
    }
    // Seção de uma leitura: data da coleta e laboratório (editáveis), reconhecidos e linhas não reconhecidas.
    function secaoLeitura(g, n) {
      var reconhecidos = g.resultados.filter(function (r) { return r.marcador; });
      var outros = g.resultados.filter(function (r) { return !r.marcador; });
      var titulo = leituras.length > 1 ? 'Leitura ' + (n + 1) + ' de ' + leituras.length + ' — ' : '';
      return el('div', { className: 'x-leitura' }, [
        el('h3', { className: 'module-title', textContent: titulo + (g.chave ? 'coleta de ' + dataBR(g.chave) : 'sem data de coleta no PDF') }),
        el('p', { className: 'ajuda', textContent: g.arquivos.join(', ') }),
        el('div', { className: 'fields' }, [
          el('div', { className: 'field' }, [el('label', { textContent: 'Data do exame (coleta)', htmlFor: g.data.id }), g.data]),
          el('div', { className: 'field' }, [el('label', { textContent: 'Laboratório', htmlFor: g.lab.id }), g.lab])]),
        el('h4', { textContent: 'Reconhecidos (' + reconhecidos.length + ')' })
      ].concat(reconhecidos.map(function (r) { return linha(r, g); })).concat([
        outros.length ? el('details', { className: 'x-outros' }, [el('summary', { textContent: 'Linhas não reconhecidas (' + outros.length + '): toque para ver, ensinar ou cadastrar na tabela' })]
          .concat(outros.map(function (r) { return linha(r, g); }))) : null]));
    }
    var sexoChips = el('div', { className: 'retorno-atalhos' });
    function desenharSexo() {
      sexoChips.replaceChildren.apply(sexoChips, [['M', 'Mulher'], ['H', 'Homem']].map(function (s) {
        return el('button', { type: 'button', className: 'chip' + (sexo === s[0] ? ' ativo' : ''), textContent: s[1], onclick: function () { sexo = s[0]; desenharSexo(); linhas.forEach(function (i) { i.valor.oninput(); }); } });
      }));
    }
    desenharSexo();
    var corpo = el('div', {}, [
      el('p', { className: 'ajuda', textContent: 'Confira a leitura: cada linha mostra o que estava no laudo, o marcador da sua tabela e o resultado. ' +
        'Corrija o que precisar. Quando você escolhe o marcador de um nome novo, o sistema aprende para os próximos laudos.' +
        (leituras.length > 1 ? ' Os resultados foram separados pela data de coleta do PDF: cada data vira um comparativo.' : '') }),
      el('div', { className: 'fields' }, [
        el('div', { className: 'field full' }, [el('label', { textContent: 'Sexo (para as faixas H / M)' }), sexoChips])
      ])
    ].concat(leituras.map(secaoLeitura)));
    var gerar = botao(leituras.length > 1 ? 'Gerar ' + leituras.length + ' comparativos' : 'Gerar comparativo', async function () {
      if (!sexo) return avisar('Escolha o sexo da paciente (as faixas mudam para homem e mulher).');
      // Exames novos: valida e cadastra na tabela (um marcador por nome, mesmo que apareça em mais de uma data).
      var novosItens = linhas.filter(function (i) { return i.sel.value === NOVO; });
      for (var ni = 0; ni < novosItens.length; ni++) {
        var dn = novosItens[ni].novo.marcador();
        if (!dn.marcador) return avisar('Dê um nome ao exame novo "' + novosItens[ni].r.nome + '".');
        if (!dn.referencia && !dn.ideal) return avisar('Preencha a referência ou o ideal de "' + dn.marcador + '".');
        var erroFaixa = Faixas.checar(dn, marcadores).filter(function (x) { return x.nivel === 'erro'; })[0];
        if (erroFaixa) return avisar('"' + dn.marcador + '": ' + erroFaixa.texto);
      }
      var criados = new Map(), agoraNovo = new Date().toISOString();
      var maiorOrdem = lista('referencias').reduce(function (mx, x) { return Math.max(mx, parseFloat(x.ordem) || 0); }, 0);
      for (var nj = 0; nj < novosItens.length; nj++) {
        var it = novosItens[nj], dados_ = it.novo.marcador(), chave = Laudo.norm(dados_.grupo + '|' + dados_.marcador);
        var reg = criados.get(chave) || lista('referencias').find(function (x) { return Laudo.norm(x.grupo + '|' + x.marcador) === chave; });
        if (!reg) {
          reg = Object.assign({ id: crypto.randomUUID(), entidade: 'referencias', texto_abaixo: '', texto_ideal: '', texto_acima: '', nota: 'Cadastrado a partir de um laudo.',
            apelidos: Laudo.norm(it.r.nome) !== Laudo.norm(dados_.marcador) ? it.r.nome : '', ordem: String(++maiorOrdem),
            conferido_em: agoraNovo, criado_em: agoraNovo, atualizado_em: agoraNovo }, dados_);
          if (!await salvarRegistro(reg)) return;
          marcadores.push(reg);
        }
        criados.set(chave, reg);
        it.sel.append(el('option', { value: reg.id, textContent: reg.marcador }));
        it.sel.value = reg.id;
      }
      var aprender = new Map(), total = 0;
      leituras.forEach(function (g) {
        var usados = new Set();
        g.res = [];
        g.linhas.forEach(function (i) {
          var m = marcadores.find(function (x) { return x.id === i.sel.value; }), v = lerNumero(i.valor.value);
          if (!m || isNaN(v) || usados.has(m.id)) return;
          usados.add(m.id);
          g.res.push({ marcador_id: m.id, marcador: m.marcador, grupo: m.grupo, ordem: m.ordem, valor: v, unidade_laudo: i.r.unidade,
            nome_laudo: i.r.nome, unidade: Faixas.unidadeDe(m), referencia: m.referencia, ideal: m.ideal });
          if (i.lembrar.checked && !(i.r.marcador && i.r.marcador.id === m.id)) {
            var a = aprender.get(m.id) || []; a.push(i.r.nome); aprender.set(m.id, a);
          }
        });
        total += g.res.length;
      });
      if (!total) return avisar('Nenhum resultado escolhido.');
      gerar.disabled = true;
      var agora = new Date().toISOString();
      for (var [mid, nomesNovos] of aprender) {
        var m = estado.registros.get(mid), atuais = String(m.apelidos || '').split('\n').filter(Boolean);
        nomesNovos.forEach(function (n) { if (atuais.map(Laudo.norm).indexOf(Laudo.norm(n)) < 0) atuais.push(n); });
        await salvarRegistro(Object.assign({}, m, { apelidos: atuais.join('\n'), atualizado_em: agora }));
      }
      var exames = [];
      for (var g of leituras) {
        if (!g.res.length) continue;
        var ex = { id: crypto.randomUUID(), entidade: 'exames', paciente_id: p.id, data: g.data.value || hoje(), laboratorio: g.lab.value.trim(),
          arquivos: g.arquivos.join(', '), sexo: sexo, resultados: JSON.stringify(g.res), consideracoes: '{}', conclusao: '', criado_em: agora, atualizado_em: agora };
        if (!await salvarRegistro(ex)) { gerar.disabled = false; return; }
        g.exame = ex;
        exames.push(ex);
      }
      // PDF original: guardado uma vez no aparelho (criptografado) e enviado à pasta da paciente no Drive,
      // ligado a todos os comparativos que vieram dele (exame_id com os ids separados por vírgula).
      var grandes = 0;
      for (var f of dados.pdfs || []) {
        var dele = leituras.filter(function (x) { return x.exame && x.arquivos.indexOf(f.name) >= 0; });
        if (!dele.length) continue;
        var grande = f.size > MAX_PDF;
        if (grande) grandes++;
        var laudo = { id: crypto.randomUUID(), entidade: 'laudos', paciente_id: p.id, exame_id: dele.map(function (x) { return x.exame.id; }).join(','),
          nome: f.name, data: dele[0].exame.data, criado_em: agora, atualizado_em: agora };
        await salvarRegistro(laudo, [{ id: laudo.id, blob: new Blob([await f.arrayBuffer()], { type: 'application/pdf' }), enviar: grande ? null : 'laudos' }]);
      }
      avisar((exames.length > 1 ? exames.length + ' comparativos gerados, um por data de coleta (' + total + ' resultados)' : total + ' resultados no comparativo') +
        (aprender.size ? '; ' + aprender.size + ' nome(s) novo(s) aprendido(s).' : '.') +
        (grandes ? ' ' + grandes + ' PDF(s) acima de 8 MB ficaram só neste aparelho.' : ''));
      estado.ficha = p.id;
      if (exames.length > 1) abrir(p.id, 'exames'); else verExame(exames[0]);
    }, 'principal');
    mostrar('Conferir leitura do laudo', [corpo, el('div', { className: 'form-footer' }, [el('span', { className: 'ajuda', textContent: dados.arquivos }),
      el('div', { className: 'actions' }, [botao('Cancelar', ficha), gerar])])], ficha, 'formulario', p.nome);
  }

  var MAX_PDF = 8 * 1024 * 1024;  // a nuvem aceita até 12 MB em base64 (≈ 9 MB de arquivo)

  // PDF do laudo: do aparelho; se não estiver (importado em outro aparelho), baixa da nuvem e guarda.
  async function pdfDoLaudo(l) {
    var b = await Cofre.lerArquivo(l.id);
    if (b) return b;
    if (!l.arquivo_id) return null;
    b = await Sincronia.baixarArquivo(l.id, 'laudos');
    await Cofre.guardarArquivo(l.id, b);
    return b;
  }
  function laudosOriginais(ex) {
    var ls = lista('laudos', function (l) { return String(l.exame_id || '').split(',').indexOf(ex.id) >= 0; });
    if (!ls.length) return null;
    return el('div', { className: 'cmp-laudos nao-imprimir' }, [el('h3', { className: 'module-title', textContent: 'Laudo original (PDF)' })].concat(ls.map(function (l) {
      var lugar = el('span');
      var b = botao('Abrir ' + l.nome, async function () {
        b.disabled = true; b.textContent = 'Abrindo...';
        try {
          var blob = await pdfDoLaudo(l);
          if (!blob) throw new Error('O PDF ainda não chegou à nuvem; abra no aparelho em que foi importado.');
          lugar.replaceChildren(el('a', { href: urlDe(blob), download: l.nome, target: '_blank', className: 'btn primary', textContent: 'Ver ' + l.nome }));
          b.remove();
        } catch (e) { avisar(e.message); b.disabled = false; b.textContent = 'Abrir ' + l.nome; }
      });
      return el('div', { className: 'linha' }, [b, lugar,
        el('span', { className: 'ajuda', textContent: l.arquivo_id ? 'Guardado no Drive, na pasta da paciente.' : 'Aguardando envio para o Drive ⏳' })]);
    })));
  }

  // Situação do valor em UMA coluna (sua referência ou seu ideal), separada da outra.
  function situacaoColuna(x, ideal) {
    if (!x || x.situacao === 'semFaixa') return null;
    if (x.situacao === 'faltaSexo') return { texto: 'Informe o sexo', tom: 'neutro', chave: 'semSexo' };
    if (x.situacao === 'rotulo') return { texto: x.rotulo.charAt(0).toUpperCase() + x.rotulo.slice(1), chave: 'rotulo',
      tom: /baixo risco|risco baixo|negativ|rica|ideal|ótimo/i.test(x.rotulo) ? 'bom' : ideal ? 'atencao' : 'alerta' };
    if (x.situacao === 'dentro') return { texto: ideal ? 'No ideal' : 'Dentro', tom: 'bom', chave: 'dentro' };
    return { texto: x.situacao === 'abaixo' ? 'Abaixo' : 'Acima', tom: ideal ? 'atencao' : 'alerta', chave: x.situacao };
  }
  function seloColuna(s) { return s ? el('span', { className: 'tom tom-' + s.tom + ' selo-coluna', textContent: s.texto }) : null; }

  function resultadosDe(ex) { try { return JSON.parse(ex.resultados || '[]'); } catch (e) { return []; } }
  function consideracaoPadrao(m, a) {
    if (/^abaixo/i.test(a.resumo)) return m.texto_abaixo || '';
    if (/^acima/i.test(a.resumo)) return m.texto_acima || '';
    if (/^(ideal|dentro)/i.test(a.resumo)) return m.texto_ideal || '';
    return '';
  }

  // Comparativo: resultado da paciente x sua referência e seu ideal, com suas considerações.
  function verExame(ex) {
    ex = estado.registros.get(ex.id) || ex;
    var p = estado.registros.get(ex.paciente_id) || {};
    var cons = {}; try { cons = JSON.parse(ex.consideracoes || '{}'); } catch (e) { /* vazio */ }
    var res = resultadosDe(ex).sort(porOrdem);
    var anteriores = lista('exames', function (x) { return x.paciente_id === ex.paciente_id && x.id !== ex.id && String(x.data) < String(ex.data); })
      .sort(maisRecentes);
    function anteriorDe(mid) {
      for (var i = 0; i < anteriores.length; i++) {
        var r = resultadosDe(anteriores[i]).find(function (x) { return x.marcador_id === mid; });
        if (r) return { valor: r.valor, data: anteriores[i].data };
      }
      return null;
    }
    var textos = {}, conta = { bom: 0, atencao: 0, alerta: 0, neutro: 0 }, contaRef = {}, contaIde = {}, itensRel = [];
    var filtraveis = [], tituloGrupo = null, filtro = null, chipsFiltro = [];
    var nos = [], grupo = null;
    res.forEach(function (r) {
      var m = Object.assign({}, estado.registros.get(r.marcador_id) || {}, { referencia: r.referencia, ideal: r.ideal, unidade: r.unidade });
      var a = Faixas.avaliar(m, r.valor, ex.sexo);
      conta[a.tom]++;
      var sRef = situacaoColuna(a.referencia, false), sIde = situacaoColuna(a.ideal, true);
      if (sRef) contaRef[sRef.chave] = (contaRef[sRef.chave] || 0) + 1;
      if (sIde) contaIde[sIde.chave] = (contaIde[sIde.chave] || 0) + 1;
      if (r.grupo !== grupo) { grupo = r.grupo; tituloGrupo = el('h3', { className: 'module-title', textContent: grupo || 'Outros' }); nos.push(tituloGrupo); }
      var ant = anteriorDe(r.marcador_id);
      var seta = ant ? (r.valor > ant.valor ? '↑' : r.valor < ant.valor ? '↓' : '=') : '';
      var t = el('textarea', { rows: 2, value: cons[r.marcador_id] != null ? cons[r.marcador_id] : consideracaoPadrao(m, a), placeholder: 'Sua consideração (opcional)' });
      textos[r.marcador_id] = t;
      itensRel.push({ grupo: r.grupo || '', marcador: r.marcador, campo: t,
        resultado: numBR(r.valor) + (r.unidade || r.unidade_laudo ? ' ' + (r.unidade || r.unidade_laudo) : ''),
        anterior: ant ? numBR(ant.valor) + ' ' + seta + ' (' + dataBR(ant.data) + ')' : '',
        referencia: Faixas.linhas(r.referencia).join(' / ') || '—', ideal: Faixas.linhas(r.ideal).join(' / ') || '—',
        situacaoReferencia: sRef && { texto: sRef.texto, tom: sRef.tom }, situacaoIdeal: sIde && { texto: sIde.texto, tom: sIde.tom } });
      var cartao;
      filtraveis.push({ titulo: tituloGrupo, ref: sRef && sRef.chave, ideal: sIde && sIde.chave, no: function () { return cartao; } });
      nos.push(cartao = el('div', { className: 'cmp-item tom-borda-' + a.tom }, [
        el('div', { className: 'cmp-topo' }, [el('strong', {}, [document.createTextNode(r.marcador),
          estado.registros.get(r.marcador_id) && temObservacao(estado.registros.get(r.marcador_id), lista('referencias'))
            ? el('span', { className: 'nao-imprimir', title: 'Observação da verificação automática na tabela: explique nas considerações', textContent: ' *' }) : null]), el('span', { className: 'tom tom-' + a.tom, textContent: a.resumo })]),
        el('div', { className: 'cmp-valores' }, [
          el('div', {}, [el('small', { textContent: 'Sua referência' }), el('span', { textContent: Faixas.linhas(r.referencia).join(' / ') || '—' }), seloColuna(sRef)]),
          el('div', {}, [el('small', { textContent: 'Seu ideal' }), el('span', { textContent: Faixas.linhas(r.ideal).join(' / ') || '—' }), seloColuna(sIde)]),
          el('div', {}, [el('small', { textContent: 'Resultado' }), el('b', { textContent: numBR(r.valor) + (r.unidade || r.unidade_laudo ? ' ' + (r.unidade || r.unidade_laudo) : '') })]),
          ant ? el('div', {}, [el('small', { textContent: 'Anterior (' + dataBR(ant.data) + ')' }), el('span', { textContent: numBR(ant.valor) + ' ' + seta })]) : null
        ]),
        t]));
    });
    var conclusao = el('textarea', { rows: 4, value: ex.conclusao || '', placeholder: 'Conclusão geral e orientações' });
    var anotacoes = el('textarea', { rows: 3, value: ex.anotacoes || '', placeholder: 'Anotações da profissional (opcional: só aparecem no relatório se preenchidas)' });
    async function salvar() {
      var c = {};
      Object.keys(textos).forEach(function (k) { c[k] = textos[k].value; });
      var n = Object.assign({}, estado.registros.get(ex.id) || ex, { consideracoes: JSON.stringify(c), conclusao: conclusao.value, anotacoes: anotacoes.value, atualizado_em: new Date().toISOString() });
      if (await salvarRegistro(n)) { ex = n; avisar('Considerações salvas.'); return true; }
      return false;
    }
    // Resumo em duas linhas: como os resultados ficaram na sua referência e no seu ideal.
    // Etiquetas do resumo = filtros: tocar mostra só aqueles exames; tocar de novo (ou em "Ver todos") mostra tudo.
    var avisoFiltro = el('p', { className: 'ajuda cmp-filtro-aviso', hidden: true });
    function filtrar(coluna, chave, rotulo) {
      filtro = filtro && filtro.coluna === coluna && filtro.chave === chave ? null : { coluna: coluna, chave: chave };
      var gruposVisiveis = new Set();
      filtraveis.forEach(function (f) {
        var ver = !filtro || f[filtro.coluna] === filtro.chave;
        f.no().hidden = !ver;
        if (ver) gruposVisiveis.add(f.titulo);
      });
      filtraveis.forEach(function (f) { f.titulo.hidden = !gruposVisiveis.has(f.titulo); });
      chipsFiltro.forEach(function (c) { c.b.classList.toggle('ativo', !!filtro && c.coluna === filtro.coluna && c.chave === filtro.chave); });
      avisoFiltro.hidden = !filtro;
      if (filtro) avisoFiltro.replaceChildren(document.createTextNode('Mostrando só: ' + rotulo + '. '),
        el('button', { type: 'button', className: 'link-botao', textContent: 'Ver todos', onclick: function () { filtrar(filtro.coluna, filtro.chave); } }));
    }
    function linhaResumo(titulo, c, ideal) {
      var coluna = ideal ? 'ideal' : 'ref';
      var partes = [
        [c.dentro, ideal ? 'no ideal' : 'dentro', 'bom', 'dentro'],
        [c.abaixo, 'abaixo', ideal ? 'atencao' : 'alerta', 'abaixo'],
        [c.acima, 'acima', ideal ? 'atencao' : 'alerta', 'acima'],
        [c.rotulo, 'por nível de risco', 'neutro', 'rotulo'],
        [c.semSexo, 'sem sexo informado', 'neutro', 'semSexo']];
      return el('div', { className: 'cmp-resumo' }, [el('strong', { className: 'cmp-resumo-titulo', textContent: titulo })].concat(
        partes.filter(function (x) { return x[0]; }).map(function (x) {
          var rotulo = titulo + ' — ' + x[1] + ' (' + x[0] + ')';
          var b = el('button', { type: 'button', className: 'tom tom-' + x[2] + ' cmp-chip', textContent: x[0] + ' ' + x[1], title: 'Mostrar só estes exames',
            onclick: function () { filtrar(coluna, x[3], rotulo); } });
          chipsFiltro.push({ b: b, coluna: coluna, chave: x[3] });
          return b;
        })));
    }
    var resumo = el('div', {}, [linhaResumo('Sua referência', contaRef, false), linhaResumo('Seu ideal', contaIde, true), avisoFiltro]);
    var cab = el('div', { className: 'cmp-cabecalho' }, [
      el('p', { textContent: 'Paciente: ' + (p.nome || '') }),
      el('p', { textContent: 'Exame de ' + dataBR(ex.data) + (ex.laboratorio ? ' • ' + ex.laboratorio : '') + ' • Faixas: ' + (ex.sexo === 'H' ? 'homem' : 'mulher') })]);
    // Enviar à paciente: salva, gera o PDF na nuvem (guardado na pasta dela no Drive) e abre o compartilhamento do
    // aparelho (WhatsApp, e-mail...) com o arquivo. Onde o aparelho não compartilha arquivo: baixar + WhatsApp/e-mail.
    var areaEnvio = el('div', { className: 'cmp-envio nao-imprimir' });
    function textoResumo(c, ideal) {
      return [[c.dentro, ideal ? 'no ideal' : 'dentro'], [c.abaixo, 'abaixo'], [c.acima, 'acima'], [c.rotulo, 'por nível de risco']]
        .filter(function (x) { return x[0]; }).map(function (x) { return x[0] + ' ' + x[1]; }).join(', ');
    }
    async function enviar() {
      if (!await salvar()) return;
      if (!navigator.onLine) return avisar('Sem internet: o PDF é gerado na nuvem. Tente quando estiver conectada.');
      bEnviar.disabled = true; bEnviar.textContent = 'Gerando o PDF...';
      try {
        await sincronizarAgora();  // a paciente precisa estar na nuvem para ter a pasta no Drive
        var rr = textoResumo(contaRef, false), ri = textoResumo(contaIde, true);
        var dados = { data: dataBR(ex.data), dataIso: ex.data, laboratorio: ex.laboratorio || '', conclusao: conclusao.value, anotacoes: anotacoes.value,
          resumo: [rr ? 'Referência: ' + rr : '', ri ? 'Ideal: ' + ri : ''].filter(Boolean).join(' • '),
          itens: itensRel.map(function (i) { var x = Object.assign({}, i, { consideracao: i.campo.value }); delete x.campo; return x; }) };
        var rel = await Sincronia.relatorioExame(ex.id, p.id, dados);
        var primeiro = String(p.nome || '').trim().split(/\s+/)[0] || '';
        var msg = 'Olá' + (primeiro ? ', ' + primeiro : '') + '! Segue o comparativo dos seus exames de ' + dataBR(ex.data) + ', com as minhas considerações.';
        avisar('PDF gerado e guardado na pasta da paciente no Drive.');
        var podeCompartilhar = navigator.canShare && navigator.canShare({ files: [rel.arquivo] });
        var fone = String(p.telefone || '').replace(/\D/g, '');
        if (fone && fone.length <= 11) fone = '55' + fone;
        var email = String(p.email || '').replace(/[\s?&]/g, '');
        areaEnvio.replaceChildren(
          el('h3', { className: 'module-title', textContent: 'Enviar para ' + (p.nome || 'a paciente') }),
          el('div', { className: 'linha' }, [
            podeCompartilhar ? botao('Compartilhar o PDF (WhatsApp, e-mail...)', function () {
              navigator.share({ files: [rel.arquivo], title: 'Comparativo de exames', text: msg }).catch(function () { /* cancelado */ });
            }, 'principal') : null,
            el('a', { className: 'btn' + (podeCompartilhar ? '' : ' primary'), href: urlDe(rel.arquivo), download: rel.arquivo.name, textContent: 'Baixar o PDF' }),
            podeCompartilhar ? null : el('a', { className: 'btn', href: 'https://wa.me/' + fone + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', textContent: 'Abrir o WhatsApp' }),
            podeCompartilhar || !email ? null : el('a', { className: 'btn', href: 'mailto:' + email + '?subject=' + encodeURIComponent('Comparativo de exames') + '&body=' + encodeURIComponent(msg), textContent: 'Abrir o e-mail' })
          ]),
          el('p', { className: 'ajuda', textContent: podeCompartilhar
            ? 'Toque em "Compartilhar" e escolha o WhatsApp ou o e-mail da paciente: o PDF vai anexado.'
            : 'Neste aparelho: baixe o PDF e anexe na conversa do WhatsApp ou no e-mail (a mensagem já vem escrita).' }));
        areaEnvio.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (podeCompartilhar) navigator.share({ files: [rel.arquivo], title: 'Comparativo de exames', text: msg }).catch(function () { /* cancelado ou pede toque */ });
      } catch (e) {
        avisar(e.codigo === 'token' ? 'Conecte o aparelho à nuvem para gerar o PDF.' : e.message);
      } finally { bEnviar.disabled = false; bEnviar.textContent = 'Enviar à paciente'; }
    }
    var bEnviar = botao('Enviar à paciente', enviar);

    // Impressão: em vez da tela, um relatório próprio em A4 (tabela compacta, considerações justificadas).
    function selo(s) { return s ? el('span', { className: 'rel-selo tom-' + s.tom, textContent: s.texto }) : null; }
    function imprimirRelatorio() {
      var rr = textoResumo(contaRef, false), ri = textoResumo(contaIde, true);
      var corpo = [
        el('div', { className: 'rel-marca', textContent: 'KAUANY BELLUCCO' }),
        el('h1', { className: 'rel-titulo', textContent: 'Comparativo de exames' }),
        el('div', { className: 'rel-info' }, [
          el('div', {}, [el('small', { textContent: 'Paciente' }), el('strong', { textContent: p.nome || '' })]),
          el('div', {}, [el('small', { textContent: 'Data do exame' }), el('strong', { textContent: dataBR(ex.data) })]),
          ex.laboratorio ? el('div', {}, [el('small', { textContent: 'Laboratório' }), el('strong', { textContent: ex.laboratorio })]) : null]),
        rr || ri ? el('div', { className: 'rel-resumo' }, [
          rr ? el('span', {}, [el('b', { textContent: 'Referência: ' }), document.createTextNode(rr)]) : null,
          ri ? el('span', {}, [el('b', { textContent: 'Ideal: ' }), document.createTextNode(ri)]) : null]) : null
      ];
      var grupoAtual = null, tbody = null, ordemGrupos = [];
      itensRel.forEach(function (i) { if (ordemGrupos.indexOf(i.grupo) < 0) ordemGrupos.push(i.grupo); });
      itensRel.slice().sort(function (a, b) { return ordemGrupos.indexOf(a.grupo) - ordemGrupos.indexOf(b.grupo); }).forEach(function (i) {
        if (i.grupo !== grupoAtual || !tbody) {
          grupoAtual = i.grupo;
          tbody = el('tbody');
          corpo.push(el('section', { className: 'rel-grupo' }, [
            el('h2', { textContent: grupoAtual || 'Outros' }),
            el('table', { className: 'rel-tabela' }, [
              el('colgroup', {}, [el('col', { className: 'c1' }), el('col', { className: 'c2' }), el('col', { className: 'c3' }), el('col', { className: 'c4' })]),
              el('thead', {}, [el('tr', {}, ['Exame', 'Referência', 'Ideal', 'Resultado'].map(function (t) { return el('th', { textContent: t }); }))]),
              tbody])]));
        }
        var cons = String(i.campo.value || '').trim();
        tbody.append(el('tr', { className: cons ? 'com-cons' : '' }, [
          el('td', { className: 'rel-nome', textContent: i.marcador }),
          el('td', {}, [document.createTextNode(i.referencia + ' '), selo(i.situacaoReferencia)]),
          el('td', {}, [document.createTextNode(i.ideal + ' '), selo(i.situacaoIdeal)]),
          el('td', {}, [el('strong', { textContent: i.resultado }), i.anterior ? el('div', { className: 'rel-ant', textContent: 'Anterior: ' + i.anterior }) : null])]));
        if (cons) {
          var td = el('td', { className: 'rel-cons' }, [el('b', { textContent: 'Consideração: ' }), document.createTextNode(cons)]);
          td.colSpan = 4;
          tbody.append(el('tr', { className: 'rel-linha-cons' }, [td]));
        }
      });
      var conc = String(conclusao.value || '').trim();
      if (conc) corpo.push(el('section', { className: 'rel-conclusao' }, [el('h2', { textContent: 'Conclusão' })]
        .concat(conc.split(/\n+/).map(function (l) { return el('p', { textContent: l }); }))));
      var anot = String(anotacoes.value || '').trim();
      if (anot) corpo.push(el('section', { className: 'rel-conclusao rel-anotacoes' }, [el('h2', { textContent: 'Anotações da profissional' })]
        .concat(anot.split(/\n+/).map(function (l) { return el('p', { textContent: l }); }))));
      corpo.push(el('div', { className: 'rel-rodape', textContent: 'Kauany Bellucco • Comparativo gerado em ' + new Date().toLocaleDateString('pt-BR') }));
      var folha = el('div', { className: 'rel-a4' }, corpo);
      document.body.append(folha);
      document.body.classList.add('rel-imprimindo');
      var limpar = function () { document.body.classList.remove('rel-imprimindo'); folha.remove(); window.removeEventListener('afterprint', limpar); };
      window.addEventListener('afterprint', limpar);
      window.print();
    }
    mostrar('Comparativo de exames', [cab, resumo].concat(nos).concat([
      el('h3', { className: 'module-title', textContent: 'Conclusão' }), conclusao,
      el('h3', { className: 'module-title', textContent: 'Anotações da profissional' }), anotacoes, laudosOriginais(ex), areaEnvio,
      el('div', { className: 'form-footer' }, [el('span', { className: 'ajuda', textContent: 'Valores da sua tabela no dia em que o laudo foi importado.' }),
        el('div', { className: 'actions' }, [
          botao('Excluir', function () { excluir(ex, 'Excluir este comparativo de exames?', ficha); }, 'perigo'),
          botao('Imprimir / salvar PDF', async function () { if (await salvar()) imprimirRelatorio(); }),
          bEnviar,
          botao('Salvar considerações', salvar, 'principal')])])
    ]), ficha, 'exame', p.nome || '');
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

  // ---------- grade dos formulários ----------
  // Largura do campo em colunas (de 4). Se o campo não diz, vale o padrão pelo tipo.
  // Campo de linha inteira: textarea ou largura 3-4 (em config.js); os demais ocupam meia linha.
  function campoInteiro(c) { return c.tipo === 'textarea' || (c.largura || 2) >= 3; }
  function field(c, filhos) { return el('div', { className: 'field' + (campoInteiro(c) ? ' full' : '') }, filhos); }
  // Agrupa os campos pelas seções de config.js (SECOES dá ícone e descrição).
  function secoesDe(chave) {
    var grupos = [];
    ENTIDADES[chave].campos.forEach(function (c) {
      if (c.oculto) return;
      if (c.secao || !grupos.length) grupos.push({ nome: c.secao || '', campos: [] });
      grupos[grupos.length - 1].campos.push(c);
    });
    return grupos;
  }
  function blocoSecao(g, fields) {
    var info = (typeof SECOES !== 'undefined' && SECOES[g.nome]) || {};
    return el('div', { className: 'form-section' }, [
      g.nome ? el('div', { className: 'section-head' }, [
        el('div', { className: 'section-icon', textContent: info.icone || '•' }),
        el('div', {}, [el('h3', { textContent: g.nome }), info.texto ? el('p', { textContent: info.texto }) : null])
      ]) : null,
      el('div', { className: 'fields' }, fields)
    ]);
  }

  // Máscaras: formatam enquanto digita (guardam o texto formatado).
  var MASCARAS = {
    cpf: function (v) {
      var d = v.replace(/\D/g, '').slice(0, 11);
      return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
    },
    cep: function (v) {
      var d = v.replace(/\D/g, '').slice(0, 8);
      return d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d;
    },
    telefone: function (v) {
      var d = v.replace(/\D/g, '').slice(0, 11);
      if (d.length <= 2) return d.length ? '(' + d : '';
      if (d.length <= 6) return '(' + d.slice(0, 2) + ') ' + d.slice(2);
      if (d.length <= 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
      return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    }
  };

  // CEP completo (8 números) → busca no ViaCEP e preenche rua, bairro, cidade e UF; depois vai para o Número.
  // Só o CEP sai do aparelho. Sem internet ou CEP não encontrado: avisa e deixa digitar à mão.
  function buscaCep(campo, dica, entradas) {
    var ultimo = '', padrao = dica ? dica.textContent : '';
    function msg(t) { if (dica) dica.textContent = t || padrao; }
    campo.addEventListener('input', async function () {
      var cep = campo.value.replace(/\D/g, '');
      if (cep.length !== 8) { ultimo = ''; msg(); return; }
      if (cep === ultimo) return;
      ultimo = cep;
      if (!navigator.onLine) return msg('Sem internet: preencha o endereço à mão.');
      msg('Buscando endereço...');
      try {
        var ctrl = new AbortController(), t = setTimeout(function () { ctrl.abort(); }, 6000);
        var r = await fetch('https://viacep.com.br/ws/' + cep + '/json/', { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        clearTimeout(t);
        var d = await r.json();
        if (cep !== campo.value.replace(/\D/g, '')) return;  // o CEP mudou enquanto buscava
        if (!r.ok || d.erro) return msg('CEP não encontrado: confira ou preencha à mão.');
        [['endereco', d.logradouro], ['bairro', d.bairro], ['cidade', d.localidade], ['uf', d.uf]].forEach(function (par) {
          if (entradas[par[0]] && typeof par[1] === 'string' && par[1]) entradas[par[0]].value = par[1];
        });
        msg('Endereço preenchido. Confira e complete o número.');
        if (entradas.numero) entradas.numero.focus();
      } catch (e) { msg('Não consegui buscar o CEP agora: preencha à mão.'); }
    });
  }

  // Salvamento automático: grava no aparelho 0,5 s depois de parar de digitar, ao sair de um campo,
  // ao trocar de tela, ao ir para segundo plano e antes de bloquear. Registro novo só nasce quando algo é digitado.
  function salvamentoAutomatico(chave, registro, entradas, form, indicador) {
    var atual = Object.assign({}, registro);
    var inicial = {};
    Object.keys(entradas).forEach(function (k) { inicial[k] = entradas[k].value; });
    var sujo = false, t, fila = Promise.resolve(true), hora = '';
    function coletar() {
      var r = Object.assign({}, atual);
      Object.keys(entradas).forEach(function (k) { r[k] = entradas[k].value.trim(); });
      return r;
    }
    function mudou() { return Object.keys(entradas).some(function (k) { return entradas[k].value !== inicial[k]; }); }
    function salvar(situacao, forcar) {
      clearTimeout(t);
      if (!sujo && !situacao && !forcar) return fila;
      if (!atual.id) {
        if (!mudou() && !situacao && !forcar) return fila;
        var agora = new Date().toISOString();
        atual.id = crypto.randomUUID(); atual.entidade = chave; atual.criado_em = agora; atual.situacao = 'Em aberto';
      }
      sujo = false;
      var reg = coletar();
      if (situacao) reg.situacao = situacao;
      reg.atualizado_em = new Date().toISOString();
      atual = reg;
      estado.registros.set(reg.id, reg);  // já vale nas listas, mesmo se a tela trocar antes de terminar de gravar
      indicador.textContent = 'Salvando…';
      fila = fila.then(function () { return salvarRegistro(reg); }).then(function (ok) {
        if (ok) { hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); mostrarSituacao(); }
        else { sujo = true; indicador.textContent = '⚠ Não foi possível salvar. Tente de novo.'; }
        return ok;
      });
      return fila;
    }
    // Situação na nuvem: confere se o registro ainda está na fila de envio.
    async function mostrarSituacao() {
      if (!hora || sujo) return;
      var naFila = (await Cofre.lerFila().catch(function () { return []; })).some(function (x) { return x.id === atual.id; });
      if (sujo) return;
      indicador.textContent = '✓ Salvo no aparelho às ' + hora + (naFila ? ' · ⏳ aguardando internet para ir à nuvem' : ' · ☁ enviado para a nuvem');
    }
    form.addEventListener('input', function () { sujo = true; indicador.textContent = 'Alterações sendo guardadas…'; clearTimeout(t); t = setTimeout(salvar, 500); });
    form.addEventListener('change', function () { sujo = true; clearTimeout(t); t = setTimeout(salvar, 300); });
    form.addEventListener('focusout', function () { if (sujo) salvar(); });
    var vigia = setInterval(function () { if (!form.isConnected) clearInterval(vigia); else mostrarSituacao(); }, 3000);
    return { salvar: salvar, coletar: coletar, atual: function () { return atual; } };
  }

  // Retorno: data + atalhos discretos (15/30/60/90 dias, outro nº de dias, sem retorno). Os dias contam da data da avaliação.
  function somarDias(base, dias) { var d = new Date(base + 'T12:00:00'); d.setDate(d.getDate() + dias); return d.toLocaleDateString('en-CA'); }
  function diasEntre(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
  function campoRetorno(c, registro, entradas) {
    var data = el('input', { type: 'date', id: 'c_' + c.id, value: registro[c.id] || '' });
    var sem = el('input', { type: 'hidden', value: registro.sem_retorno || '' });
    entradas[c.id] = data; entradas.sem_retorno = sem;
    var info = el('div', { className: 'hint' });
    var dias = el('input', { type: 'text', inputMode: 'numeric', placeholder: 'nº', maxLength: 3, className: 'chip-dias', 'aria-label': 'Número de dias' });
    function base() { return (entradas.data && entradas.data.value) || hoje(); }
    function avisar_() { data.dispatchEvent(new Event('input', { bubbles: true })); }
    function atualizar() {
      var semR = sem.value === 'sim';
      data.disabled = semR;
      chips.forEach(function (b) { b.classList.toggle('ativo', b.dataset.dias ? !semR && data.value === somarDias(base(), +b.dataset.dias) : (b === bSem && semR)); });
      if (semR) info.textContent = 'Sem retorno previsto.';
      else if (data.value) { var n = diasEntre(base(), data.value); info.textContent = n > 0 ? 'Em ' + n + (n === 1 ? ' dia' : ' dias') + ' • aparece em Próximos retornos' : (n === 0 ? 'No mesmo dia' : 'Data antes da avaliação: confira'); }
      else info.textContent = 'Escolha a data, os dias ou "Sem retorno".';
    }
    function porDias(n) { sem.value = ''; data.value = somarDias(base(), n); atualizar(); avisar_(); }
    var chips = [15, 30, 60, 90].map(function (n) {
      var b = el('button', { type: 'button', className: 'chip', textContent: n + ' dias', onclick: function () { dias.value = ''; porDias(n); } });
      b.dataset.dias = n; return b;
    });
    var bSem = el('button', { type: 'button', className: 'chip', textContent: 'Sem retorno', onclick: function () {
      sem.value = sem.value === 'sim' ? '' : 'sim'; if (sem.value) { data.value = ''; dias.value = ''; } atualizar(); avisar_();
    } });
    chips.push(bSem);
    dias.addEventListener('input', function () { dias.value = dias.value.replace(/\D/g, ''); if (+dias.value > 0) porDias(+dias.value); });
    data.addEventListener('input', function (ev) { if (ev.isTrusted) { sem.value = ''; dias.value = ''; } atualizar(); });
    if (entradas.data) entradas.data.addEventListener('change', function () { atualizar(); });
    atualizar();
    return field(c, [el('label', { textContent: c.rotulo, htmlFor: data.id }),
      el('div', { className: 'retorno-linha' }, [data, el('div', { className: 'retorno-atalhos' },
        chips.slice(0, 4).concat([el('span', { className: 'chip chip-outro' }, [dias, el('span', { textContent: 'dias' })]), bSem]))]),
      info]);
  }

  // Material da paciente ao lado da avaliação (embaixo do título no celular): questionários respondidos,
  // com "Importar nesta avaliação", e a avaliação anterior. Fica fora do <form>: não dispara o salvamento.
  function painelMaterial(pid, auto, voltarAqui) {
    var atualId = function () { return auto.atual().id; };
    var qs = lista('questionarios', function (q) { return q.paciente_id === pid && q.respondido_em; }).sort(maisRecentes);
    var anterior = lista('avaliacoes', function (a) { return a.paciente_id === pid && a.id !== atualId() && !emAberto(a); }).sort(maisRecentes)[0];
    var itens = [];
    qs.forEach(function (q, i) {
      var acao = el('div', { className: 'painel-acao' });
      function desenhar() {
        var cur = estado.registros.get(q.id) || q;
        var aqui = cur.avaliacao_id && cur.avaliacao_id === atualId();
        var outra = cur.avaliacao_id && !aqui && ativo(estado.registros.get(cur.avaliacao_id));
        acao.replaceChildren(aqui ? el('span', { className: 'status', textContent: '✓ Importado nesta avaliação' })
          : botao(outra ? 'Trazer para esta avaliação' : 'Importar nesta avaliação', async function () {
            await auto.salvar(null, true);
            var n = Object.assign({}, estado.registros.get(q.id) || q, { avaliacao_id: atualId(), atualizado_em: new Date().toISOString() });
            if (await salvarRegistro(n)) { avisar('Importado nesta avaliação.'); desenhar(); }
          }, 'principal'));
        if (outra) acao.append(el('p', { className: 'ajuda', textContent: 'Hoje está na avaliação de ' + dataBR(estado.registros.get(cur.avaliacao_id).data) + '.' }));
      }
      desenhar();
      var d = el('details', { className: 'painel-item', open: i === 0 }, [
        el('summary', { textContent: q.titulo + ' — ' + dataBR(q.data) }), acao]);
      respostasQ(q, d, voltarAqui);
      itens.push(d);
    });
    if (anterior) {
      itens.push(el('details', { className: 'painel-item', open: !qs.length }, [
        el('summary', { textContent: 'Avaliação anterior — ' + dataBR(anterior.data) + ' (' + (anterior.tipo || 'Avaliação') + ')' }),
        el('div', { className: 'respostas-q' }, [
          el('div', { className: 'field' }, [el('label', { textContent: 'Anotações' }), el('div', { className: 'valor texto-longo', textContent: anterior.anotacoes || '—' })]),
          el('div', { className: 'field' }, [el('label', { textContent: 'Retorno' }), el('div', { className: 'valor', textContent: anterior.sem_retorno === 'sim' ? 'Sem retorno' : (dataBR(anterior.retorno) || '—') })])
        ])]));
    }
    if (!itens.length) itens.push(el('p', { className: 'vazio', textContent: 'Nenhum questionário respondido nem avaliação anterior desta paciente.' }));
    var largo = matchMedia('(min-width: 1100px)').matches;
    return el('details', { className: 'painel-material', open: largo }, [
      el('summary', { className: 'painel-titulo', textContent: 'Material da paciente' + (qs.length ? ' (' + qs.length + (qs.length === 1 ? ' questionário)' : ' questionários)') : '') }),
      el('div', { className: 'painel-corpo' }, itens)]);
  }

  function formulario(chave, registro, aoVoltar) {
    var e = ENTIDADES[chave];
    var entradas = {};
    var form = el('form', { className: 'formulario' });
    var grupos = secoesDe(chave);
    var blocos = [];
    var temObrigatorio = e.campos.some(function (c) { return c.obrigatorio; });
    grupos.forEach(function (g) {
      blocos.push(blocoSecao(g, g.campos.map(function (c) {
        if (c.tipo === 'retorno') return campoRetorno(c, registro, entradas);
        var campo;
        if (c.tipo === 'textarea') campo = el('textarea');
        else if (c.tipo === 'select') campo = el('select', {}, c.opcoes.map(function (o) { return el('option', { textContent: o, value: o }); }));
        else if (c.tipo === 'sugestao') {
          campo = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Escolha ou digite' });
          var lista = el('datalist', { id: 'l_' + c.id }, sugestoes(chave, c).map(function (o) { return el('option', { value: o }); }));
          campo.setAttribute('list', lista.id);
          form.append(lista);
        }
        else campo = el('input', { type: c.tipo });
        campo.id = 'c_' + c.id;
        campo.required = !!c.obrigatorio;
        if (c.tipo === 'email') { campo.autocapitalize = 'off'; campo.spellcheck = false; campo.placeholder = 'nome@exemplo.com'; }
        if (c.id === 'nome') campo.autocapitalize = 'words';
        if (c.mascara && MASCARAS[c.mascara]) {
          campo.inputMode = 'numeric';
          campo.placeholder = { cpf: '000.000.000-00', telefone: '(00) 00000-0000', cep: '00000-000' }[c.mascara];
          campo.addEventListener('input', function () { campo.value = MASCARAS[c.mascara](campo.value); });
        }
        if (c.placeholder) campo.placeholder = c.placeholder;
        if (c.id === 'uf') { campo.maxLength = 2; campo.autocapitalize = 'characters'; campo.addEventListener('input', function () { campo.value = campo.value.toUpperCase(); }); }
        if (registro[c.id]) campo.value = registro[c.id];
        else if (c.id === 'data') campo.value = hoje();
        entradas[c.id] = campo;
        var dica = c.dica ? el('div', { className: 'hint', textContent: c.dica }) : null;
        if (c.mascara === 'cep') buscaCep(campo, dica, entradas);
        return field(c, [el('label', { textContent: c.rotulo + (c.obrigatorio ? ' *' : ''), htmlFor: campo.id }), campo, dica]);
      })));
    });
    // Etapas no topo (uma por seção): tocar leva à seção; a etapa acende conforme o campo em uso.
    var passos = [];
    if (grupos.length > 1) {
      var steps = el('div', { className: 'steps' });
      grupos.forEach(function (g, i) {
        if (i) steps.append(el('span', { className: 'step-line' }));
        var p = el('button', { type: 'button', className: 'step' + (i ? '' : ' active'), onclick: function () {
          blocos[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
          var f = blocos[i].querySelector('input, select, textarea'); if (f) f.focus({ preventScroll: true });
        } }, [el('b', { textContent: String(i + 1) }), el('span', { textContent: g.nome })]);
        passos.push(p); steps.append(p);
      });
      form.append(el('div', { className: 'form-top' }, [steps, temObrigatorio ? el('small', { className: 'ajuda', textContent: '* campos obrigatórios' }) : null]));
      form.addEventListener('focusin', function (ev) {
        var i = blocos.findIndex(function (b) { return b.contains(ev.target); });
        if (i >= 0) passos.forEach(function (p, j) { p.classList.toggle('active', j === i); });
      });
    }
    blocos.forEach(function (b) { form.append(b); });
    var auto = !!e.autosalvar;
    var salvarBtn = el('button', { type: 'submit', className: 'btn primary', textContent: auto
      ? (registro.id && registro.situacao !== 'Em aberto' ? 'Salvar e fechar' : 'Concluir avaliação')
      : (registro.id ? 'Salvar alterações' : 'Salvar') });
    var indicador = el('small', { className: 'salvo-status', textContent: auto
      ? (registro.id ? 'Salvamento automático ligado.' : 'Salvamento automático: comece a escrever e tudo fica guardado no aparelho.')
      : (registro.id ? 'As alterações ficam no aparelho e vão para a nuvem quando houver internet.' : 'Salvo no aparelho na hora; vai para a nuvem quando houver internet.') });
    form.append(el('div', { className: 'form-footer' }, [
      indicador,
      el('div', { className: 'actions' }, [botaoExcluir(), aoVoltar ? botao(auto ? 'Voltar' : 'Cancelar', aoVoltar) : null, salvarBtn])
    ]));
    if (auto) var autosalvar = salvamentoAutomatico(chave, registro, entradas, form, indicador);
    function botaoExcluir() {
      var depois = aoVoltar || function () { (estado.voltarLista || inicio)(); };
      if (auto && (!registro.id || registro.situacao === 'Em aberto')) {
        return botao('Descartar', async function () {
          await autosalvar.salvar();
          var a = autosalvar.atual();
          if (!a.id) { rascunho = null; return depois(); }
          if (await excluir(a, 'Descartar esta avaliação em aberto?', null)) { rascunho = null; depois(); }
        }, 'perigo');
      }
      if (!registro.id) return null;
      var pergunta = chave === 'pacientes'
        ? 'Excluir a paciente ' + registro.nome + '? As avaliações, planos e fotos dela também saem das telas.'
        : 'Excluir este registro (' + (NOME_ENTIDADE[chave] || e.titulo).toLowerCase() + ')?';
      return botao('Excluir', async function () {
        if (auto) { await autosalvar.salvar(); rascunho = null; }
        var atual = auto ? autosalvar.atual() : registro;
        excluir(atual, pergunta, chave === 'pacientes' ? function () { (estado.voltarLista || inicio)(); } : (chave === 'avaliacoes' ? ficha : depois));
      }, 'perigo');
    }
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      if (auto) return concluirAuto();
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
    // Concluir (formulário com salvamento automático): confere obrigatórios, marca Concluída e grava.
    async function concluirAuto() {
      var reg = autosalvar.coletar();
      for (var i = 0; i < e.campos.length; i++) {
        var c = e.campos[i];
        if (c.obrigatorio && !reg[c.id]) { entradas[c.id].focus(); return avisar('Preencha: ' + c.rotulo); }
      }
      salvarBtn.disabled = true;
      var novo = !registro.id;
      if (!await autosalvar.salvar('Concluída')) { salvarBtn.disabled = false; return; }
      rascunho = null;
      reg = autosalvar.atual();
      avisar(novo || registro.situacao === 'Em aberto' ? 'Avaliação concluída.' : 'Salvo.');
      estado.ficha = reg.paciente_id;
      if (novo) estado.aba = 'avaliacoes';
      verAvaliacao(reg);
    }
    var titulo = chave === 'pacientes' ? (registro.id ? 'Editar cadastro' : 'Nova paciente')
      : (registro.id ? 'Editar ' : 'Nova ') + e.titulo.toLowerCase().replace(/^plano/, 'plano');
    if (chave === 'planos') titulo = registro.id ? 'Editar plano de tratamento' : 'Novo plano de tratamento';
    var sub = registro.paciente_id ? nomeDe(registro.paciente_id) : (registro.id ? registro.nome : 'Cadastro');
    var painel = auto && chave === 'avaliacoes' && registro.paciente_id ? painelMaterial(registro.paciente_id, autosalvar, function () {
      var a = autosalvar.atual();
      formulario('avaliacoes', a.id ? (estado.registros.get(a.id) || a) : registro, aoVoltar);
    }) : null;
    mostrar(titulo, [painel ? el('div', { className: 'com-painel' }, [form, painel]) : form], aoVoltar, 'formulario', sub);
    if (auto) rascunho = { salvar: autosalvar.salvar };
    var primeiro = form.querySelector('input, select, textarea');
    if (primeiro && !registro.id && matchMedia('(pointer: fine)').matches) primeiro.focus();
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

  var ABAS = { dados: 'Cadastro', avaliacoes: 'Avaliações', exames: 'Exames', planos: 'Planos', questionarios: 'Questionários', termos: 'Termos' };
  var NO_HISTORICO = { avaliacoes: true, planos: true, termos: true, questionarios: true, exames: true };

  // Mostra os dados na mesma grade e seções do formulário.
  function mostrarCampos(chave, r, alvo) {
    secoesDe(chave).forEach(function (g) {
      alvo.append(blocoSecao(g, g.campos.map(function (c) {
        var v = c.tipo === 'date' ? dataBR(r[c.id]) : r[c.id];
        if (c.tipo === 'retorno') v = r.sem_retorno === 'sim' ? 'Sem retorno' : (r[c.id] ? dataBR(r[c.id]) + (r.data ? ' (em ' + diasEntre(r.data, r[c.id]) + ' dias)' : '') : '');
        return field(c, [el('label', { textContent: c.rotulo }), el('div', { className: 'valor' + (v ? '' : ' vazio-campo'), textContent: v || '—' })]);
      })));
    });
  }

  function emAberto(r) { return r.entidade === 'avaliacoes' && r.situacao === 'Em aberto'; }
  // Aviso no topo da ficha quando há avaliação em aberto.
  function avisoAbertas(p, corpo) {
    lista('avaliacoes', function (r) { return r.paciente_id === p.id && emAberto(r); }).sort(maisRecentes).forEach(function (r) {
      corpo.append(el('div', { className: 'alerta-aberto' }, [linhaLista('Avaliação em aberto — toque para continuar',
        dataBR(r.data) + ' • ' + (r.tipo || 'Avaliação'), 'Em aberto', function () { formulario('avaliacoes', r, ficha); }, true)]));
    });
  }

  function fotosDa(av) { return lista('fotos', function (f) { return f.avaliacao_id === av.id; }).sort(maisRecentes); }

  // Um cartão para qualquer atendimento (avaliação, plano ou termo); tocar abre o registro.
  // comPaciente: nas listas gerais dos módulos, mostra de qual paciente é.
  function cartaoAtendimento(r, comPaciente) {
    var titulo, texto, selo, ouro = false, acao;
    var voltarPara = estado.voltarDetalhe || ficha;
    if (r.entidade === 'avaliacoes') {
      var n = fotosDa(r).length;
      titulo = r.tipo || 'Avaliação';
      texto = [String(r.anotacoes || '').slice(0, 120), n ? n + ' foto(s)' : ''].filter(Boolean).join(' • ');
      selo = emAberto(r) ? 'Em aberto' : 'Concluída'; ouro = emAberto(r);
      acao = emAberto(r) ? function () { formulario('avaliacoes', r, voltarPara); } : function () { verAvaliacao(r); };
    } else if (r.entidade === 'questionarios') {
      var sq = situacaoQ(r);
      titulo = r.titulo;
      texto = sq === 'Respondido' ? 'Respondido' + (r.avaliacao_id ? ' • importado na avaliação' : ' • ainda não importado na avaliação')
        : sq === 'Vencido' ? 'O link venceu sem resposta' : 'Link válido até ' + dataBR(r.validade);
      selo = sq === 'Aguardando resposta' ? 'Aguardando' : sq; ouro = sq === 'Respondido' && !r.avaliacao_id;
      acao = function () { verQuestionario(r); };
    } else if (r.entidade === 'exames') {
      var rs = resultadosDe(r);
      titulo = 'Exames' + (r.laboratorio ? ' — ' + r.laboratorio : '');
      texto = rs.length + ' resultado(s) comparados com a sua tabela' + (r.conclusao ? ' • ' + String(r.conclusao).slice(0, 80) : '');
      selo = 'Comparativo';
      acao = function () { verExame(r); };
    } else if (r.entidade === 'planos') {
      titulo = 'Plano de tratamento';
      texto = String(r.objetivo || '').slice(0, 120);
      selo = r.status || 'Plano';
      acao = function () { formulario('planos', r, voltarPara); };
    } else {
      titulo = r.titulo;
      texto = r.arquivo_id ? 'PDF salvo na nuvem' : '⏳ aguardando envio para a nuvem';
      selo = 'Termo'; ouro = !r.arquivo_id;
      acao = function () { verTermo(r); };
    }
    var cabeca = dataBR(r.data) + ' • ' + (comPaciente ? nomeDe(r.paciente_id) + ' • ' : '') + titulo;
    return linhaLista(cabeca, texto, selo, function () { estado.ficha = r.paciente_id; acao(); }, ouro);
  }

  function historico(p, corpo) {
    var itens = [];
    estado.registros.forEach(function (r) { if (r.paciente_id === p.id && NO_HISTORICO[r.entidade] && ativo(r)) itens.push(r); });
    itens.sort(maisRecentes);
    corpo.append(el('h3', { className: 'module-title', textContent: 'Histórico de atendimento' }));
    if (!itens.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum atendimento ainda.' }));
    itens.forEach(function (r) { corpo.append(cartaoAtendimento(r)); });
  }

  function ficha() {
    var p = estado.registros.get(estado.ficha);
    if (!ativo(p)) return (estado.voltarLista || inicio)();
    if (!ABAS[estado.aba]) estado.aba = 'dados';
    estado.voltarDetalhe = ficha;
    var abas = el('div', { className: 'abas' }, Object.keys(ABAS).map(function (k) {
      var b = botao(ABAS[k], function () { estado.aba = k; ficha(); });
      b.setAttribute('aria-selected', String(k === estado.aba));
      return b;
    }));
    var corpo = el('div');
    var k = estado.aba, acao = null;
    if (k === 'dados' || k === 'avaliacoes') avisoAbertas(p, corpo);
    if (k === 'dados') {
      mostrarCampos('pacientes', p, corpo);
      historico(p, corpo);
    } else if (k === 'termos') {
      abaTermos(p, corpo);
    } else if (k === 'exames') {
      acao = botao('+ Importar laudo (PDF)', function () { escolherLaudos(p); }, 'principal');
      var exs = lista('exames', function (r) { return r.paciente_id === p.id; }).sort(maisRecentes);
      if (!exs.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum exame ainda. Importe o laudo em PDF do laboratório: o sistema lê e compara com a sua tabela.' }));
      exs.forEach(function (r) { corpo.append(cartaoAtendimento(r)); });
    } else if (k === 'questionarios') {
      acao = botao('+ Enviar questionário', function () { escolherModeloQ(function (m) { criarEnvio(p, m); }, ficha); }, 'principal');
      var qs = lista('questionarios', function (r) { return r.paciente_id === p.id; }).sort(maisRecentes);
      if (!qs.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum questionário enviado ainda.' }));
      qs.forEach(function (r) { corpo.append(cartaoAtendimento(r)); });
    } else {
      var novo = k === 'avaliacoes' ? '+ Nova avaliação' : '+ Novo plano';
      acao = botao(novo, function () { formulario(k, { paciente_id: p.id }, ficha); }, 'principal');
      var itens = lista(k, function (r) { return r.paciente_id === p.id; }).sort(maisRecentes);
      if (!itens.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum registro ainda.' }));
      itens.forEach(function (r) { corpo.append(cartaoAtendimento(r)); });
    }
    mostrar(p.nome, [abas, corpo], estado.voltarLista || inicio, 'ficha', 'Ficha da paciente',
      [k === 'dados' ? botao('Editar cadastro', function () { formulario('pacientes', p, ficha); }, 'principal') : acao]);
  }

  // Avaliação aberta: dados + as fotos dela.
  function verAvaliacao(av) {
    av = estado.registros.get(av.id) || av;
    estado.avaliacao = av.id;
    var corpo = el('div');
    mostrarCampos('avaliacoes', av, corpo);
    lista('questionarios', function (q) { return q.avaliacao_id === av.id; }).forEach(function (q) {
      corpo.append(el('h3', { className: 'module-title', textContent: 'Questionário: ' + q.titulo }));
      respostasQ(q, corpo, function () { verAvaliacao(av); });
    });
    corpo.append(el('h3', { className: 'module-title', textContent: 'Fotos' }));
    blocoFotos(av, corpo);
    corpo.append(el('div', { className: 'linha zona-excluir' }, [botao('Excluir avaliação', function () {
      excluir(av, 'Excluir esta avaliação' + (fotosDa(av).length ? ' e as fotos dela' : '') + '?', estado.voltarDetalhe || ficha);
    }, 'perigo')]));
    mostrar((av.tipo || 'Avaliação') + ' — ' + dataBR(av.data), [corpo], estado.voltarDetalhe || ficha, 'avaliacao', nomeDe(av.paciente_id),
      [botao(emAberto(av) ? 'Continuar avaliação' : 'Editar avaliação', function () { formulario('avaliacoes', av, function () { verAvaliacao(av); }); }, 'principal')]);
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

  function rotuloFoto(r) { return dataBR(r.data) + ' — ' + (r.momento === 'questionario' ? 'Enviada pela paciente' : r.momento === 'depois' ? 'Depois' : 'Antes') + (r.arquivo_id ? '' : ' ⏳'); }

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

  async function verFoto(r, voltarPara) {
    var area = el('div', { className: 'foto-cheia' }, [el('p', { className: 'vazio', textContent: 'Carregando...' })]);
    function voltarFoto() { if (voltarPara) return voltarPara(); var av = estado.registros.get(r.avaliacao_id); if (ativo(av)) verAvaliacao(av); else ficha(); }
    mostrar(rotuloFoto(r), [area], voltarFoto, 'foto', nomeDe(r.paciente_id),
      [botao('Excluir foto', function () { excluir(r, 'Excluir esta foto?', voltarFoto); }, 'perigo')]);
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
      corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum modelo de termo. Cadastre no módulo Termos, no menu.' }));
    }
    var termos = lista('termos', function (r) { return r.paciente_id === p.id; }).sort(maisRecentes);
    if (!termos.length) corpo.append(el('p', { className: 'vazio', textContent: 'Nenhum termo assinado ainda.' }));
    termos.forEach(function (t) { corpo.append(cartaoAtendimento(t)); });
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
    ], ficha, 'assinatura', p.nome);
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
          pdf.replaceChildren(el('a', { href: urlDe(blob), download: 'Termo_' + t.data + '.pdf', target: '_blank', className: 'btn primary', textContent: 'Abrir o PDF' }));
        } catch (e) { avisar(e.message); b.disabled = false; b.textContent = 'Baixar PDF'; }
      });
      pdf.append(b);
    }
    mostrar(t.titulo, [
      el('div', { className: 'termo', textContent: t.texto }), area,
      el('p', { className: 'ajuda', textContent: 'Assinado na tela em ' + t.assinado_em + '. ' +
        (t.arquivo_id ? 'O PDF está salvo na nuvem (Drive).' : 'Aguardando envio para a nuvem; o PDF é gerado lá.') }),
      pdf
    ], estado.voltarDetalhe || ficha, 'termo', nomeDe(t.paciente_id));
    var assin = null;
    try { assin = await Cofre.lerArquivo(t.id); } catch (e) { /* bloqueado no meio */ }
    if (assin && estado.tela === 'termo') area.append(el('img', { src: urlDe(assin), alt: 'Assinatura', className: 'assinatura-img' }));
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
      moduloTermos();
    }, 'principal');
    mostrar('Modelo de termo', [
      el('label', { textContent: 'Título', htmlFor: 'm_tit' }), titulo,
      el('label', { textContent: 'Texto', htmlFor: 'm_txt' }), texto,
      el('div', { className: 'linha' }, [salvar, m.id ? botao('Excluir modelo', function () {
        excluir(m, 'Excluir o modelo "' + m.titulo + '"? Termos já assinados não mudam.', moduloTermos);
      }, 'perigo') : null])
    ], moduloTermos, 'formulario', 'Termos');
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
