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
  const { clientes } = await api("admin/clientes");
  tela.append(el("h2", `Clientes e liberações (${clientes.length})`));
  for (const c of clientes) {
    const caixa = el("details", null, { className: "pedido" });
    const zap = c.whatsapp.length <= 11 ? "55" + c.whatsapp : c.whatsapp;
    caixa.append(el("summary", `${c.nome}${c.carros[0] ? " · " + c.carros[0].carro : ""} · ${c.arquivos.length ? "liberado" : "sem arquivo"}`), el("p", c.email),
      el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" }));
    for (const i of c.carros) caixa.append(el("p", `${i.carro} · ${i.multimidia} · Android ${i.android}`, { className: "nota" }));
    const situacao = el("p", "", { className: "nota" });
    const fazer = async (botao, rota, corpo) => {
      botao.disabled = true; situacao.textContent = "Enviando…";
      try { await api(rota, corpo); await painel(tela, api, sair); } catch (x) { situacao.textContent = x.message; botao.disabled = false; }
    };
    for (const a of c.arquivos) {
      const tirar = el("button", `Retirar ${a.nome}`, { className: "link" });
      tirar.onclick = () => confirm(`Retirar ${a.nome} de ${c.nome}?`) && fazer(tirar, "admin/retirar", { id: a.id });
      caixa.append(tirar);
    }
    const form = el("form"), arquivo = el("input", null, { type: "file", name: "arquivo", accept: ".apk", required: true }),
      mandar = el("button", "Enviar arquivo deste cliente"), padrao = el("button", "Liberar o launcher padrão", { type: "button" });
    form.append(arquivo, mandar);
    const dados = () => { const f = new FormData(); f.set("cliente", c.id); return f; };
    form.onsubmit = e => { e.preventDefault(); const f = dados(); f.set("arquivo", arquivo.files[0]); fazer(mandar, "admin/liberar", f); };
    padrao.onclick = () => fazer(padrao, "admin/liberar", dados());
    caixa.append(form, padrao, situacao); tela.append(caixa);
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
  const atualizar = el("button", "Atualizar"), saida = el("button", "Sair", { className: "link" });
  atualizar.onclick = () => painel(tela, api, sair); saida.onclick = sair;
  tela.append(el("a", "Página de downloads", { href: "/conta?area=downloads", className: "acao" }), atualizar, saida);
}
