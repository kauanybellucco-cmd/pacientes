/** Rode uma vez pelo editor. Pode rodar de novo: só cria o que estiver faltando. */
function setup() {
  var props = PropertiesService.getScriptProperties();

  var pasta;
  if (props.getProperty('PASTA_ID')) {
    pasta = DriveApp.getFolderById(props.getProperty('PASTA_ID'));
  } else {
    pasta = DriveApp.createFolder(APP.pastaRaiz);
    props.setProperty('PASTA_ID', pasta.getId());
  }

  var ss;
  if (props.getProperty('PLANILHA_ID')) {
    ss = SpreadsheetApp.openById(props.getProperty('PLANILHA_ID'));
  } else {
    ss = SpreadsheetApp.create(APP.planilha);
    DriveApp.getFileById(ss.getId()).moveTo(pasta);
    props.setProperty('PLANILHA_ID', ss.getId());
  }

  tabelas_().forEach(function (chave) { garantirAba_(ss, tabela_(chave).aba, colunas_(chave)); });

  if (lerAba_('Termos_Modelos').length === 0) {
    var agora = new Date().toISOString();
    inserir_('Termos_Modelos', {
      id: Utilities.getUuid(), criado_em: agora, atualizado_em: agora, sincronizado_em: String(Date.now()),
      titulo: 'Consentimento para procedimento (MODELO - revisar)',
      texto: 'Eu, {{nome}}, CPF {{cpf}}, declaro que fui informado(a) sobre o procedimento, ' +
        'seus riscos, cuidados e resultados esperados, que tive a oportunidade de tirar dúvidas ' +
        'e que as informações de saúde que prestei são verdadeiras. Autorizo a realização do procedimento.\n\n' +
        'Data: {{data}}'
    });
  }
  Logger.log('Base criada: ' + ss.getUrl());
}

function garantirAba_(ss, nome, colunas) {
  garantirColunas_(ss.getSheetByName(nome) || ss.insertSheet(nome), colunas);
}

/** Cópia da base. Rode agendarBackup() uma vez para repetir toda semana. */
function fazerBackup() {
  var props = PropertiesService.getScriptProperties();
  var raiz = DriveApp.getFolderById(props.getProperty('PASTA_ID'));
  var it = raiz.getFoldersByName('Backups');
  var destino = it.hasNext() ? it.next() : raiz.createFolder('Backups');
  var carimbo = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd_HHmm');
  DriveApp.getFileById(props.getProperty('PLANILHA_ID')).makeCopy('backup_' + carimbo, destino);
}

function agendarBackup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'fazerBackup') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('fazerBackup').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(20).create();
}
