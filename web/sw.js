/* Guarda o app no aparelho para abrir rápido e sem internet.
   Ao mudar qualquer arquivo do app, aumente VERSAO: é assim que os aparelhos recebem a atualização. */
var VERSAO = 'pacientes-v39';
var ARQUIVOS = [
  './', './index.html', './estilos.css', './config.js', './faixas.js', './laudo.js', './vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs', './cofre.js', './sincronia.js', './app.js',
  './manifest.webmanifest', './icone.svg', './icone-192.png', './icone-512.png'
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(VERSAO).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (nomes) {
    return Promise.all(nomes.filter(function (n) { return n !== VERSAO; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

// Primeiro o que está guardado no aparelho (instantâneo); a internet só para o que não estiver.
self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (/\/q\.(html|js)$/.test(new URL(req.url).pathname)) return;  // página da paciente: sempre da internet
  ev.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (r) {
      if (r) return r;
      if (req.mode === 'navigate') return caches.match('./index.html').then(function (i) { return i || fetch(req); });
      return fetch(req);
    })
  );
});
