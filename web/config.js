/* Campos do sistema. Devem ser os mesmos de src/Config.js (as abas da planilha):
   ao criar ou mudar um campo, mude nos dois arquivos. */
var APP = { nome: 'Gestão de Pacientes' };

// Endereço do Apps Script que recebe a sincronização (não é segredo: só responde a quem tem usuário e PIN).
var NUVEM = { url: 'https://script.google.com/macros/s/AKfycbzYQfFz2lkw8Q8KKKAfCUgUZ5lv437rRweX0pSCsloAtVdiF7CDKXK6UsLM209jvKVf/exec' };

// tipo: text | date | tel | email | textarea | select
var ENTIDADES = {
  pacientes: {
    aba: 'Pacientes', titulo: 'Paciente',
    campos: [
      { id: 'nome', rotulo: 'Nome completo', tipo: 'text', obrigatorio: true },
      { id: 'nascimento', rotulo: 'Data de nascimento', tipo: 'date' },
      { id: 'cpf', rotulo: 'CPF', tipo: 'text' },
      { id: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { id: 'email', rotulo: 'E-mail', tipo: 'email' },
      { id: 'endereco', rotulo: 'Endereço', tipo: 'text' },
      { id: 'observacoes', rotulo: 'Observações', tipo: 'textarea' }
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
