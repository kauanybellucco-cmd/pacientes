/** Relatório do comparativo de exames em PDF, para a profissional enviar à paciente.
 *  O app manda o relatório já montado (só textos: o que ela vê na tela); aqui tudo é escapado, vira PDF e fica
 *  guardado na pasta da paciente no Drive (um arquivo por comparativo: gerar de novo substitui o anterior). */
var MAX_LINHAS_RELATORIO_ = 400, MAX_CAMPO_RELATORIO_ = 4000;

function relatorioExame_(p) {
  var d = p && p.dados;
  if (!UUID_.test(String(p.exame_id)) || !UUID_.test(String(p.paciente_id)) || !d || typeof d !== 'object' ||
      !Array.isArray(d.itens) || d.itens.length > MAX_LINHAS_RELATORIO_) throw erro_('Relatório inválido.', 'pedido');
  var pac = lerAba_('Pacientes').filter(function (x) { return x.id === p.paciente_id; })[0];
  if (!pac) throw erro_('A paciente ainda não chegou à nuvem. Aguarde a sincronização e tente de novo.', 'ordem');

  var t = function (s) { return escapar_(String(s == null ? '' : s).slice(0, MAX_CAMPO_RELATORIO_)).replace(/\n/g, '<br>'); };
  var cor = { bom: '#3f4a1f', atencao: '#6b5426', alerta: '#8a2f22', neutro: '#55564d' };
  var fundo = { bom: '#e5ecd6', atencao: '#f3e7c9', alerta: '#f6dcd6', neutro: '#eeeeea' };
  var selo = function (s) {
    if (!s || !s.texto) return '';
    var k = cor[s.tom] ? s.tom : 'neutro';
    return ' <span style="background:' + fundo[k] + ';color:' + cor[k] + ';padding:1px 6px;border-radius:8px;font-size:8.5pt">' + t(s.texto) + '</span>';
  };
  var html = ['<html><head><meta charset="utf-8"></head><body style="font-family:Arial;font-size:10pt;color:#2f3026">',
    '<div style="color:#8a7a4a;font-size:9pt;letter-spacing:2px">KAUANY BELLUCCO</div>',
    '<h2 style="font-family:Georgia;color:#4b5320;margin:4px 0 8px">Comparativo de exames</h2>',
    '<p style="margin:2px 0">Paciente: <b>' + t(pac.nome) + '</b></p>',
    '<p style="margin:2px 0">Exame de ' + t(d.data) + (d.laboratorio ? ' • ' + t(d.laboratorio) : '') + '</p>',
    d.resumo ? '<p style="margin:6px 0;color:#55564d">' + t(d.resumo) + '</p>' : ''];
  var grupo = null;
  d.itens.forEach(function (i) {
    if (!i || typeof i !== 'object') return;
    if (i.grupo !== grupo) {
      if (grupo !== null) html.push('</table>');
      grupo = i.grupo;
      html.push('<h3 style="font-family:Georgia;color:#4b5320;margin:14px 0 4px">' + t(grupo || 'Outros') + '</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:9.5pt;table-layout:fixed">',
        '<col style="width:24%"><col style="width:18%"><col style="width:29%"><col style="width:29%">',
        '<tr style="color:#77786c;font-size:8.5pt"><td>Exame</td><td>Resultado</td><td>Referência</td><td>Ideal</td></tr>');
    }
    html.push('<tr style="border-top:1px solid #e6e2d6;vertical-align:top">',
      '<td style="padding:4px 4px 2px 0"><b>' + t(i.marcador) + '</b></td>',
      '<td style="padding:4px 4px 2px 0"><b>' + t(i.resultado) + '</b>' + (i.anterior ? '<br><span style="color:#77786c;font-size:8.5pt">Anterior: ' + t(i.anterior) + '</span>' : '') + '</td>',
      '<td style="padding:4px 4px 2px 0">' + t(i.referencia) + selo(i.situacaoReferencia) + '</td>',
      '<td style="padding:4px 0 2px 0">' + t(i.ideal) + selo(i.situacaoIdeal) + '</td></tr>');
    if (i.consideracao) html.push('<tr><td colspan="4" style="padding:0 0 6px 0;color:#4b4c42"><i>' + t(i.consideracao) + '</i></td></tr>');
  });
  if (grupo !== null) html.push('</table>');
  if (d.conclusao) html.push('<h3 style="font-family:Georgia;color:#4b5320;margin:16px 0 4px">Conclusão</h3><p>' + t(d.conclusao) + '</p>');
  html.push('<p style="margin-top:18px;color:#999;font-size:8pt">Gerado em ' +
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') + '</p></body></html>');

  var nome = 'Comparativo_exames_' + String(d.dataIso || '').replace(/[^\d-]/g, '') + '_' + p.exame_id.slice(0, 8) + '.pdf';
  var pdf = Utilities.newBlob(html.join(''), 'text/html', 'relatorio.html').getAs('application/pdf').setName(nome);
  return comTrava_(function () {
    var pasta = pastaDoPaciente_(lerAba_('Pacientes').filter(function (x) { return x.id === p.paciente_id; })[0]);
    var antigos = pasta.getFilesByName(nome);
    while (antigos.hasNext()) antigos.next().setTrashed(true);  // gerar de novo substitui (fica na lixeira do Drive)
    var arq = pasta.createFile(pdf);
    return { nome: nome, link: arq.getUrl(), base64: Utilities.base64Encode(pdf.getBytes()) };
  });
}
