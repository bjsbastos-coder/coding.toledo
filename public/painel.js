import { ESSENCIAIS, COMPLETOS } from "./campos.js";
const ROTULOS = Object.fromEntries([...ESSENCIAIS, ...COMPLETOS, ["servico","Serviço"], ["aspiracao","Aspiração"], ["pressao","Pressão desejada"]]);
const VALORES = { zero: "Mapa do zero", correcao: "Correção com log", aspirado: "Aspirado", turbo: "Turbo", compressor: "Compressor" };
// Tudo que veio do cliente entra como texto, nunca como HTML.
const el = (tag, texto, attrs = {}) => Object.assign(document.createElement(tag), { textContent: texto ?? "", ...attrs });

export async function painel(tela, api, sair) {
  const { pedidos } = await api("admin/pedidos");
  tela.replaceChildren(el("h2", `Pedidos recebidos (${pedidos.length})`));
  if (!pedidos.length) tela.append(el("p", "Nenhum pedido ainda."));
  for (const p of pedidos) {
    const caixa = el("details", null, { className: "pedido" });
    caixa.append(el("summary", `#${p.id} · ${p.dados.marca_modelo} · ${VALORES[p.dados.servico]}`));
    caixa.append(el("p", `${p.nome} · ${p.email} · ${new Date(p.criado * 1000).toLocaleString("pt-BR")}`));
    const zap = p.whatsapp.length <= 11 ? "55" + p.whatsapp : p.whatsapp;
    caixa.append(el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" }));
    for (const tipo of ["mapa", "log"])
      caixa.append(p[tipo] ? el("a", `Baixar ${tipo}`, { href: `/api/admin/arquivo?id=${p.id}&tipo=${tipo}`, className: "acao" })
        : el("p", `Sem ${tipo}.`, { className: "nota" }));
    const lista = el("dl");
    for (const [k, v] of Object.entries(p.dados)) lista.append(el("dt", ROTULOS[k] || k), el("dd", VALORES[v] || v));
    caixa.append(lista); tela.append(caixa);
  }
  const interessados = (await api("admin/launcher")).pedidos;
  tela.append(el("h2", `Interessados no launcher (${interessados.length})`));
  for (const i of interessados) {
    const caixa = el("details", null, { className: "pedido" });
    const zap = i.whatsapp.length <= 11 ? "55" + i.whatsapp : i.whatsapp;
    caixa.append(el("summary", `#${i.id} · ${i.nome} · ${i.carro}`), el("p", `${i.multimidia} · Android ${i.android} · ${i.email}`),
      el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" }));
    tela.append(caixa);
  }
  const { vendas } = await api("admin/vendas");
  tela.append(el("h2", `Vendas do launcher (${vendas.length})`));
  for (const v of vendas)
    tela.append(el("p", `${new Date(v.pago * 1000).toLocaleString("pt-BR")} · ${v.nome} · R$ ${(v.valor / 100).toFixed(2).replace(".", ",")}${v.cupom ? " (cupom)" : ""}`));
  const { clientes } = await api("admin/clientes");
  tela.append(el("h2", `Clientes e acessos (${clientes.length})`));
  for (const c of clientes) {
    const caixa = el("details", null, { className: "pedido" }), situacao = el("p", "", { className: "nota" });
    const tem = [c.calibracao && "Calibração", c.launcher && "Launcher"].filter(Boolean).join(" + ") || "sem acesso";
    const zap = c.whatsapp.length <= 11 ? "55" + c.whatsapp : c.whatsapp;
    caixa.append(el("summary", `${c.nome} · ${tem}`), el("p", c.email),
      el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" }));
    for (const [produto, rotulo] of [["launcher", "Launcher"], ["calibracao", "Calibração"]]) {
      const b = el("button", `${c[produto] ? "Desligar" : "Liberar"} ${rotulo}`);
      b.onclick = async () => {
        b.disabled = true;
        try { await api("admin/acesso", { cliente: c.id, produto, ligado: !c[produto] }); await painel(tela, api, sair); }
        catch (x) { situacao.textContent = x.message; b.disabled = false; }
      };
      caixa.append(b);
    }
    caixa.append(situacao); tela.append(caixa);
  }
  const { relatorios } = await api("admin/relatorios");
  tela.append(el("h2", `Relatórios do Diagnóstico CT (${relatorios.length})`));
  for (const r of relatorios)
    tela.append(el("a", r.id.slice(5), { href: `/api/admin/relatorio?id=${encodeURIComponent(r.id)}`, className: "acao" }));
  const form = el("form"), arquivo = el("input", null, { type: "file", name: "apk", accept: ".apk", required: true }),
    enviar = el("button", "Enviar aplicativo"), situacao = el("p", "", { className: "nota" });
  form.append(el("h2", "Aplicativo Diagnóstico CT"), arquivo, enviar, situacao);
  form.onsubmit = async e => {
    e.preventDefault(); enviar.disabled = true; situacao.textContent = "Enviando…";
    try { await api("admin/apk", new FormData(form)); situacao.textContent = "Aplicativo atualizado."; }
    catch (x) { situacao.textContent = x.message; } finally { enviar.disabled = false; }
  };
  tela.append(form);
  const tf = el("form"), ta = el("input", null, { type: "file", name: "apk", accept: ".apk", required: true }),
    tb = el("button", "Enviar app de teste"), ts = el("p", "", { className: "nota" });
  tf.append(el("h2", "Launcher de teste (grátis)"), ta, el("input", null, { type: "hidden", name: "tipo", value: "teste" }), tb, ts);
  tf.onsubmit = async e => {
    e.preventDefault(); tb.disabled = true; ts.textContent = "Enviando…";
    try { await api("admin/apk", new FormData(tf)); ts.textContent = "Aplicativo de teste publicado."; }
    catch (x) { ts.textContent = x.message; } finally { tb.disabled = false; }
  };
  tela.append(tf);
  const { versao: atual, codigo, completo } = await api("admin/versao-atual");
  const lf = el("form"), lc = el("input", null, { type: "text", name: "codigo", inputMode: "numeric", placeholder: "Ex.: 10007", required: true, value: codigo }), lv = el("input", null, { type: "text", name: "versao", placeholder: "Ex.: 1.6", required: true, value: atual }),
    la = el("input", null, { type: "file", name: "apk", accept: ".apk" }), lb = el("button", "Publicar versão do launcher"), ls = el("p", "", { className: "nota" });
  lf.append(el("h2", "Launcher à venda (Santa Fe)"), el("p", codigo ? `Versão publicada: ${atual} (versionCode ${codigo})` : "Nenhuma versão informada ainda.", { className: "nota" }),
    el("label", "versionCode (controla a atualização)"), lc, el("label", "Nome da versão"), lv, el("label", "APK novo (deixe vazio para só marcar a versão do atual)"), la, lb, ls);
  lf.onsubmit = async e => {
    e.preventDefault(); lb.disabled = true; ls.textContent = "Enviando…";
    try { await api("admin/launcher-versao", new FormData(lf)); await painel(tela, api, sair); }
    catch (x) { ls.textContent = x.message; lb.disabled = false; }
  };
  tela.append(lf);
  const cf = el("form"), cv = el("input", null, { type: "text", name: "versao", placeholder: "Ex.: 1.29", required: true, value: completo }),
    ca = el("input", null, { type: "file", name: "apk", accept: ".apk", required: true }), cb = el("button", "Enviar launcher completo"), cs = el("p", "", { className: "nota" });
  cf.append(el("h2", "Launcher completo (só seu)"), el("p", completo ? `Versão guardada: ${completo}` : "Nenhum arquivo enviado ainda.", { className: "nota" }),
    el("label", "Versão"), cv, el("label", "Arquivo APK"), ca, el("input", null, { type: "hidden", name: "tipo", value: "completo" }), cb, cs);
  cf.onsubmit = async e => {
    e.preventDefault(); cb.disabled = true; cs.textContent = "Enviando…";
    try { await api("admin/launcher-versao", new FormData(cf)); await painel(tela, api, sair); }
    catch (x) { cs.textContent = x.message; cb.disabled = false; }
  };
  tela.append(cf);
  if (completo) tela.append(el("a", "Baixar o launcher completo", { href: "/api/downloads/completo", className: "acao" }));
  const atualizar = el("button", "Atualizar"), saida = el("button", "Sair", { className: "link" });
  atualizar.onclick = () => painel(tela, api, sair); saida.onclick = sair;
  tela.append(el("a", "Página de downloads", { href: "/conta?area=downloads", className: "acao" }), atualizar, saida);
}
