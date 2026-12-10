// Leitor de laudos em PDF, SEM IA: tira o texto do PDF (pdf.js, no próprio aparelho) e aplica regras fixas.
// Do laudo só interessa "nome do exame → valor → unidade"; a comparação é feita com a tabela da profissional.
// Nome que o sistema não reconhece, a profissional aponta uma vez qual marcador é, e ele aprende (campo apelidos).
var Laudo = (function () {
  'use strict';

  // Nomes comuns nos laboratórios, pelo nome do marcador (sem acento, minúsculo, sem o que está entre parênteses).
  // Os apelidos que a profissional ensina ficam no próprio marcador e valem junto com estes.
  var APELIDOS = {
    'eritrocitos': ['hemacias', 'globulos vermelhos', 'contagem de hemacias'],
    'vcm': ['v c m', 'volume corpuscular medio'],
    'hcm': ['h c m', 'hemoglobina corpuscular media'],
    'chcm': ['c h c m', 'concentracao de hemoglobina corpuscular media'],
    'leucocitos': ['globulos brancos', 'contagem de leucocitos'],
    'neutrofilos': ['segmentados', 'neutrofilos segmentados'],
    'linfocitos': ['linfocitos tipicos'],
    'plaquetas': ['plaquetas contagem', 'contagem de plaquetas'],
    'ferritina': ['ferritina serica'],
    'b12': ['vitamina b12', 'cobalamina'],
    'acido folico': ['folato', 'acido folico serico'],
    'homocisteina': ['homocisteina total'],
    'glicose jejum': ['glicose', 'glicemia', 'glicemia de jejum', 'glicose em jejum'],
    'hba1c': ['hemoglobina glicada a1c', 'hemoglobina glicada', 'hemoglobina glicosilada', 'glicohemoglobina',
      'hemoglobina glicosilada glicohemoglobina hba1c', 'a1c'],
    'insulina': ['insulina basal', 'insulina jejum', 'insulina em jejum'],
    'homa ir': ['indice homa ir'],
    'homa beta': ['indice homa beta'],
    'ct': ['colesterol total'],
    'hdl': ['colesterol hdl', 'hdl colesterol'],
    'ldl': ['colesterol ldl', 'ldl colesterol'],
    'triglicerides': ['triglicerideos'],
    'pcr ultrassensivel': ['proteina c reativa ultrassensivel', 'pcr us', 'proteina c reativa ultra sensivel'],
    'gama gt': ['gama glutamil transferase', 'gama glutamiltransferase', 'ggt'],
    'tgo': ['transaminase oxalacetica tgo', 'ast', 'tgo ast', 'ast tgo', 'aspartato aminotransferase'],
    'tgp': ['transaminase piruvica tgp', 'alt', 'tgp alt', 'alt tgp', 'alanina aminotransferase'],
    'acido urico': ['acido urico serico'],
    'creatinina no soro': ['creatinina', 'creatinina serica'],
    'tsh': ['hormonio tireoestimulante tsh', 'hormonio tireoestimulante', 'tsh ultrassensivel', 'tireotrofina'],
    't4 livre': ['tiroxina livre t4l', 'tiroxina livre', 't4l'],
    't4 total': ['tiroxina total', 'tiroxina t4'],
    't3 livre': ['triiodotironina livre t3l', 'triiodotironina livre', 't3l'],
    't3 total': ['triiodotironina total', 'triiodotironina t3'],
    't3 reverso': ['t3 reverso rt3', 'rt3'],
    '25 hidroxi d3': ['25 hidroxi vitamina d', 'vitamina d 25 hidroxi', '25 oh vitamina d', 'vitamina d'],
    'pth intacto': ['paratormonio', 'paratormonio intacto', 'pth'],
    'calcio ionico': ['calcio ionizado'],
    'calcio serico': ['calcio', 'calcio total'],
    'magnesio soro': ['magnesio'],
    'potassio': ['potassio serico'],
    'sodio': ['sodio serico']
  };

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function semParenteses(s) { return String(s || '').replace(/\([^)]*\)/g, ' '); }

  // Texto do PDF em linhas (itens agrupados pela altura na página). Roda no navegador.
  async function linhasDoPDF(arquivo) {
    var pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
    var doc = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false, verbosity: 0 }).promise;
    var saida = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var tc = await (await doc.getPage(p)).getTextContent();
      var grupos = [];
      tc.items.forEach(function (it) {
        if (!it.str || !it.str.trim()) return;
        var y = it.transform[5], g = grupos.find(function (x) { return Math.abs(x.y - y) <= 2; });
        if (!g) grupos.push(g = { y: y, itens: [] });
        g.itens.push({ x: it.transform[4], s: it.str.trim() });
      });
      grupos.sort(function (a, b) { return b.y - a.y; }).forEach(function (g) {
        saida.push(g.itens.sort(function (a, b) { return a.x - b.x; }).map(function (i) { return i.s; }).join(' '));
      });
    }
    await doc.destroy();
    return saida;
  }

  var MARCAS = /[☑❎■□✓✔✗✘]|(^|\s)\*(?=\s|$)/g;
  // Linhas de cabeçalho/rodapé que nunca são resultado (não aparecem nem em "outras linhas").
  var RUIDO = /^(end|endere|cnpj|nome|nasc|cpf|rg|solicitante|m[eé]dico|dr|crm|respons|data|coleta|libera|legenda|valores? de refer|intervalo|exame realizado|hash|r\.|rua|av\.|tel|e-?mail|p[aá]g|atendimento|protocolo|os|idade|sexo|conv[eê]nio)\b/i;
  // Linhas de faixa do próprio laboratório (idade, gestação, risco...): não são resultado.
  var FAIXA_LAB = /^(de|ate|até|acima|abaixo|adultos?|crian[cç]as?|gestantes?|pedi[aá]tricos?|homem|homens|mulher|mulheres|masculino|feminino|inferior|superior|normal|pr[eé]-?diabetes|diabetes|idosos|primeiro|segundo|terceiro|\d+º|risco|bom controle|diagn[oó]stico|menor|maior|para menores|os valores|n[ií]veis)(?![a-zà-ú])/i;
  var IGNORAR_TITULO = /^(material|m[eé]todo|notas?|valor|intervalo|resultado|legenda|refer[eê]ncia|obs|hash|p[aá]g|liberado|assinado|exame realizado|\*|-)/i;
  var NAO_UNIDADE = /^(a|à|de|ate|até|e|ou|vide|-|–)$/i;

  // Linhas → resultados encontrados. Regra: nome, depois um número sozinho (o valor), depois a unidade.
  // "Resultado: valor" usa o título acima (ex.: "ÁCIDO ÚRICO" / "Resultado: 4,5 mg/dL").
  function extrair(linhas) {
    // Número a número (um mesmo laudo pode ter "5.20" no resultado e "5,7%" no texto de referência):
    // com vírgula → vírgula é decimal ("13,9"; "7.250,5"). Só com ponto → decimal ("13.99"), a não ser que pareça
    // milhar ("7.250", "250.000") num laudo que não usa ponto decimal com 1 ou 2 casas.
    var pontoDecimal = linhas.some(function (l) { return /(^|[\s:])\d+\.\d{1,2}(?=\s|$)/.test(l); });
    function num(s) {
      s = s.replace(/\s/g, '');
      if (s.indexOf(',') >= 0) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
      if (!pontoDecimal && /^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, ''));
      return parseFloat(s);
    }
    var achados = [], titulo = '', coletas = [];
    linhas.forEach(function (bruta, posicao) {
      var l = bruta.replace(MARCAS, ' ').replace(/\s+/g, ' ').trim();
      if (!l) return;
      // "Data Coleta: 12/03/2026 08:10" / "Coleta: 12/03/2026": data da coleta (a data que separa as leituras).
      var dc = l.match(/colet\w*\D{0,25}?(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?!\d)/i);
      if (dc) {
        var ano = dc[3].length === 2 ? '20' + dc[3] : dc[3];
        coletas.push({ posicao: posicao, data: ano + '-' + ('0' + dc[2]).slice(-2) + '-' + ('0' + dc[1]).slice(-2) });
        return;
      }
      var m = l.match(/(^|[\s:.])(\d[\d.,]*)(?=\s|$)/);
      var nome = m ? l.slice(0, m.index + m[1].length).replace(/[\s:.]+$/, '').trim() : '';
      if (!m || !/([a-zà-ú].*){2}/i.test(nome) || RUIDO.test(nome) || FAIXA_LAB.test(nome)) {
        if (!m && /[a-zà-ú]{2,}/i.test(l) && l.length < 90 && !IGNORAR_TITULO.test(l)) titulo = l;
        return;
      }
      var resto = l.slice(m.index + m[0].length).trim().split(' ');
      var unidade = resto[0] && !NAO_UNIDADE.test(resto[0]) && (!/^\d/.test(resto[0]) || /^10[*^x]\d/.test(resto[0])) ? resto[0] : '';
      var generico = /^resultado$/i.test(nome);
      var base = { nome: generico ? titulo : nome, titulo: titulo, linha: bruta, posicao: posicao };
      achados.push(Object.assign({}, base, { valor: num(m[2]), texto: m[2], unidade: unidade }));
      // "Segmentados 58,9 % 4.270 /mm³ ...": segundo valor (absoluto) na mesma linha.
      if (unidade === '%' && resto[1] && /^\d[\d.,]*$/.test(resto[1]) && /^\//.test(resto[2] || ''))
        achados.push(Object.assign({}, base, { valor: num(resto[1]), texto: resto[1], unidade: resto[2] }));
    });
    datarResultados(achados, coletas);
    var lab = linhas.find(function (l) { return /laborat[oó]rio|lab\b/i.test(l) && l.length < 80; }) || '';
    return { resultados: achados, laboratorio: lab.trim() };
  }

  // Data da coleta de cada resultado. Há laudos com a coleta no cabeçalho (vale para o que vem depois) e laudos com
  // a coleta no rodapé de cada exame (vale para o que veio antes). Decide pelo lado em que sobram menos resultados.
  function datarResultados(achados, coletas) {
    if (!coletas.length) return;
    var antesDaPrimeira = achados.filter(function (r) { return r.posicao < coletas[0].posicao; }).length;
    var depoisDaUltima = achados.filter(function (r) { return r.posicao > coletas[coletas.length - 1].posicao; }).length;
    var rodape = depoisDaUltima < antesDaPrimeira;
    achados.forEach(function (r) {
      var c = null;
      if (rodape) c = coletas.find(function (x) { return x.posicao > r.posicao; }) || coletas[coletas.length - 1];
      else for (var i = 0; i < coletas.length; i++) { if (coletas[i].posicao < r.posicao) c = coletas[i]; else break; }
      r.data = (c || coletas[0]).data;
    });
  }

  // Índice de nomes → marcadores (nome, nome sem parênteses, apelidos padrão e apelidos ensinados).
  function indice(marcadores) {
    var idx = new Map();
    function por(chave, m) { chave = norm(chave); if (!chave) return; if (!idx.has(chave)) idx.set(chave, []); if (idx.get(chave).indexOf(m) < 0) idx.get(chave).push(m); }
    marcadores.forEach(function (m) {
      var base = norm(semParenteses(m.marcador));
      por(m.marcador, m); por(base, m);
      (APELIDOS[base] || []).forEach(function (a) { por(a, m); });
      String(m.apelidos || '').split('\n').forEach(function (a) { por(a, m); });
    });
    return idx;
  }

  function mesmaUnidade(a, b) {
    var na = Faixas.normUnidade(a), nb = Faixas.normUnidade(b);
    if (!na || !nb) return null;
    if (na === nb) return true;
    var pct = function (x) { return x.indexOf('%') >= 0; };
    if (pct(na) !== pct(nb)) return false;  // % x valor absoluto: com certeza diferente
    return null;                             // outra grafia: não dá para dizer
  }

  // Para cada resultado, o marcador da tabela (ou candidatos, se houver dúvida).
  function reconhecer(resultados, marcadores) {
    var idx = indice(marcadores), usados = new Set();
    return resultados.map(function (r) {
      var tentativas = [r.nome].concat(r.nome.split(/\s+-\s+|,\s*/));
      var doTitulo = r.titulo && r.titulo !== r.nome ? [r.titulo + ' ' + r.nome, r.titulo] : [];
      var cand = [], viaTitulo = false;
      tentativas.concat(doTitulo).some(function (t, i) {
        cand = (idx.get(norm(semParenteses(t))) || idx.get(norm(t)) || []).slice();
        viaTitulo = i >= tentativas.length;
        return cand.length;
      });
      // Pelo título só vale se o marcador ainda não apareceu (senão é uma linha qualquer do mesmo exame).
      // (Cada data de coleta é uma leitura própria: o mesmo marcador pode aparecer uma vez em cada data.)
      var usado = function (m) { return usados.has(m.id + '|' + (r.data || '')); };
      if (viaTitulo) cand = cand.filter(function (m) { return !usado(m); });
      if (cand.length > 1) {
        var porUnidade = cand.filter(function (m) { return mesmaUnidade(r.unidade, Faixas.unidadeDe(m)) === true; });
        if (!porUnidade.length) porUnidade = cand.filter(function (m) { return mesmaUnidade(r.unidade, Faixas.unidadeDe(m)) !== false; });
        if (porUnidade.length) cand = porUnidade;
      } else if (cand.length === 1 && mesmaUnidade(r.unidade, Faixas.unidadeDe(cand[0])) === false) {
        cand = [];  // ex.: "Neutrófilos %" casou só com o marcador em /mm³: melhor não chutar
      }
      var escolhido = cand.length === 1 && !usado(cand[0]) ? cand[0] : null;
      if (escolhido) usados.add(escolhido.id + '|' + (r.data || ''));
      return Object.assign({}, r, { marcador: escolhido, candidatos: cand, repetido: cand.length === 1 && !escolhido });
    });
  }

  // Unidade do laudo x unidade da tabela: aviso quando a grafia é diferente (a profissional confere).
  function avisoUnidade(r, m) {
    if (!m || !r.unidade) return '';
    var u = Faixas.unidadeDe(m);
    return u && Faixas.normUnidade(u) !== Faixas.normUnidade(r.unidade) ? 'Laudo em ' + r.unidade + ', sua tabela em ' + u + ': confira se é a mesma unidade.' : '';
  }

  return { linhasDoPDF: linhasDoPDF, extrair: extrair, reconhecer: reconhecer, avisoUnidade: avisoUnidade, norm: norm };
})();
if (typeof module !== 'undefined') module.exports = Laudo;
