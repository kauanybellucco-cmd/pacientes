/* Página da paciente: abre o questionário pelo código do link, mostra as perguntas e envia respostas e fotos.
   Nada fica guardado no aparelho da paciente. Fotos são reduzidas antes de enviar. */
(function () {
  'use strict';
  var tela = document.getElementById('q');
  var codigo = (location.hash.match(/c=([0-9a-f]{32})/) || [])[1] || '';

  function el(tag, props, filhos) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]); });
    (filhos || []).forEach(function (f) { if (f) n.append(f); });
    return n;
  }
  function mostrar(nos) { tela.replaceChildren(el('section', { className: 'card' }, nos)); window.scrollTo(0, 0); }
  function mensagem(titulo, texto) {
    mostrar([el('h1', { className: 'q-titulo', textContent: titulo }), el('p', { className: 'q-texto', textContent: texto })]);
  }

  async function chamar(corpo) {
    var r;
    try {
      r = await fetch(NUVEM.url, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        credentials: 'omit', cache: 'no-store', redirect: 'follow' });
    } catch (e) { throw new Error('Sem conexão. Confira a internet e tente de novo.'); }
    var d;
    try { d = await r.json(); } catch (e) { throw new Error('Não foi possível falar com o servidor. Tente de novo em instantes.'); }
    if (d.erro) { var x = new Error(d.erro); x.codigo = d.codigo; throw x; }
    return d;
  }

  function reduzir(arquivo) {
    return new Promise(function (ok, erro) {
      var img = new Image(), u = URL.createObjectURL(arquivo);
      img.onload = function () {
        URL.revokeObjectURL(u);
        var esc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * esc); c.height = Math.round(img.naturalHeight * esc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(u); erro(new Error('Não consegui abrir uma das fotos. Use fotos JPG ou PNG.')); };
      img.src = u;
    });
  }

  function campo(pg, valores, fotos) {
    var rotulo = el('label', { textContent: pg.texto + (pg.obrigatoria ? ' *' : '') });
    var corpo;
    if (pg.tipo === 'textarea' || pg.tipo === 'texto') {
      corpo = pg.tipo === 'textarea' ? el('textarea', { rows: 4 }) : el('input', { type: 'text' });
      corpo.maxLength = 5000;
      corpo.oninput = function () { valores[pg.id] = corpo.value; };
    } else if (pg.tipo === 'escolha' || pg.tipo === 'simnao' || pg.tipo === 'escala') {
      var ops = pg.tipo === 'simnao' ? ['Sim', 'Não'] : pg.tipo === 'escala' ? ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] : pg.opcoes;
      corpo = el('div', { className: 'q-opcoes' + (pg.tipo === 'escala' ? ' q-escala' : '') }, ops.map(function (o) {
        return el('button', { type: 'button', className: 'chip', textContent: o, onclick: function () {
          valores[pg.id] = o;
          [].forEach.call(corpo.children, function (b) { b.classList.toggle('ativo', b.textContent === o); });
        } });
      }));
    } else if (pg.tipo === 'multipla') {
      valores[pg.id] = [];
      corpo = el('div', { className: 'q-opcoes' }, pg.opcoes.map(function (o) {
        var b = el('button', { type: 'button', className: 'chip', textContent: o, onclick: function () {
          var i = valores[pg.id].indexOf(o);
          if (i >= 0) valores[pg.id].splice(i, 1); else valores[pg.id].push(o);
          b.classList.toggle('ativo', i < 0);
        } });
        return b;
      }));
    } else if (pg.tipo === 'fotos') {
      fotos[pg.id] = [];
      var max = pg.maximo || 4;
      var previas = el('div', { className: 'q-fotos' });
      var entrada = el('input', { type: 'file', accept: 'image/*', multiple: true, className: 'q-arquivo' });
      var botaoFoto = el('button', { type: 'button', className: 'btn', textContent: '+ Adicionar foto', onclick: function () { entrada.click(); } });
      function desenhar() {
        previas.replaceChildren.apply(previas, fotos[pg.id].map(function (f, i) {
          return el('div', { className: 'q-foto' }, [el('img', { src: f.url, alt: 'Foto ' + (i + 1) }),
            el('button', { type: 'button', className: 'q-remover', textContent: '×', 'aria-label': 'Remover foto', onclick: function () {
              URL.revokeObjectURL(f.url); fotos[pg.id].splice(i, 1); desenhar();
            } })]);
        }));
        botaoFoto.hidden = fotos[pg.id].length >= max;
      }
      entrada.onchange = function () {
        [].slice.call(entrada.files, 0, max - fotos[pg.id].length).forEach(function (a) { fotos[pg.id].push({ arquivo: a, url: URL.createObjectURL(a) }); });
        entrada.value = ''; desenhar();
      };
      corpo = el('div', {}, [previas, botaoFoto, entrada, el('div', { className: 'hint', textContent: 'Até ' + max + ' fotos.' + (pg.obrigatoria ? '' : ' Opcional.') })]);
    }
    return el('div', { className: 'field full q-pergunta' }, [rotulo, pg.ajuda ? el('div', { className: 'hint', textContent: pg.ajuda }) : null, corpo]);
  }

  function respondida(pg, valores, fotos) {
    if (pg.tipo === 'fotos') return fotos[pg.id].length > 0;
    if (pg.tipo === 'multipla') return valores[pg.id].length > 0;
    return String(valores[pg.id] || '').trim() !== '';
  }

  async function iniciar() {
    if (!codigo) return mensagem('Link incompleto', 'Abra o link exatamente como recebeu da profissional.');
    var q;
    try { q = await chamar({ acao: 'questionario', codigo: codigo }); }
    catch (e) { return mensagem(e.codigo === 'respondido' ? 'Tudo certo!' : 'Não foi possível abrir', e.message); }

    var valores = {}, fotos = {};
    var consentimento = el('input', { type: 'checkbox', id: 'q_ok' });
    var enviarBtn = el('button', { type: 'submit', className: 'btn primary', textContent: 'Enviar respostas' });
    var form = el('form', { className: 'formulario' }, [
      el('div', { className: 'eyebrow', textContent: 'Questionário' }),
      el('h1', { className: 'q-titulo', textContent: q.titulo }),
      el('p', { className: 'q-texto', textContent: (q.nome ? 'Olá, ' + q.nome + '! ' : 'Olá! ') +
        'Suas respostas ajudam a preparar o seu atendimento. Leva poucos minutos.' }),
      el('div', { className: 'fields' }, q.perguntas.map(function (pg) { return campo(pg, valores, fotos); })),
      el('label', { className: 'q-consentimento', htmlFor: 'q_ok' }, [consentimento,
        el('span', { textContent: 'Autorizo o uso destas respostas e fotos pela profissional, só para o meu atendimento. ' +
          'Elas ficam guardadas com segurança e não são compartilhadas.' })]),
      el('div', { className: 'form-footer' }, [el('small', { textContent: '* obrigatório' }), el('div', { className: 'actions' }, [enviarBtn])])
    ]);
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      var falta = q.perguntas.filter(function (pg) { return pg.obrigatoria && !respondida(pg, valores, fotos); })[0];
      if (falta) return alert('Responda: ' + falta.texto);
      if (!consentimento.checked) return alert('Para enviar, marque a autorização no final.');
      enviarBtn.disabled = true; enviarBtn.textContent = 'Enviando...';
      try {
        var lista = [];
        for (var id in fotos) for (var i = 0; i < fotos[id].length; i++) lista.push({ pergunta: id, base64: await reduzir(fotos[id][i].arquivo) });
        await chamar({ acao: 'responderQuestionario', codigo: codigo, respostas: valores, fotos: lista });
        mensagem('Obrigada!', 'Suas respostas foram enviadas para a profissional. Você já pode fechar esta página.');
      } catch (e) {
        if (e.codigo === 'respondido' || e.codigo === 'vencido' || e.codigo === 'link') return mensagem('Não foi possível enviar', e.message);
        enviarBtn.disabled = false; enviarBtn.textContent = 'Enviar respostas';
        alert(e.message + ' Suas respostas continuam aqui: é só tentar de novo.');
      }
    };
    mostrar([form]);
  }
  iniciar();
})();
