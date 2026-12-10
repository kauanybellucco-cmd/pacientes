/** Acesso à planilha. As colunas são localizadas pelo nome no cabeçalho. */
function aba_(nome) {
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID');
  if (!id) throw new Error('Base ainda não criada. Rode setup() no editor.');
  return SpreadsheetApp.openById(id).getSheetByName(nome);
}

function lerAba_(nome) {
  var valores = aba_(nome).getDataRange().getDisplayValues();
  var cab = valores.shift() || [];
  return valores.map(function (linha) {
    var o = {};
    cab.forEach(function (c, i) { o[c] = linha[i]; });
    return o;
  }).filter(function (o) { return o.id; });
}

// O apóstrofo força texto: preserva zeros do CPF e impede que algo digitado vire fórmula.
function celula_(v) {
  return v === undefined || v === null || v === '' ? '' : "'" + String(v);
}

function inserir_(nome, obj) {
  var aba = aba_(nome);
  var cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getDisplayValues()[0];
  aba.appendRow(cab.map(function (c) { return celula_(obj[c]); }));
}

function atualizar_(nome, id, obj) {
  var aba = aba_(nome);
  var valores = aba.getDataRange().getDisplayValues();
  var cab = valores[0];
  var colId = cab.indexOf('id');
  for (var i = 1; i < valores.length; i++) {
    if (valores[i][colId] === id) {
      var linha = cab.map(function (c, j) {
        return celula_(Object.prototype.hasOwnProperty.call(obj, c) ? obj[c] : valores[i][j]);
      });
      aba.getRange(i + 1, 1, 1, linha.length).setValues([linha]);
      return;
    }
  }
  throw new Error('Registro não encontrado.');
}

/** Colunas de cada tabela na planilha (iguais aos ids de campo do app). */
function colunas_(chave) {
  var t = tabela_(chave);
  return ['id'].concat(t.comPaciente ? ['paciente_id'] : []).concat(t.servidor).concat(t.campos)
    .concat(['criado_em', 'atualizado_em', 'excluido_em', 'sincronizado_em']);
}

/** Aba da tabela, criada e completada se preciso. */
function abaGarantida_(chave) {
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID');
  if (!id) throw new Error('Base ainda não criada. Rode setup() no editor.');
  var ss = SpreadsheetApp.openById(id);
  var nome = tabela_(chave).aba;
  var aba = ss.getSheetByName(nome) || ss.insertSheet(nome);
  garantirColunas_(aba, colunas_(chave));
  return aba;
}

/** Acrescenta no cabeçalho as colunas que faltarem (nunca apaga nem reordena). */
function garantirColunas_(aba, colunas) {
  var atuais = aba.getLastColumn() ? aba.getRange(1, 1, 1, aba.getLastColumn()).getDisplayValues()[0] : [];
  var faltam = colunas.filter(function (c) { return atuais.indexOf(c) === -1; });
  if (faltam.length) {
    aba.getRange(1, atuais.length + 1, 1, faltam.length).setValues([faltam]);
    aba.setFrozenRows(1);
  }
}

function comTrava_(fn) {
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try { return fn(); } finally { trava.releaseLock(); }
}
