import { ESSENCIAIS, COMPLETOS } from "./campos.js";
import { painel } from "./painel.js";
const tela = document.getElementById("tela"), aviso = document.getElementById("aviso");
const diz = m => { aviso.textContent = m || ""; aviso.hidden = !m; if (m) scrollTo(0, 0); };
async function api(rota, corpo) {
  const ehForm = corpo instanceof FormData;
  const r = await fetch("/api/" + rota, corpo === undefined ? { credentials: "same-origin" } : { credentials: "same-origin", method: "POST", body: ehForm ? corpo : JSON.stringify(corpo) });
  const d = await r.json().catch(() => ({ erro: "Falha no servidor. Tente de novo." }));
  if (!r.ok) throw new Error(d.erro);
  return d;
}
const campo = (nome, rotulo, extra = 'type="text"') => `<label>${rotulo}<input name="${nome}" ${extra}></label>`;
function formulario(html, aoEnviar) {
  tela.innerHTML = html;
  const f = tela.querySelector("form");
  f.onsubmit = async e => {
    e.preventDefault(); diz();
    const b = f.querySelector("button[type=submit]"); b.disabled = true;
    try { await aoEnviar(f); } catch (x) { diz(x.message); } finally { b.disabled = false; }
  };
}
const dados = f => Object.fromEntries(new FormData(f));
const liga = (id, fn) => { const e = document.getElementById(id); if (e) e.onclick = () => { diz(); fn(); }; };

function entrar() {
  formulario(`<h2>Entrar</h2><form>${campo("email","E-mail",'type="email" required autocomplete="email"')}
  ${campo("senha","Senha",'type="password" required autocomplete="current-password"')}<button type="submit">Entrar</button></form>
  <button class="link" id="novo">Criar cadastro</button><button class="link" id="esq">Esqueci minha senha</button>`,
  async f => { await api("entrar", dados(f)); abrir(); });
  liga("novo", () => ir("cadastro")); liga("esq", () => ir("esqueci"));
}
function cadastrar() {
  formulario(`<h2>Criar cadastro</h2><form>${campo("nome","Nome",'required autocomplete="name"')}
  ${campo("email","E-mail",'type="email" required autocomplete="email"')}${campo("whatsapp","WhatsApp com DDD",'type="tel" required')}
  ${campo("senha","Senha (8 ou mais caracteres)",'type="password" required minlength="8" autocomplete="new-password"')}
  <label class="marca"><input type="checkbox" name="aceite" required><span>Concordo que a Coding Toledo guarde meus dados e arquivos para atender meus pedidos e falar comigo. Posso pedir a exclusão.</span></label>
  <button type="submit">Cadastrar</button></form><button class="link" id="ja">Já tenho cadastro</button>`,
  async f => { await api("cadastro", dados(f)); ir("", true, "Enviamos um e-mail para você confirmar o cadastro."); });
  liga("ja", voltar);
}
function esqueci() {
  formulario(`<h2>Esqueci minha senha</h2><form>${campo("email","E-mail",'type="email" required')}<button type="submit">Enviar link</button></form><button class="link" id="ja">Voltar</button>`,
  async f => { await api("esqueci", dados(f)); ir("", true, "Se o e-mail estiver cadastrado, o link chegará em instantes."); });
  liga("ja", voltar);
}
function novaSenha(token) {
  formulario(`<h2>Nova senha</h2><form>${campo("senha","Nova senha",'type="password" required minlength="8" autocomplete="new-password"')}<button type="submit">Salvar</button></form>`,
  async f => { await api("redefinir", { token, ...dados(f) }); ir("", true, "Senha trocada. Entre com a nova senha."); });
}
function confirmar(cli) {
  tela.innerHTML = `<h2>Confirme seu e-mail</h2><p>Enviamos um link para o seu e-mail. O envio de arquivos libera depois da confirmação.</p>
  <button id="ja">Já confirmei</button><button class="link" id="re">Reenviar o link</button><button class="link" id="sai">Sair</button>`;
  liga("ja", () => abrir()); liga("sai", sair);
  liga("re", async () => { try { await api("reenviar", {}); diz("Link reenviado."); } catch (x) { diz(x.message); } });
}
async function sair() { await api("sair", {}); guardaArea(); ir("", true); }
function pedido(cli) {
  const lista = l => l.map(([k, r]) => campo(k, r)).join("");
  formulario(`<h2>Calibração FuelTech: dados do carro</h2><p class="nota">Se não souber algum dado, escreva "não sei".</p><form novalidate>
  <label>Serviço<select name="servico"><option value="">Escolha</option><option value="zero">Mapa do zero</option><option value="correcao">Correção com log</option></select></label>
  ${lista(ESSENCIAIS)}
  <label>Aspiração<select name="aspiracao"><option value="">Escolha</option><option value="aspirado">Aspirado</option><option value="turbo">Turbo</option><option value="compressor">Compressor</option></select></label>
  <div id="pressao" hidden>${campo("pressao","Pressão desejada (bar)")}</div>
  <h3>Arquivos</h3><label>Mapa (.ftm)<input type="file" name="mapa" accept=".ftm"></label>
  <label>Log (.csv)<input type="file" name="log" accept=".csv"></label>
  <div id="completos"><h3>Sem mapa? Complete também</h3>${lista(COMPLETOS)}</div>
  <button type="submit">Enviar</button></form><button class="link" id="volta">Voltar</button><button class="link" id="sai">Sair</button>`,
  async f => {
    const r = await api("pedido", new FormData(f));
    tela.innerHTML = `<h2>Recebido!</h2><p>Seu pedido nº ${r.id} chegou. Vamos analisar e, se faltar algo, avisamos você.</p><button id="outro">Enviar outro</button>`;
    liga("outro", () => pedido(cli)); diz();
  });
  const f = tela.querySelector("form");
  f.aspiracao.onchange = () => document.getElementById("pressao").hidden = !["turbo","compressor"].includes(f.aspiracao.value);
  f.mapa.onchange = () => document.getElementById("completos").hidden = f.mapa.files.length > 0;
  liga("sai", sair); liga("volta", voltar);
}
const area = () => { try { return localStorage.getItem("area"); } catch { return null; } };
const guardaArea = a => { try { a ? localStorage.setItem("area", a) : localStorage.removeItem("area"); } catch {} };
function menu(cli) {
  tela.innerHTML = `<h2>Olá! O que você quer fazer?</h2>${cli.calibracao ? '<button id="cal">Calibração FuelTech</button>' : ""}<button id="lan">Launcher multimídia</button><button id="down">Downloads</button><button class="link" id="sai">Sair</button>`;
  liga("cal", () => ir("calibracao")); liga("lan", () => ir("launcher")); liga("sai", sair);
  liga("down", () => ir("downloads"));
}
function launcher(cli) {
  formulario(`<h2>Garagem do Launcher</h2><p class="nota">Funciona somente em central multimídia com Android.</p>
  <div class="carro"><img src="/santafe.webp" alt="Hyundai Santa Fe branca"><strong>Hyundai Santa Fe</strong><span>2011 · 3.5 V6</span></div>
  <h3>Teste grátis no seu carro</h3><p class="nota">Instale na multimídia e veja se funciona antes de comprar.</p><div id="teste"></div>
  <h3>Versão completa</h3>
  ${cli.launcher ? '<p class="alerta">Seu launcher está liberado.</p><button type="button" id="down">Baixar o launcher</button>' : '<div id="compra"><p class="nota">Carregando o preço…</p></div>'}
  <h3>Diagnóstico CT</h3><p class="nota">Instale na sua multimídia. Ele envia para nós o relatório da central.</p>
  <a class="acao" href="/api/diagnostico">Baixar Diagnóstico CT</a>
  ${cli.launcher ? "" : '<button type="button" class="link" id="outro">Meu carro não é Santa Fe</button>'}
  <form id="interesse" hidden><h3>Avise quando tiver para o meu carro</h3>${campo("multimidia","Marca e modelo da multimídia",'required')}
  ${campo("android","Versão do Android",'required')}${campo("carro","Carro e ano",'required')}<button type="submit">Tenho interesse</button></form>
  ${cli.launcher ? "" : '<button class="link" id="down">Ver downloads</button>'}<button class="link" id="volta">Voltar</button>`,
  async f => { await api("launcher", dados(f)); f.reset(); f.hidden = true; diz("Recebido! Avisaremos quando houver versão para o seu carro."); });
  liga("volta", voltar); liga("down", () => ir("downloads"));
  liga("outro", () => { document.getElementById("interesse").hidden = false; });
  appTeste().catch(x => diz(x.message));
  if (!cli.launcher) compra().catch(x => { const c = document.getElementById("compra"); if (c) c.innerHTML = ""; diz(x.message); });
}
async function appTeste() {
  const { arquivos } = await api("downloads");
  const caixa = document.getElementById("teste");
  if (!caixa) return;
  caixa.innerHTML = arquivos.some(a => a.id === "teste") ? '<a class="acao" href="/api/downloads/teste">Baixar aplicativo grátis</a>' : '<p class="nota">O aplicativo de teste chega em breve.</p>';
}
const reais = c => "R$ " + (c / 100).toFixed(2).replace(".", ",");
async function compra(cupom) {
  const o = await api("oferta" + (cupom ? "?cupom=" + encodeURIComponent(cupom) : ""));
  const caixa = document.getElementById("compra");
  if (!caixa) return;
  if (!o.disponivel) { caixa.innerHTML = '<p class="nota">A compra pelo site estará disponível em breve.</p>'; return; }
  caixa.innerHTML = `<h3>Comprar o launcher</h3><p>Launcher Santa Fe com leitura OBD2. Atualizações desta versão incluídas. Automação com ESP32 vendida à parte.</p><p class="nota">Por enquanto, a atualização é manual: baixe a versão nova no site e instale por cima.</p>
  <p class="alerta">${reais(o.valor)} no Pix${o.comCupom ? " (cupom aplicado)" : ""}. No cartão, há acréscimo da taxa.</p>
  <label>Cupom (opcional)<input id="cupom" autocapitalize="characters"></label><button type="button" class="link" id="aplicar">Aplicar cupom</button>
  <button type="button" id="pagar">Comprar</button>`;
  const campoCupom = document.getElementById("cupom");
  campoCupom.value = cupom || "";
  if (o.cupomInvalido) diz("Cupom inválido.");
  liga("aplicar", () => compra(campoCupom.value.trim()).catch(x => diz(x.message)));
  liga("pagar", async () => {
    const b = document.getElementById("pagar"); b.disabled = true;
    try { location.href = (await api("comprar", { cupom: campoCupom.value.trim() })).link; }
    catch (x) { diz(x.message); b.disabled = false; }
  });
}
// Volta do pagamento: pede para o servidor conferir com a InfinitePay.
async function voltaDoPagamento(p) {
  history.replaceState(null, "", "/conta#launcher");
  let msg = "Pagamento em conferência. Assim que confirmar, o download aparece aqui.";
  try {
    const r = await api("compra/confirmar", { order_nsu: p.get("order_nsu"), slug: p.get("slug"), transaction_nsu: p.get("transaction_nsu") });
    if (r.estado === "paga") msg = "Pagamento confirmado! Seu launcher está liberado.";
  } catch (x) { msg = x.message; }
  await inicio(); diz(msg);
}
async function downloads() {
  const { arquivos, liberado } = await api("downloads");
  tela.innerHTML = `<h2>Downloads</h2><p class="alerta">Aplicativos para central multimídia com Android.</p><div id="lista"></div><button class="link" id="volta">Voltar</button><button class="link" id="sai">Sair</button>`;
  const lista = document.getElementById("lista");
  if (!liberado) lista.append(Object.assign(document.createElement("p"), { textContent: "O launcher aparece aqui depois da compra, quando o pagamento for confirmado." }));
  if (!arquivos.length) lista.textContent = "Nenhum arquivo disponível no momento.";
  for (const a of arquivos) {
    const link = document.createElement("a");
    link.className = "acao"; link.href = "/api/downloads/" + a.id;
    link.textContent = `Baixar ${a.nome} (${(a.tamanho / 1048576).toFixed(1).replace(".", ",")} MB)`;
    lista.append(link);
  }
  liga("volta", voltar); liga("sai", sair);
}
// Cada tela da conta tem um endereço (#launcher, #downloads...), para o voltar do navegador funcionar.
function ir(tela_, troca_, mensagem) {
  const n = history.state?.n || 0;
  history[troca_ ? "replaceState" : "pushState"]({ n: troca_ ? n : n + 1 }, "", "/conta" + (tela_ ? "#" + tela_ : ""));
  inicio().then(() => mensagem && diz(mensagem));
}
// Volta uma tela; se a pessoa entrou direto nesta, vai para o começo da conta.
function voltar() { guardaArea(); history.state?.n ? history.back() : ir("", true); }
// Ao entrar, leva direto à área que a pessoa tocou na página inicial, deixando o menu atrás.
async function abrir(mensagem) {
  const a = area(); guardaArea();
  history.replaceState({ n: history.state?.n || 0 }, "", "/conta");
  const { cliente } = await api("eu");
  if (cliente?.confirmado && a && (!cliente.dono || a === "downloads")) return ir(a, false, mensagem);
  // Ainda sem entrar ou sem confirmar: guarda a área para depois do login.
  if (!cliente?.confirmado) guardaArea(a);
  await inicio();
  if (mensagem) diz(mensagem);
}
async function inicio() {
  diz();
  document.body.className = "";
  const { cliente } = await api("eu");
  const onde = location.hash.slice(1);
  if (!cliente) return ({ cadastro: cadastrar, esqueci }[onde] || entrar)();
  if (!cliente.confirmado) return confirmar(cliente);
  // As telas do launcher usam o visual da Garagem; o mapa continua no tema FuelTech.
  if (onde === "downloads" || (onde === "launcher" && !cliente.dono)) document.body.className = "tema-launcher";
  if (onde === "downloads") return downloads().catch(x => diz(x.message));
  if (cliente.dono) return painel(tela, api, sair).catch(x => diz(x.message));
  ({ calibracao: cliente.calibracao ? pedido : menu, launcher }[onde] || menu)(cliente);
}
window.onpopstate = () => inicio();
const q = new URLSearchParams(location.search);
if (q.get("area")) guardaArea(q.get("area"));
const tc = q.get("confirmar"), ts = q.get("senha");
if (tc || ts || q.get("area")) history.replaceState(null, "", "/conta");
if (q.get("order_nsu")) voltaDoPagamento(q);
else if (ts) novaSenha(ts);
else if (tc) api("confirmar", { token: tc }).then(() => abrir("E-mail confirmado."), x => abrir(x.message));
else if (location.hash) inicio();
else abrir();
