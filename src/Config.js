/** Campos do sistema. Para criar um campo novo, acrescente aqui e rode setup() de novo. */
var APP = {
  nome: 'Gestão de Pacientes',
  pastaRaiz: 'Estetica - Sistema de Pacientes',
  planilha: 'Estetica - Base de Dados'
};

// Só os ids importam aqui (são as colunas da planilha). Rótulos, tipos e opções ficam em web/config.js.
var ENTIDADES = {
  pacientes: {
    aba: 'Pacientes', titulo: 'Paciente',
    campos: [
      { id: 'nome', rotulo: 'Nome completo', tipo: 'text', obrigatorio: true },
      { id: 'cpf', rotulo: 'CPF', tipo: 'text' },
      { id: 'sexo', rotulo: 'Sexo', tipo: 'text' },
      { id: 'profissao', rotulo: 'Profissão', tipo: 'sugestao' },
      { id: 'nascimento', rotulo: 'Data de nascimento', tipo: 'date' },
      { id: 'endereco', rotulo: 'Endereço', tipo: 'text' },
      { id: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { id: 'email', rotulo: 'E-mail', tipo: 'email' }
    ]
  },
  avaliacoes: {
    aba: 'Avaliacoes', titulo: 'Avaliação',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
      { id: 'queixa', rotulo: 'Queixa principal', tipo: 'textarea', obrigatorio: true },
      { id: 'saude', rotulo: 'Histórico de saúde', tipo: 'textarea' },
      { id: 'alergias', rotulo: 'Alergias', tipo: 'textarea' },
      { id: 'medicamentos', rotulo: 'Medicamentos em uso', tipo: 'textarea' },
      { id: 'gestante', rotulo: 'Gestante ou amamentando', tipo: 'select', opcoes: ['Não', 'Sim', 'Não se aplica'] },
      { id: 'habitos', rotulo: 'Hábitos (sono, água, sol, fumo)', tipo: 'textarea' },
      { id: 'analise', rotulo: 'Análise da profissional', tipo: 'textarea' }
    ]
  },
  consultas: {
    aba: 'Consultas', titulo: 'Consulta',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
      { id: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Consulta', 'Procedimento', 'Retorno'] },
      { id: 'procedimento', rotulo: 'Procedimento realizado', tipo: 'text' },
      { id: 'produtos', rotulo: 'Produtos usados (marca, lote, validade)', tipo: 'textarea' },
      { id: 'relatorio', rotulo: 'Relatório do atendimento', tipo: 'textarea', obrigatorio: true },
      { id: 'orientacoes', rotulo: 'Orientações ao paciente', tipo: 'textarea' },
      { id: 'retorno', rotulo: 'Data de retorno', tipo: 'date' }
    ]
  },
  planos: {
    aba: 'Planos', titulo: 'Plano de tratamento',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
      { id: 'objetivo', rotulo: 'Objetivo', tipo: 'textarea', obrigatorio: true },
      { id: 'procedimentos', rotulo: 'Procedimentos e intervalo', tipo: 'textarea' },
      { id: 'sessoes_previstas', rotulo: 'Sessões previstas', tipo: 'text' },
      { id: 'sessoes_realizadas', rotulo: 'Sessões realizadas', tipo: 'text' },
      { id: 'status', rotulo: 'Situação', tipo: 'select', opcoes: ['Em andamento', 'Concluído', 'Interrompido'] }
    ]
  }
};

// Tabelas sincronizadas que não usam o formulário genérico.
// campos: o app grava; servidor: só o servidor grava (o app recebe, mas o que ele mandar é ignorado).
var EXTRAS = {
  modelos: { aba: 'Termos_Modelos', campos: ['titulo', 'texto'], comPaciente: false, servidor: [] },
  termos: { aba: 'Termos_Assinados', campos: ['modelo_id', 'titulo', 'texto', 'data', 'assinado_em'], comPaciente: true, servidor: ['arquivo_id', 'link'] },
  fotos: { aba: 'Fotos', campos: ['momento', 'data'], comPaciente: true, servidor: ['arquivo_id', 'link'] }
};

/** Descrição única de qualquer tabela sincronizada. */
function tabela_(chave) {
  if (Object.prototype.hasOwnProperty.call(ENTIDADES, chave)) {
    return {
      aba: ENTIDADES[chave].aba,
      campos: ENTIDADES[chave].campos.map(function (c) { return c.id; }),
      comPaciente: chave !== 'pacientes',
      servidor: chave === 'pacientes' ? ['pasta_id'] : []
    };
  }
  return Object.prototype.hasOwnProperty.call(EXTRAS, chave) ? EXTRAS[chave] : null;
}
function tabelas_() { return Object.keys(ENTIDADES).concat(Object.keys(EXTRAS)); }
