// Leitor de faixas de referência SEM IA: regras fixas, o mesmo texto dá sempre o mesmo resultado.
// Entende, uma faixa por linha (ou separadas por " | "):
//   "70 a 110 mg/dL", "80-98 fL", "entre 167 e 175", "<15 mm", "até 140", "máximo 1,2", "inferior a 2,15",
//   ">3,9 ng/mL", "2,5 ou +", "=6", "H: 13-17 g/dL", "M: <3,9", "0,1-0,7 mg/dL = baixo risco",
//   "Baixo risco <470 pmol/L", "9-10,5 mg/dL ou 2,2-2,6 mmol/L" (alternativas em outra unidade).
// O que estiver entre parênteses vira observação. Linha só de texto = observação (sem comparação).
// Linha com número que não se encaixa em nenhuma regra = "não entendida" (a profissional ajusta).
var Faixas = (function () {
  'use strict';
  var N = '(\\d+(?:[.,]\\d+)?)';
  var REGRAS = [
    { re: new RegExp('^=\\s*' + N), faz: function (m) { return { min: num(m[1]), max: num(m[1]) }; } },
    { re: new RegExp('(?:entre\\s+)?' + N + '\\s*(?:a|-|–|até|ate|e)\\s*' + N, 'i'), faz: function (m) { return { min: num(m[1]), max: num(m[2]) }; } },
    { re: new RegExp('(?:<=|≤)\\s*' + N), faz: function (m) { return { max: num(m[1]) }; } },
    { re: new RegExp('<\\s*(?:a\\s+)?' + N), faz: function (m) { return { max: num(m[1]), maxAberto: true }; } },
    { re: new RegExp('(?:até|ate|máximo|maximo|max\\.?|hasta)\\s*' + N, 'i'), faz: function (m) { return { max: num(m[1]) }; } },
    { re: new RegExp('(?:inferior a|abaixo de|menor que)\\s*' + N, 'i'), faz: function (m) { return { max: num(m[1]), maxAberto: true }; } },
    { re: new RegExp('(?:>=|≥)\\s*' + N), faz: function (m) { return { min: num(m[1]) }; } },
    { re: new RegExp('>\\s*' + N), faz: function (m) { return { min: num(m[1]), minAberto: true }; } },
    { re: new RegExp('(?:superior a|acima de|maior que)\\s*' + N, 'i'), faz: function (m) { return { min: num(m[1]), minAberto: true }; } },
    { re: new RegExp(N + '\\s*(?:ou\\s*\\+|o\\s*\\+|\\+|ou mais)', 'i'), faz: function (m) { return { min: num(m[1]) }; } },
    { re: new RegExp('(?:a partir de|mínimo|minimo)\\s*' + N, 'i'), faz: function (m) { return { min: num(m[1]) }; } }
  ];
  // Palavras aceitas na unidade (o resto depois do número). Qualquer outra palavra = linha não entendida.
  var PALAVRAS_UNIDADE = /^(de|creatinina|creat\.?|h|hora|horas|dia|fl|mm|mm³|mm3|%|g|mg|mcg|ng|pg|ui|u|mui|mcui|meq|mmol|nmol|pmol|mcmol|µmol|células|milhões)$/i;

  function num(s) { return parseFloat(String(s).replace(',', '.')); }
  function fmt(n) { return String(n).replace('.', ','); }

  // Unidade comparável: "mcg/g de creatinina" e "µg/g creatinina" são a mesma.
  function normUnidade(u) {
    return String(u || '').toLowerCase().replace(/\s+/g, '').replace(/µ|μ/g, 'mc').replace(/^ug/, 'mcg').replace(/micro/g, 'mc')
      .replace(/10[*^x]?6|x10⁶|10⁶/g, 'milhões').replace(/10[*^x]?3|x10³|10³/g, 'mil').replace(/\/ul$/, '/mm³').replace(/\/c[eé]lula$/, '')
      .replace(/de(?=creat)/g, '').replace(/creat\.?(inina)?/g, 'creatinina').replace(/mm3/g, 'mm³').replace(/\.$/, '');
  }

  function linhas(texto) {
    return String(texto || '').split(/\n|\s\|\s|\|/).map(function (l) { return l.trim(); }).filter(Boolean);
  }

  // Uma linha → lista de faixas (mais de uma se houver "ou" entre alternativas) ou {info}/{erro}.
  function lerLinha(original) {
    var obs = [];
    var l = original.replace(/\(([^)]*)\)/g, function (_, d) { obs.push(d.trim()); return ' '; }).replace(/\s+/g, ' ').trim();
    l = l.replace(/(\d) (\d{3})(?!\d)/g, '$1$2');  // "150 000" → 150000
    if (!/\d/.test(l)) return [{ info: original }];
    var sexo = '';
    var ms = l.match(/^(H|M|homem|mulher|homens|mulheres)\s*:\s*/i) || l.match(/^(H|M)\s+(?=[<>≤≥=\d])/);
    if (ms) { sexo = /^h/i.test(ms[1]) ? 'H' : 'M'; l = l.slice(ms[0].length); }
    var rotulo = '';
    var mr = l.match(/\s*=\s*([^\d<>=].*)$/);
    if (mr && /\d/.test(l.slice(0, mr.index))) { rotulo = mr[1].trim(); l = l.slice(0, mr.index).trim(); }
    var partes = l.split(/\s+ou\s+(?=[<>≤≥=\d]|até|ate|máximo|entre)/i);
    var saida = [];
    for (var i = 0; i < partes.length; i++) {
      var f = lerFaixa(partes[i].trim());
      if (!f) return [{ erro: original }];
      if (f.rotulo && rotulo) return [{ erro: original }];
      saida.push(Object.assign(f, { sexo: sexo, rotulo: f.rotulo || rotulo, obs: obs.join('; '), texto: original }));
    }
    return saida;
  }

  function lerFaixa(t) {
    for (var i = 0; i < REGRAS.length; i++) {
      var m = t.match(REGRAS[i].re);
      if (!m) continue;
      var antes = t.slice(0, m.index).replace(/[:\-–\s]+$/, '').trim();
      var depois = t.slice(m.index + m[0].length).trim();
      if (/\d/.test(antes)) return null;
      var unidade = depois.replace(/^[\s\-–]+/, '');
      if (/\d/.test(unidade.replace(/24\s*h|mm³|mm3|1ª/gi, ''))) return null;
      var palavras = unidade.split(/\s+/).filter(Boolean);
      var ok = palavras.every(function (p) { return p.indexOf('/') >= 0 || PALAVRAS_UNIDADE.test(p); });
      if (!ok) return null;
      var f = REGRAS[i].faz(m);
      if (f.min != null && f.max != null && f.min > f.max) return { invertida: true, min: f.min, max: f.max, unidade: unidade, rotulo: antes };
      return Object.assign({ min: null, max: null, minAberto: false, maxAberto: false }, f, { unidade: unidade, rotulo: antes });
    }
    return null;
  }

  function ler(texto) {
    var faixas = [], erros = [], infos = [];
    linhas(texto).forEach(function (l) {
      lerLinha(l).forEach(function (x) {
        if (x.erro) erros.push(x.erro); else if (x.info) infos.push(x.info); else faixas.push(x);
      });
    });
    return { faixas: faixas, erros: erros, infos: infos };
  }

  // Unidade da comparação: a escolhida pela profissional ou a 1ª encontrada na referência (depois no ideal).
  function unidadeDe(m) {
    if (m.unidade) return m.unidade;
    var todas = ler(m.referencia).faixas.concat(ler(m.ideal).faixas);
    for (var i = 0; i < todas.length; i++) if (todas[i].unidade) return todas[i].unidade;
    return '';
  }

  function contem(f, v) {
    return (f.min == null || v > f.min || (v === f.min && !f.minAberto)) &&
           (f.max == null || v < f.max || (v === f.max && !f.maxAberto));
  }

  // Faixas que valem para esta comparação: mesma unidade (faixa sem unidade = unidade do marcador) e mesmo sexo.
  function aplicaveis(faixas, unidade, sexo) {
    var u = normUnidade(unidade);
    var mesmaUnidade = faixas.filter(function (f) { return !f.unidade || !u || normUnidade(f.unidade) === u; });
    var temSexo = mesmaUnidade.some(function (f) { return f.sexo; });
    if (temSexo && !sexo) return { faltaSexo: true, faixas: [] };
    return { faixas: mesmaUnidade.filter(function (f) { return !f.sexo || f.sexo === sexo; }) };
  }

  // Resultado de uma lista (referência ou ideal) para um valor:
  // {rotulo} (faixa com nome), 'dentro' | 'abaixo' | 'acima', 'faltaSexo', 'semFaixa' ou null (lista vazia).
  function avaliarLista(texto, valor, unidade, sexo) {
    var a = aplicaveis(ler(texto).faixas, unidade, sexo);
    if (a.faltaSexo) return { situacao: 'faltaSexo' };
    if (!a.faixas.length) return null;
    var nomeadas = a.faixas.filter(function (f) { return f.rotulo; });
    var simples = a.faixas.filter(function (f) { return !f.rotulo; });
    if (simples.some(function (f) { return contem(f, valor); })) return { situacao: 'dentro' };
    for (var i = 0; i < nomeadas.length; i++) if (contem(nomeadas[i], valor)) return { situacao: 'rotulo', rotulo: nomeadas[i].rotulo };
    if (simples.length) {
      var mins = simples.map(function (f) { return f.min; }).filter(function (x) { return x != null; });
      if (mins.length === simples.length && valor <= Math.min.apply(null, mins)) return { situacao: 'abaixo' };
      return { situacao: 'acima' };
    }
    return { situacao: 'semFaixa' };
  }

  // Resultado final de um valor: referência + ideal, e um resumo com o tom (bom / atencao / alerta / neutro).
  function avaliar(m, valor, sexo) {
    var u = unidadeDe(m);
    var ref = avaliarLista(m.referencia, valor, u, sexo);
    var ide = avaliarLista(m.ideal, valor, u, sexo);
    var resumo, tom;
    if ((ref && ref.situacao === 'faltaSexo') || (ide && ide.situacao === 'faltaSexo')) { resumo = 'Informe o sexo da paciente'; tom = 'neutro'; }
    else if (ref && ref.situacao === 'abaixo') { resumo = 'Abaixo da referência'; tom = 'alerta'; }
    else if (ref && ref.situacao === 'acima') { resumo = 'Acima da referência'; tom = 'alerta'; }
    else if (ide && ide.situacao === 'dentro') { resumo = 'Ideal'; tom = 'bom'; }
    else if (ide && ide.situacao === 'rotulo') { resumo = primeiraMaiuscula(ide.rotulo); tom = BOM.test(ide.rotulo) ? 'bom' : 'atencao'; }
    else if (ide && ide.situacao === 'abaixo') { resumo = 'Abaixo do ideal'; tom = 'atencao'; }
    else if (ide && ide.situacao === 'acima') { resumo = 'Acima do ideal'; tom = 'atencao'; }
    else if (ref && ref.situacao === 'rotulo') { resumo = primeiraMaiuscula(ref.rotulo); tom = BOM.test(ref.rotulo) ? 'bom' : 'atencao'; }
    else if (ref && ref.situacao === 'dentro') { resumo = 'Dentro da referência'; tom = 'bom'; }
    else { resumo = 'Sem faixa para comparar'; tom = 'neutro'; }
    // Nome de faixa (nível de risco etc.) que não virou o resumo aparece junto: "Acima da referência — moderado".
    [ide, ref].forEach(function (x) {
      if (x && x.situacao === 'rotulo' && resumo.toLowerCase().indexOf(x.rotulo.toLowerCase()) < 0) {
        resumo += ' — ' + x.rotulo;
        if (tom === 'bom' && !BOM.test(x.rotulo)) tom = 'atencao';
      }
    });
    return { referencia: ref, ideal: ide, resumo: resumo, tom: tom, unidade: u };
  }
  var BOM = /baixo risco|risco baixo|negativ|rica|ideal|ótimo/i;
  function primeiraMaiuscula(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // Explica uma faixa em português simples (para a conferência).
  function explicar(f) {
    var u = f.unidade ? ' ' + f.unidade : '';
    var t;
    if (f.min != null && f.max != null) t = f.min === f.max ? 'igual a ' + fmt(f.min) + u : 'de ' + fmt(f.min) + ' a ' + fmt(f.max) + u;
    else if (f.max != null) t = (f.maxAberto ? 'menor que ' : 'até ') + fmt(f.max) + u;
    else t = (f.minAberto ? 'maior que ' : 'a partir de ') + fmt(f.min) + u;
    if (f.sexo) t = (f.sexo === 'H' ? 'Homem: ' : 'Mulher: ') + t;
    if (f.rotulo) t += ' → "' + f.rotulo + '"';
    if (f.obs) t += ' (obs.: ' + f.obs + ')';
    return t;
  }

  // Checagens automáticas de um marcador. nivel: 'erro' (precisa ajustar) ou 'aviso' (confira).
  function checar(m, todos) {
    var r = [], u = unidadeDe(m), nu = normUnidade(u);
    var ref = ler(m.referencia), ide = ler(m.ideal);
    function porque(l) {
      return /^\s*\d+(?:[.,]\d+)?\s*[a-zµ%/]*\s*$/i.test(l) ? ' Só um número: diga se é mínimo, máximo ou exato (use <, >, = ou "a").' : '';
    }
    ref.erros.forEach(function (l) { r.push({ nivel: 'erro', texto: 'Referência: não entendi "' + l + '".' + porque(l) }); });
    ide.erros.forEach(function (l) { r.push({ nivel: 'erro', texto: 'Ideal: não entendi "' + l + '".' + porque(l) }); });
    ref.faixas.concat(ide.faixas).forEach(function (f) {
      if (f.invertida) r.push({ nivel: 'erro', texto: 'Faixa invertida: "' + f.texto + '" (o primeiro número é maior que o segundo).' });
    });
    [['Referência', ref], ['Ideal', ide]].forEach(function (par) {
      // Alternativa em outra unidade ("mg/dL ou mmol/L") é normal; o problema é a lista não ter nada na unidade da comparação.
      var naUnidade = par[1].faixas.filter(function (f) { return !f.unidade || !nu || normUnidade(f.unidade) === nu; });
      if (par[1].faixas.length && !naUnidade.length)
        r.push({ nivel: 'aviso', texto: par[0] + ' está em ' + par[1].faixas[0].unidade + ', diferente da unidade da comparação (' + u + '). Assim ela não entra na comparação: confira a unidade.' });
      ['', 'H', 'M'].forEach(function (s) {
        var simples = aplicaveis(par[1].faixas, u, s || 'H').faixas.filter(function (f) { return !f.rotulo && f.sexo === s; });
        if (simples.length > 1) r.push({ nivel: 'aviso', texto: par[0] + ': há ' + simples.length + ' faixas sem nome para o mesmo caso' + (s ? ' (' + (s === 'H' ? 'homem' : 'mulher') + ')' : '') + '. Deixe só uma ou dê um nome a cada (ex.: "= baixo risco").' });
      });
    });
    ['H', 'M'].forEach(function (s) {
      var fr = aplicaveis(ref.faixas, u, s).faixas.filter(function (f) { return !f.rotulo; });
      var fi = aplicaveis(ide.faixas, u, s).faixas.filter(function (f) { return !f.rotulo; });
      if (fr.length !== 1 || fi.length !== 1) return;
      var a = fr[0], b = fi[0];
      var fora = (a.min != null && b.min != null && b.min < a.min) || (a.max != null && b.max != null && b.max > a.max) ||
                 (a.max != null && b.min != null && b.min > a.max) || (a.min != null && b.max != null && b.max < a.min);
      var ja = r.some(function (x) { return x.ideal; });
      if (fora && !ja) r.push({ nivel: 'aviso', ideal: true, texto: 'O ideal sai da faixa de referência (' + explicar(b) + ' x ' + explicar(a) + '). Confira se é isso mesmo.' });
    });
    // Buracos entre faixas com nome (ex.: "0,1-0,7 = baixo" e "0,8-1,1 = leve": 0,75 fica sem nome).
    [['Referência', ref], ['Ideal', ide]].forEach(function (par) {
      ['', 'H', 'M'].forEach(function (s) {
        var fs = par[1].faixas.filter(function (f) { return f.rotulo && f.sexo === s && (!f.unidade || !nu || normUnidade(f.unidade) === nu); })
          .sort(function (a, b) { return (a.min == null ? -Infinity : a.min) - (b.min == null ? -Infinity : b.min); });
        for (var i = 0; i < fs.length - 1; i++) {
          var a = fs[i].max, b = fs[i + 1].min;
          if (a != null && b != null && b > a) r.push({ nivel: 'aviso', texto: par[0] + ': valores entre ' + fmt(a) + ' e ' + fmt(b) + ' não caem em nenhuma faixa com nome ("' + fs[i].rotulo + '" termina em ' + fmt(a) + ', "' + fs[i + 1].rotulo + '" começa em ' + fmt(b) + ').' });
        }
      });
    });
    if (!ref.faixas.length && !ide.faixas.length) r.push({ nivel: 'aviso', texto: 'Nenhuma faixa com número: este marcador não terá comparação automática.' });
    if (todos) {
      var nome = String(m.marcador || '').trim().toLowerCase();
      var iguais = todos.filter(function (o) { return o.id !== m.id && String(o.marcador || '').trim().toLowerCase() === nome; });
      if (iguais.length) r.push({ nivel: 'aviso', texto: 'Há outro marcador com o mesmo nome (' + iguais.map(function (o) { return o.grupo || 'sem grupo'; }).join(', ') + '), com valores ' + (iguais.every(function (o) { return o.referencia === m.referencia && o.ideal === m.ideal; }) ? 'iguais' : 'diferentes') + '.' });
    }
    return r;
  }

  // Valores de teste gerados a partir dos limites: um abaixo de tudo, um entre cada par de limites, um acima.
  function exemplos(m) {
    var u = unidadeDe(m), nu = normUnidade(u);
    var limites = [];
    ler(m.referencia).faixas.concat(ler(m.ideal).faixas).forEach(function (f) {
      if (f.unidade && nu && normUnidade(f.unidade) !== nu) return;
      if (f.min != null) limites.push(f.min);
      if (f.max != null) limites.push(f.max);
    });
    limites = limites.filter(function (x, i) { return limites.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
    if (!limites.length) return [];
    var v = [];
    var menor = limites[0], maior = limites[limites.length - 1];
    v.push(menor > 0 ? arred(menor / 2) : arred(menor - 1));
    limites.forEach(function (x, i) { v.push(x); if (i < limites.length - 1) v.push(arred((x + limites[i + 1]) / 2)); });
    v.push(arred(maior > 0 ? maior * 1.5 : maior + 1));
    return v.filter(function (x, i) { return v.indexOf(x) === i; });
  }
  function arred(x) { return Math.round(x * 1000) / 1000; }

  // Planilha CSV (Excel: separador ";"), com aspas opcionais. Primeira linha = cabeçalho.
  function lerCSV(texto) {
    texto = String(texto).replace(/^﻿/, '');
    var sep = (texto.split('\n')[0].match(/;/g) || []).length >= (texto.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    var linhasCsv = [], campo = '', linha = [], aspas = false;
    for (var i = 0; i < texto.length; i++) {
      var c = texto[i];
      if (aspas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') aspas = false;
        else campo += c;
      } else if (c === '"' && campo === '') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n') { linha.push(campo.replace(/\r$/, '')); linhasCsv.push(linha); linha = []; campo = ''; }
      else campo += c;
    }
    if (campo || linha.length) { linha.push(campo.replace(/\r$/, '')); linhasCsv.push(linha); }
    var cab = (linhasCsv.shift() || []).map(function (h) { return h.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); });
    return linhasCsv.filter(function (l) { return l.some(function (x) { return x.trim(); }); }).map(function (l) {
      var o = {};
      cab.forEach(function (h, i) { o[h] = (l[i] || '').trim(); });
      return o;
    });
  }

  return { ler: ler, avaliar: avaliar, explicar: explicar, checar: checar, exemplos: exemplos, unidadeDe: unidadeDe,
    normUnidade: normUnidade, linhas: linhas, lerCSV: lerCSV, fmt: fmt };
})();
if (typeof module !== 'undefined') module.exports = Faixas;
