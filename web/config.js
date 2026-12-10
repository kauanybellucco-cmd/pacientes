/* Campos do sistema. Devem ser os mesmos de src/Config.js (as abas da planilha):
   ao criar ou mudar um campo, mude nos dois arquivos. */
var APP = { nome: 'Kauany Bellucco' };

// Endereço do Apps Script que recebe a sincronização (não é segredo: só responde a quem tem usuário e PIN).
var NUVEM = { url: 'https://script.google.com/macros/s/AKfycbzYQfFz2lkw8Q8KKKAfCUgUZ5lv437rRweX0pSCsloAtVdiF7CDKXK6UsLM209jvKVf/exec' };

// tipo: text | date | tel | email | textarea | select | sugestao
// sugestao: texto livre com lista de sugestões = opcoes + tudo que já foi digitado nesse campo (aprende sozinho).
// Modelos de questionário que a paciente responde pelo link (página q.html).
// tipos de pergunta: texto | textarea | escolha (opcoes) | multipla (opcoes) | simnao | escala (0 a 10) | fotos (maximo)
// obrigatoria: true exige resposta. As perguntas vão junto com cada envio (mudar o modelo não muda envios antigos).
var QUESTIONARIOS = [
  { id: 'teste', titulo: 'Questionário de teste', perguntas: [
    { id: 'queixa', texto: 'Qual é a sua principal queixa ou objetivo hoje?', tipo: 'textarea', obrigatoria: true },
    { id: 'rotina', texto: 'Como é a sua rotina de cuidados com a pele?', tipo: 'escolha',
      opcoes: ['Não tenho rotina', 'Básica (limpeza e hidratação)', 'Completa (limpeza, tratamento e protetor)'] },
    { id: 'protetor', texto: 'Usa protetor solar todos os dias?', tipo: 'simnao' },
    { id: 'reacoes', texto: 'Sua pele já reagiu a algum destes?', tipo: 'multipla', opcoes: ['Ácidos', 'Perfume', 'Sol', 'Maquiagem', 'Nenhum'] },
    { id: 'satisfacao', texto: 'De 0 a 10, quanto você está satisfeita com a sua pele hoje?', tipo: 'escala' },
    { id: 'fotos', texto: 'Fotos do rosto (de frente e de lado)', tipo: 'fotos', maximo: 4,
      ajuda: 'Sem maquiagem, com boa luz, de preferência luz do dia.' }
  ] }
];

// Seções dos formulários: ícone e descrição mostrados no cabeçalho de cada bloco.
var SECOES = {
  'Dados pessoais': { icone: '♙', texto: 'Identificação da paciente' },
  'Contato': { icone: '✆', texto: 'Telefone e e-mail' },
  'Endereço': { icone: '⌖', texto: 'Comece pelo CEP: o resto se preenche sozinho' },
  'Atendimento': { icone: '▦', texto: 'Tipo, data e retorno (a data já vem com o dia de hoje)' },
  'Anotações': { icone: '✎', texto: 'Observações do atendimento' },
  'Acompanhamento': { icone: '▤', texto: 'Situação e sessões' },
  'Proposta': { icone: '✎', texto: 'O que será apresentado à paciente' }
};
var ENTIDADES = {
  pacientes: {
    aba: 'Pacientes', titulo: 'Paciente',
    campos: [
      // secao: título do bloco no formulário; largura: colunas de 4 (no celular tudo se ajusta); mascara: formata ao digitar.
      { id: 'nome', rotulo: 'Nome completo', tipo: 'text', obrigatorio: true, secao: 'Dados pessoais', largura: 4 },
      { id: 'cpf', rotulo: 'CPF', tipo: 'text', largura: 1, mascara: 'cpf' },
      { id: 'nascimento', rotulo: 'Data de nascimento', tipo: 'date', largura: 1 },
      { id: 'sexo', rotulo: 'Sexo', tipo: 'sugestao', opcoes: ['Feminino', 'Masculino'], largura: 1 },
      { id: 'profissao', rotulo: 'Profissão', tipo: 'sugestao', largura: 2, dica: 'Escolha da lista ou digite uma nova', opcoes: [
        'Administrador(a)', 'Advogado(a)', 'Aposentado(a)', 'Arquiteto(a)', 'Autônomo(a)', 'Auxiliar administrativo',
        'Bancário(a)', 'Cabeleireiro(a)', 'Comerciante', 'Contador(a)', 'Corretor(a) de imóveis', 'Dentista',
        'Designer', 'Do lar', 'Empresário(a)', 'Enfermeiro(a)', 'Engenheiro(a)', 'Esteticista', 'Estudante',
        'Farmacêutico(a)', 'Fisioterapeuta', 'Funcionário(a) público(a)', 'Jornalista', 'Manicure', 'Médico(a)',
        'Motorista', 'Nutricionista', 'Professor(a)', 'Psicólogo(a)', 'Publicitário(a)', 'Recepcionista',
        'Secretário(a)', 'Servidor(a) público(a)', 'Técnico(a) de enfermagem', 'Vendedor(a)'
      ] },
      { id: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel', secao: 'Contato', largura: 2, mascara: 'telefone' },
      { id: 'email', rotulo: 'E-mail', tipo: 'email', largura: 2 },
      // Endereço: o CEP preenche rua, bairro, cidade e UF (busca no ViaCEP); número e complemento são digitados.
      { id: 'cep', rotulo: 'CEP', tipo: 'text', secao: 'Endereço', largura: 2, mascara: 'cep', dica: 'Digite o CEP para preencher o endereço' },
      { id: 'numero', rotulo: 'Número', tipo: 'text', largura: 2 },
      { id: 'endereco', rotulo: 'Rua / Avenida', tipo: 'text', largura: 4 },
      { id: 'complemento', rotulo: 'Complemento', tipo: 'text', largura: 2, placeholder: 'Apto, bloco, casa...' },
      { id: 'bairro', rotulo: 'Bairro', tipo: 'text', largura: 2 },
      { id: 'cidade', rotulo: 'Cidade', tipo: 'text', largura: 2 },
      { id: 'uf', rotulo: 'Estado (UF)', tipo: 'sugestao', largura: 2, opcoes: ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'] }
    ]
  },
  // Avaliações = consultas e acompanhamentos (as fichas de anamnese e reavaliação entram aqui depois).
  // As fotos ficam dentro de cada avaliação.
  avaliacoes: {
    aba: 'Avaliacoes', titulo: 'Avaliação', autosalvar: true,
    campos: [
      { id: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Consulta', 'Reavaliação', 'Outros'], secao: 'Atendimento', largura: 2 },
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true, largura: 2 },
      // retorno: data digitada, atalho em dias (contados da data da avaliação) ou "Sem retorno" (campo oculto sem_retorno).
      { id: 'retorno', rotulo: 'Retorno', tipo: 'retorno', largura: 4 },
      { id: 'sem_retorno', rotulo: 'Sem retorno', tipo: 'text', oculto: true },
      { id: 'anotacoes', rotulo: 'Anotações', tipo: 'textarea', secao: 'Anotações' },
      // Situação: 'Em aberto' enquanto ela registra (salvamento automático); 'Concluída' ao concluir. Não aparece no formulário.
      { id: 'situacao', rotulo: 'Situação', tipo: 'text', oculto: true }
    ]
  },
  planos: {
    aba: 'Planos', titulo: 'Plano de tratamento',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'date', obrigatorio: true, largura: 1, secao: 'Acompanhamento' },
      { id: 'status', rotulo: 'Situação', tipo: 'select', opcoes: ['Em andamento', 'Concluído', 'Interrompido'], largura: 1 },
      { id: 'sessoes_previstas', rotulo: 'Sessões previstas', tipo: 'text', largura: 1 },
      { id: 'sessoes_realizadas', rotulo: 'Sessões realizadas', tipo: 'text', largura: 1 },
      { id: 'objetivo', rotulo: 'Objetivo', tipo: 'textarea', obrigatorio: true, secao: 'Proposta' },
      { id: 'procedimentos', rotulo: 'Procedimentos e intervalo', tipo: 'textarea' }
    ]
  }
};
