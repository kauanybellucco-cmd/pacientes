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
      { id: 'nascimento', rotulo: 'Data de nascimento', tipo: 'date' },
      { id: 'sexo', rotulo: 'Sexo', tipo: 'sugestao' },
      { id: 'profissao', rotulo: 'Profissão', tipo: 'sugestao' },
      { id: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { id: 'email', rotulo: 'E-mail', tipo: 'email' },
      { id: 'cep', rotulo: 'CEP', tipo: 'text' },
      { id: 'numero', rotulo: 'Número', tipo: 'text' },
      { id: 'endereco', rotulo: 'Rua / Avenida', tipo: 'text' },
      { id: 'complemento', rotulo: 'Complemento', tipo: 'text' },
      { id: 'bairro', rotulo: 'Bairro', tipo: 'text' },
      { id: 'cidade', rotulo: 'Cidade', tipo: 'text' },
      { id: 'uf', rotulo: 'Estado (UF)', tipo: 'sugestao' }
    ]
  },
  // Avaliações = consultas e acompanhamentos (as fichas de anamnese e reavaliação entram aqui depois).
  // As fotos ficam dentro de cada avaliação.
  avaliacoes: {
    aba: 'Avaliacoes', titulo: 'Avaliação',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true },
      { id: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Consulta', 'Reavaliação', 'Outros'] },
      { id: 'anotacoes', rotulo: 'Anotações', tipo: 'textarea' },
      { id: 'situacao', rotulo: 'Situação', tipo: 'text' },
      { id: 'retorno', rotulo: 'Retorno', tipo: 'date' },
      { id: 'sem_retorno', rotulo: 'Sem retorno', tipo: 'text' }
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
  fotos: { aba: 'Fotos', campos: ['avaliacao_id', 'questionario_id', 'momento', 'data'], comPaciente: true, servidor: ['arquivo_id', 'link'] },
  // Questionário enviado à paciente. O código do link fica só no aparelho; aqui vai o hash. Respostas: só o servidor grava.
  questionarios: { aba: 'Questionarios', campos: ['modelo_id', 'titulo', 'data', 'perguntas', 'codigo_hash', 'validade', 'enviado_em', 'avaliacao_id'],
    comPaciente: true, servidor: ['respostas', 'respondido_em'] },
  // Tabela de referência de exames da profissional (não é de paciente). As faixas ficam como texto; o app interpreta.
  referencias: { aba: 'Referencias_Exames', campos: ['grupo', 'marcador', 'unidade', 'referencia', 'ideal', 'texto_abaixo', 'texto_ideal',
    'texto_acima', 'nota', 'ordem', 'conferido_em', 'apelidos'], comPaciente: false, servidor: [] },
  // Exames da paciente: resultados lidos do laudo (JSON, com a faixa da tabela no dia) e as considerações da profissional.
  exames: { aba: 'Exames', campos: ['data', 'laboratorio', 'arquivos', 'sexo', 'resultados', 'consideracoes', 'conclusao', 'avaliacao_id', 'anotacoes'],
    comPaciente: true, servidor: [] },
  // PDF original do laudo (um registro por arquivo), guardado na pasta da paciente no Drive.
  laudos: { aba: 'Laudos', campos: ['exame_id', 'nome', 'data'], comPaciente: true, servidor: ['arquivo_id', 'link'] }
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
