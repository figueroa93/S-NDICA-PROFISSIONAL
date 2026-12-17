// Monta Cancelar.html (template do Apps Script) num "celular" de 390px, nas três situações,
// e verifica se nada fica cortado e se o botão chama cancelarPeloMorador.
// Uso: node salao-dom-duarte/testes/testar-cancelar.js <pasta-de-saida>
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const saida = process.argv[2] || '.';
const fonte = fs.readFileSync(path.join(__dirname, '..', 'Cancelar.html'), 'utf8');

// Mini versão dos templates do Apps Script: <? código ?>, <?= valor escapado ?>.
// Dentro de <script>, <?= ?> vira um literal JavaScript, como no Apps Script.
function renderizar(template, dados) {
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let codigo = 'let __s = "";\n';
  let ultimo = 0;
  template.replace(/<\?(=?)([\s\S]*?)\?>/g, (m, igual, conteudo, pos) => {
    const antes = template.slice(ultimo, pos);
    codigo += '__s += ' + JSON.stringify(antes) + ';\n';
    if (igual) {
      const dentroScript = template.slice(0, pos).lastIndexOf('<script') > template.slice(0, pos).lastIndexOf('</script');
      codigo += '__s += ' + (dentroScript ? 'JSON.stringify(' + conteudo + ')' : '__esc(' + conteudo + ')') + ';\n';
    } else {
      codigo += conteudo + '\n';
    }
    ultimo = pos + m.length;
  });
  codigo += '__s += ' + JSON.stringify(template.slice(ultimo)) + ';\nreturn __s;';
  return new Function('__esc', ...Object.keys(dados), codigo)(esc, ...Object.values(dados));
}

const base = {
  id: 'ev1@google.com', sig: 'abc', valido: true, dataExtenso: 'sábado, 16/01/2027',
  moeda: (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ','),
  emailAdmin: 'domduartecondominio@gmail.com', telefoneAdmin: '(21) 2454-7602',
  reserva: { protocolo: 'DD20270116-AB12', nome: 'Maria da Silva Teste', unidade: 'Apto 302 - Bloco 1', valor: 162.1 },
};
const casos = ['pre', 'com-reembolso', 'sem-reembolso', 'encerrado'];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  const resultado = {};
  for (const situacao of casos) {
    const html = renderizar(fonte, { ...base, situacao })
      .replace('<head>', `<head><meta name="viewport" content="width=device-width, initial-scale=1"><script>
        window.__chamadas = [];
        window.google = { script: { run: { withSuccessHandler: function (ok) { return { withFailureHandler: function () {
          return { cancelarPeloMorador: function (id, sig) { window.__chamadas.push([id, sig]); setTimeout(function () { ok('Reserva cancelada.'); }, 20); } };
        } }; } } } };
      </script>`);
    await page.setContent(html);
    const largura = await page.evaluate(() => document.documentElement.scrollWidth);
    const temBotao = await page.$('#btn');
    let chamada = null;
    if (temBotao) {
      await page.click('#btn');
      await page.waitForSelector('.msg.ok');
      chamada = await page.evaluate(() => window.__chamadas[0]);
    }
    await page.screenshot({ path: path.join(saida, 'cancelar-' + situacao + '.png'), fullPage: true });
    resultado[situacao] = { largura, temBotao: !!temBotao, chamada,
      textoAlerta: await page.evaluate(() => (document.querySelector('.aviso') || {}).textContent || '') };
  }
  console.log(JSON.stringify({ resultado, erros }, null, 1));
  await browser.close();
  const falhou = erros.length || casos.some((c) => resultado[c].largura > 390) ||
    !/não haverá reembolso/.test(resultado['sem-reembolso'].textoAlerta) ||
    resultado.encerrado.temBotao || resultado.pre.chamada[0] !== base.id;
  if (falhou) process.exit(1);
})();
