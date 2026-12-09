/* Campos do sistema. Devem ser os mesmos de src/Config.js (as abas da planilha):
   ao criar ou mudar um campo, mude nos dois arquivos. */
var APP = { nome: 'Kauany Bellucco' };

// Endereço do Apps Script que recebe a sincronização (não é segredo: só responde a quem tem usuário e PIN).
var NUVEM = { url: 'https://script.google.com/macros/s/AKfycbzYQfFz2lkw8Q8KKKAfCUgUZ5lv437rRweX0pSCsloAtVdiF7CDKXK6UsLM209jvKVf/exec' };

// tipo: text | date | tel | email | textarea | select | sugestao
// sugestao: texto livre com lista de sugestões = opcoes + tudo que já foi digitado nesse campo (aprende sozinho).
var ENTIDADES = {
  pacientes: {
    aba: 'Pacientes', titulo: 'Paciente',
    campos: [
      // secao: título do bloco no formulário; largura: colunas de 4 (no celular tudo se ajusta); mascara: formata ao digitar.
      { id: 'nome', rotulo: 'Nome completo', tipo: 'text', obrigatorio: true, secao: 'Dados pessoais', largura: 2 },
      { id: 'cpf', rotulo: 'CPF', tipo: 'text', largura: 1, mascara: 'cpf' },
      { id: 'nascimento', rotulo: 'Data de nascimento', tipo: 'date', largura: 1 },
      { id: 'sexo', rotulo: 'Sexo', tipo: 'sugestao', opcoes: ['Feminino', 'Masculino'], largura: 1 },
      { id: 'profissao', rotulo: 'Profissão', tipo: 'sugestao', largura: 3, opcoes: [
        'Administrador(a)', 'Advogado(a)', 'Aposentado(a)', 'Arquiteto(a)', 'Autônomo(a)', 'Auxiliar administrativo',
        'Bancário(a)', 'Cabeleireiro(a)', 'Comerciante', 'Contador(a)', 'Corretor(a) de imóveis', 'Dentista',
        'Designer', 'Do lar', 'Empresário(a)', 'Enfermeiro(a)', 'Engenheiro(a)', 'Esteticista', 'Estudante',
        'Farmacêutico(a)', 'Fisioterapeuta', 'Funcionário(a) público(a)', 'Jornalista', 'Manicure', 'Médico(a)',
        'Motorista', 'Nutricionista', 'Professor(a)', 'Psicólogo(a)', 'Publicitário(a)', 'Recepcionista',
        'Secretário(a)', 'Servidor(a) público(a)', 'Técnico(a) de enfermagem', 'Vendedor(a)'
      ] },
      { id: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel', secao: 'Contato', largura: 2, mascara: 'telefone' },
      { id: 'email', rotulo: 'E-mail', tipo: 'email', largura: 2 },
      { id: 'endereco', rotulo: 'Endereço', tipo: 'text', largura: 4 }
    ]
  },
  // Avaliações = consultas e acompanhamentos (as fichas de anamnese e reavaliação entram aqui depois).
  // As fotos ficam dentro de cada avaliação.
  avaliacoes: {
    aba: 'Avaliacoes', titulo: 'Avaliação',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true, largura: 1 },
      { id: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Consulta - anamnese', 'Consulta - reavaliação', 'Acompanhamento'], largura: 2 },
      { id: 'retorno', rotulo: 'Data de retorno', tipo: 'date', largura: 1 },
      { id: 'anotacoes', rotulo: 'Anotações', tipo: 'textarea' }
    ]
  },
  planos: {
    aba: 'Planos', titulo: 'Plano de tratamento',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true, largura: 1 },
      { id: 'status', rotulo: 'Situação', tipo: 'select', opcoes: ['Em andamento', 'Concluído', 'Interrompido'], largura: 1 },
      { id: 'sessoes_previstas', rotulo: 'Sessões previstas', tipo: 'text', largura: 1 },
      { id: 'sessoes_realizadas', rotulo: 'Sessões realizadas', tipo: 'text', largura: 1 },
      { id: 'objetivo', rotulo: 'Objetivo', tipo: 'textarea', obrigatorio: true },
      { id: 'procedimentos', rotulo: 'Procedimentos e intervalo', tipo: 'textarea' }
    ]
  }
};
