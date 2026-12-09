/** Acesso do app (web/): usuário + PIN, bloqueio por tentativas, uma sessão (token) por aparelho
 *  e código de ativação para criar o acesso. Tudo guardado nas propriedades do script (só a dona da conta vê). */
var ACESSO_ = {
  errosAteBloquear: 5,
  esperaMin: 15,             // 1º bloqueio; dobra a cada novo bloqueio
  esperaMaxMin: 24 * 60,
  tokenDias: 90,             // aparelho sem uso por 90 dias precisa entrar de novo
  maxAparelhos: 10,
  codigoMin: 30
};

/** Rode no editor para ativar o app no primeiro aparelho. O código aparece no registro de execução. */
function gerarCodigoAtivacao() {
  props_().setProperty('ALERTA_EMAIL', Session.getEffectiveUser().getEmail());
  if (lerJson_('APP_CONTA')) {
    Logger.log('Já existe um acesso criado. Para trocar usuário ou PIN, rode redefinirAcesso.');
    return;
  }
  var codigo = Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
  gravarJson_('APP_ATIVACAO', { hash: sha256_(codigo), ate: Date.now() + ACESSO_.codigoMin * 60000 });
  Logger.log('Código de ativação: ' + codigo + '  (vale ' + ACESSO_.codigoMin + ' minutos)');
}

/** Esqueceu o PIN: apaga o acesso e desconecta todos os aparelhos. Os dados continuam na planilha.
 *  Gera um código novo para criar usuário e PIN de novo. */
function redefinirAcesso() {
  ['APP_CONTA', 'APP_TOKENS', 'APP_TENTATIVAS', 'APP_ATIVACAO'].forEach(function (k) { props_().deleteProperty(k); });
  gerarCodigoAtivacao();
}

function entrar_(p) {
  var usuario = String(p.usuario || '').trim().toLowerCase();
  var pin = String(p.pin || '');
  if (!usuario || usuario.length > 60 || !/^\d{4}$/.test(pin)) throw erro_('Usuário ou PIN inválido.', 'dados');

  return comTrava_(function () {
    var conta = lerJson_('APP_CONTA');
    if (!conta) {
      var cod = lerJson_('APP_ATIVACAO');
      var informado = String(p.codigo || '').trim().toUpperCase();
      if (!cod || Date.now() > cod.ate || !informado || sha256_(informado) !== cod.hash) {
        throw erro_('O app ainda não foi ativado. Informe um código de ativação válido.', 'ativacao');
      }
      var sal = Utilities.getUuid();
      gravarJson_('APP_CONTA', { usuario: usuario, sal: sal, hash: hashPin_(pin, sal) });
      gravarJson_('APP_ATIVACAO', null);
      return { token: novoToken_(p.aparelho), nova: true };
    }

    var t = lerJson_('APP_TENTATIVAS') || { erros: 0, ate: 0, bloqueios: 0 };
    if (Date.now() < t.ate) throw erro_('Acesso bloqueado por tentativas erradas até ' + hora_(t.ate) + '.', 'bloqueado');
    if (usuario !== conta.usuario || hashPin_(pin, conta.sal) !== conta.hash) {
      t.erros++;
      var msg = 'Usuário ou PIN errado.';
      if (t.erros >= ACESSO_.errosAteBloquear) {
        var min = Math.min(ACESSO_.esperaMin * Math.pow(2, t.bloqueios), ACESSO_.esperaMaxMin);
        t.ate = Date.now() + min * 60000; t.erros = 0; t.bloqueios++;
        msg += ' Acesso bloqueado até ' + hora_(t.ate) + '.';
        alertar_('O acesso do app de pacientes foi bloqueado por ' + min + ' minutos após ' +
          ACESSO_.errosAteBloquear + ' tentativas erradas de usuário/PIN. Se não foi você, rode redefinirAcesso no editor.');
      }
      gravarJson_('APP_TENTATIVAS', t);
      throw erro_(msg, 'pin');
    }
    gravarJson_('APP_TENTATIVAS', null);
    return { token: novoToken_(p.aparelho), nova: false };
  });
}

function novoToken_(aparelho) {
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toLowerCase();
  var lista = lerJson_('APP_TOKENS') || {};
  lista[sha256_(token)] = { aparelho: String(aparelho || '').slice(0, 60), criado: Date.now(), usado: Date.now() };
  Object.keys(lista).sort(function (a, b) { return lista[b].usado - lista[a].usado; })
    .slice(ACESSO_.maxAparelhos).forEach(function (k) { delete lista[k]; });
  gravarJson_('APP_TOKENS', lista);
  return token;
}

function validarToken_(token) {
  if (!/^[0-9a-f]{64}$/.test(String(token || ''))) throw erro_('Sessão inválida. Entre de novo.', 'token');
  var lista = lerJson_('APP_TOKENS') || {};
  var h = sha256_(token), s = lista[h];
  if (!s || Date.now() - s.usado > ACESSO_.tokenDias * 864e5) throw erro_('Sessão vencida. Entre de novo.', 'token');
  if (Date.now() - s.usado > 36e5) { s.usado = Date.now(); gravarJson_('APP_TOKENS', lista); }
  return s;
}

function props_() { return PropertiesService.getScriptProperties(); }
function lerJson_(k) { var v = props_().getProperty(k); return v ? JSON.parse(v) : null; }
function gravarJson_(k, o) { if (o === null) props_().deleteProperty(k); else props_().setProperty(k, JSON.stringify(o)); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function sha256_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); }
function hashPin_(pin, sal) {
  var h = sal;
  for (var i = 0; i < 500; i++) h = hex_(Utilities.computeHmacSha256Signature(h + pin, sal));
  return h;
}
function hora_(ms) { return Utilities.formatDate(new Date(ms), 'America/Sao_Paulo', 'dd/MM HH:mm'); }
function erro_(msg, codigo) { var e = new Error(msg); e.codigo = codigo; return e; }
function alertar_(msg) {
  var email = props_().getProperty('ALERTA_EMAIL');
  if (!email) return;
  try { MailApp.sendEmail(email, 'Alerta de segurança: app de pacientes', msg); } catch (e) { /* sem e-mail não impede o bloqueio */ }
}
