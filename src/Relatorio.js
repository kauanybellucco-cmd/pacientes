/** Relatório do comparativo de exames em PDF, para a profissional enviar à paciente.
 *  O app manda o relatório já montado (só textos: o que ela vê na tela). O PDF é montado num Google Docs em A4
 *  (margens fixas, colunas com largura fixa, textos justificados), exportado e o Docs vai para a lixeira.
 *  O PDF fica guardado na pasta da paciente no Drive (um por comparativo: gerar de novo substitui o anterior). */
var MAX_LINHAS_RELATORIO_ = 400, MAX_CAMPO_RELATORIO_ = 4000;

// A4 em pontos e margens (2 cm nas laterais, 1,8 cm em cima e embaixo).
var A4_ = { largura: 595.28, altura: 841.89, lado: 56.7, topo: 51 };
var COR_ = { oliva: '#4b5320', ouro: '#8a7a4a', texto: '#2f3026', cinza: '#77786c', linha: '#e6e2d6', cabecalho: '#f4f1e8' };
var SELO_ = {
  bom: { cor: '#3f4a1f', fundo: '#e5ecd6' }, atencao: { cor: '#6b5426', fundo: '#f3e7c9' },
  alerta: { cor: '#8a2f22', fundo: '#f6dcd6' }, neutro: { cor: '#55564d', fundo: '#eeeeea' }
};

function relatorioExame_(p) {
  var d = p && p.dados;
  if (!UUID_.test(String(p.exame_id)) || !UUID_.test(String(p.paciente_id)) || !d || typeof d !== 'object' ||
      !Array.isArray(d.itens) || d.itens.length > MAX_LINHAS_RELATORIO_) throw erro_('Relatório inválido.', 'pedido');
  var pac = lerAba_('Pacientes').filter(function (x) { return x.id === p.paciente_id; })[0];
  if (!pac) throw erro_('A paciente ainda não chegou à nuvem. Aguarde a sincronização e tente de novo.', 'ordem');

  var nome = 'Comparativo_exames_' + String(d.dataIso || '').replace(/[^\d-]/g, '') + '_' + p.exame_id.slice(0, 8) + '.pdf';
  var pdf = pdfDoRelatorio_(d, pac.nome).setName(nome);
  return comTrava_(function () {
    var pasta = pastaDoPaciente_(lerAba_('Pacientes').filter(function (x) { return x.id === p.paciente_id; })[0]);
    var antigos = pasta.getFilesByName(nome);
    while (antigos.hasNext()) antigos.next().setTrashed(true);  // gerar de novo substitui (fica na lixeira do Drive)
    var arq = pasta.createFile(pdf);
    return { nome: nome, link: arq.getUrl(), base64: Utilities.base64Encode(pdf.getBytes()) };
  });
}

/** Monta o relatório num Google Docs A4 e devolve o PDF. Todo texto entra como texto (nada é interpretado). */
function pdfDoRelatorio_(d, nomePaciente) {
  var txt = function (s) { return String(s == null ? '' : s).slice(0, MAX_CAMPO_RELATORIO_); };
  var doc = DocumentApp.create('relatorio-temporario');
  var arquivo = DriveApp.getFileById(doc.getId());
  try {
    var body = doc.getBody();
    body.setPageWidth(A4_.largura).setPageHeight(A4_.altura)
      .setMarginLeft(A4_.lado).setMarginRight(A4_.lado).setMarginTop(A4_.topo).setMarginBottom(A4_.topo);
    var util = A4_.largura - 2 * A4_.lado;  // largura útil da página
    var estilo = {};
    estilo[DocumentApp.Attribute.FONT_FAMILY] = 'Arial';
    estilo[DocumentApp.Attribute.FONT_SIZE] = 10;
    estilo[DocumentApp.Attribute.FOREGROUND_COLOR] = COR_.texto;
    body.setAttributes(estilo);

    function paragrafo(texto, o) {
      o = o || {};
      var par = body.appendParagraph(txt(texto));
      par.setAlignment(o.alinhamento || DocumentApp.HorizontalAlignment.LEFT)
        .setSpacingBefore(o.antes || 0).setSpacingAfter(o.depois == null ? 2 : o.depois).setLineSpacing(1.15);
      var t = par.editAsText();
      if (texto) {
        t.setFontFamily(o.fonte || 'Arial').setFontSize(o.tamanho || 10).setForegroundColor(o.cor || COR_.texto).setBold(!!o.negrito).setItalic(!!o.italico);
      }
      return par;
    }
    function rotuloEValor(rotulo, valor) {
      var par = paragrafo(rotulo + valor, { depois: 1 });
      if (valor) par.editAsText().setBold(rotulo.length, rotulo.length + txt(valor).length - 1, true);
    }

    // Cabeçalho
    paragrafo('KAUANY BELLUCCO', { tamanho: 8.5, cor: COR_.ouro, depois: 0 });
    paragrafo('Comparativo de exames', { fonte: 'Georgia', tamanho: 18, cor: COR_.oliva, depois: 6 });
    rotuloEValor('Paciente: ', txt(nomePaciente));
    rotuloEValor('Exame de ', txt(d.data) + (d.laboratorio ? ' • ' + txt(d.laboratorio) : ''));
    if (d.resumo) paragrafo(d.resumo, { cor: COR_.cinza, antes: 4, depois: 4 });

    // Grupos: tabela de 4 colunas (larguras fixas, iguais em todas as tabelas) + considerações justificadas.
    var larguras = [util * 0.24, util * 0.29, util * 0.29, util * 0.18];
    var grupos = [];
    d.itens.forEach(function (i) {
      if (!i || typeof i !== 'object') return;
      var g = grupos[grupos.length - 1];
      if (!g || g.nome !== (i.grupo || '')) grupos.push(g = { nome: i.grupo || '', itens: [] });
      g.itens.push(i);
    });
    grupos.forEach(function (g) {
      paragrafo(g.nome || 'Outros', { fonte: 'Georgia', tamanho: 13, cor: COR_.oliva, antes: 12, depois: 4 });
      var linhas = [['Exame', 'Referência', 'Ideal', 'Resultado']].concat(g.itens.map(function () { return ['', '', '', '']; }));
      var tabela = body.appendTable(linhas);
      tabela.setBorderColor(COR_.linha).setBorderWidth(0.5);
      larguras.forEach(function (w, c) { tabela.setColumnWidth(c, w); });
      for (var c = 0; c < 4; c++) {
        var h = tabela.getCell(0, c);
        h.setBackgroundColor(COR_.cabecalho);
        h.editAsText().setFontSize(8.5).setForegroundColor(COR_.cinza).setBold(false);
      }
      g.itens.forEach(function (i, n) {
        var linha = tabela.getRow(n + 1);
        celula(linha.getCell(0), [{ t: i.marcador, negrito: true }]);
        celula(linha.getCell(1), [{ t: i.referencia }].concat(i.situacaoReferencia ? [{ selo: i.situacaoReferencia, novaLinha: true }] : []));
        celula(linha.getCell(2), [{ t: i.ideal }].concat(i.situacaoIdeal ? [{ selo: i.situacaoIdeal, novaLinha: true }] : []));
        celula(linha.getCell(3), [{ t: i.resultado, negrito: true }].concat(i.anterior ? [{ t: 'Anterior: ' + i.anterior, pequeno: true, novaLinha: true }] : []));
      });
      for (var r = 0; r < tabela.getNumRows(); r++) {
        for (var k = 0; k < 4; k++) {
          tabela.getCell(r, k).setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(4).setPaddingRight(4)
            .setVerticalAlignment(DocumentApp.VerticalAlignment.TOP);
        }
      }
      var comTexto = g.itens.filter(function (i) { return String(i.consideracao || '').trim(); });
      if (comTexto.length) {
        paragrafo('Considerações', { tamanho: 9, cor: COR_.cinza, antes: 6, depois: 2 });
        comTexto.forEach(function (i) {
          var rot = txt(i.marcador) + ': ';
          var par = paragrafo(rot + txt(i.consideracao).trim(), { alinhamento: DocumentApp.HorizontalAlignment.JUSTIFY, depois: 4 });
          par.editAsText().setBold(0, rot.length - 1, true);
        });
      }
    });

    if (String(d.conclusao || '').trim()) {
      paragrafo('Conclusão', { fonte: 'Georgia', tamanho: 13, cor: COR_.oliva, antes: 14, depois: 4 });
      txt(d.conclusao).trim().split(/\n+/).forEach(function (l) {
        paragrafo(l, { alinhamento: DocumentApp.HorizontalAlignment.JUSTIFY, depois: 4 });
      });
    }
    if (String(d.anotacoes || '').trim()) {
      paragrafo('Anotações da profissional', { fonte: 'Georgia', tamanho: 13, cor: COR_.oliva, antes: 14, depois: 4 });
      txt(d.anotacoes).trim().split(/\n+/).forEach(function (l) {
        paragrafo(l, { alinhamento: DocumentApp.HorizontalAlignment.JUSTIFY, depois: 4 });
      });
    }
    paragrafo('Gerado em ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'),
      { tamanho: 7.5, cor: '#999999', antes: 16 });
    // O Docs começa com um parágrafo vazio: tira para o título ficar no topo.
    var primeiro = body.getChild(0);
    if (primeiro.getType() === DocumentApp.ElementType.PARAGRAPH && !primeiro.asParagraph().getText()) primeiro.removeFromParent();

    doc.saveAndClose();
    return arquivo.getAs('application/pdf');
  } finally {
    arquivo.setTrashed(true);
  }

  // Conteúdo de uma célula: partes em sequência; novaLinha abre um parágrafo; selo = texto com fundo colorido.
  function celula(cel, partes) {
    var par = cel.getChild(0).asParagraph();
    partes.forEach(function (x, n) {
      if (x.novaLinha && n > 0) par = cel.appendParagraph('');
      par.setSpacingAfter(0).setSpacingBefore(x.novaLinha ? 2 : 0).setLineSpacing(1.1);
      var texto = x.selo ? ' ' + txt(x.selo.texto) + ' ' : txt(x.t);
      if (!texto) return;
      var t = par.appendText(texto);
      t.setFontFamily('Arial').setFontSize(x.pequeno || x.selo ? 8.5 : 9.5).setBold(!!x.negrito)
        .setForegroundColor(x.pequeno ? COR_.cinza : COR_.texto).setBackgroundColor(null);
      if (x.selo) {
        var s = SELO_[x.selo.tom] || SELO_.neutro;
        t.setForegroundColor(s.cor).setBackgroundColor(s.fundo);
      }
    });
  }
}

/** Rodar UMA VEZ no editor do Apps Script (menu: escolher esta função e "Executar"): autoriza o Google Docs, usado para
 *  montar o PDF em A4, e cria na raiz do seu Drive um exemplo com dados fictícios ("Exemplo comparativo A4 (teste).pdf"),
 *  para você conferir o visual. Pode apagar o exemplo depois. */
function autorizarRelatorioA4() {
  var exemplo = {
    data: '05/12/2026', laboratorio: 'Laboratório exemplo', conclusao: 'Exemplo de conclusão com orientações gerais. ' +
      'Este texto fica justificado, alinhado às margens da página A4, mesmo quando ocupa várias linhas do relatório.',
    resumo: 'Referência: 3 dentro • Ideal: 1 no ideal, 1 abaixo, 1 acima',
    itens: [
      { grupo: 'Hemograma e leucograma', marcador: 'Hemoglobina', resultado: '12,4 g/dL', anterior: '12,1 ↑ (01/06/2026)',
        referencia: 'H: 13-17 g/dL / M: 12-15,5 g/dL', ideal: 'H: 14 a 16 / M: 13,5 a 15,5',
        situacaoReferencia: { texto: 'Dentro', tom: 'bom' }, situacaoIdeal: { texto: 'Abaixo', tom: 'atencao' },
        consideracao: 'Exemplo de consideração: valor dentro da referência do laboratório, porém abaixo do ideal. ' +
          'O texto fica justificado, com as duas margens alinhadas.' },
      { grupo: 'Hemograma e leucograma', marcador: 'VCM', resultado: '90,1 fL', referencia: '80-98 fL', ideal: '88 a 92',
        situacaoReferencia: { texto: 'Dentro', tom: 'bom' }, situacaoIdeal: { texto: 'No ideal', tom: 'bom' } },
      { grupo: 'Perfil metabólico e cardiovascular', marcador: 'Glicose jejum', resultado: '92 mg/dL', referencia: '70 a 110 mg/dL',
        ideal: '75-90 (<100 mg/dL em DM)', situacaoReferencia: { texto: 'Dentro', tom: 'bom' }, situacaoIdeal: { texto: 'Acima', tom: 'atencao' } }
    ]
  };
  DriveApp.createFile(pdfDoRelatorio_(exemplo, 'Paciente Exemplo (fictícia)').setName('Exemplo comparativo A4 (teste).pdf'));
}
