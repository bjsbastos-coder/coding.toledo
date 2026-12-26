import { ESSENCIAIS, COMPLETOS } from "../public/campos.js";

const agora = () => Math.floor(Date.now() / 1000);
const LIMITE = 10 * 1024 * 1024;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const aleatorio = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const json = (d, status = 200, h = {}) => Response.json(d, { status, headers: { "Cache-Control": "no-store", ...h } });
const erro = (msg, status = 400) => json({ erro: msg }, status);

async function derivar(senha, sal) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
  const s = Uint8Array.from(sal.match(/../g), h => parseInt(h, 16));
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: s, iterations: 100000 }, k, 256));
}
const guardarSenha = async s => { const sal = aleatorio().slice(0, 32); return `${sal}:${await derivar(s, sal)}`; };
async function senhaConfere(s, guardada) {
  const [sal, h] = guardada.split(":");
  const novo = await derivar(s, sal);
  let dif = 0;
  for (let i = 0; i < h.length; i++) dif |= h.charCodeAt(i) ^ novo.charCodeAt(i);
  return dif === 0;
}

async function enviar(env, para, assunto, texto) {
  if (env.MODO_TESTE === "1")
    return env.DB.prepare("INSERT INTO caixa_teste(para,assunto,texto) VALUES(?,?,?)").bind(para, assunto, texto).run();
  await env.EMAIL.send({ to: para, from: env.REMETENTE, subject: assunto, text: texto });
}

async function criarToken(env, cliente, tipo, segundos) {
  const t = aleatorio();
  await env.DB.prepare("INSERT INTO tokens VALUES(?,?,?,?)").bind(await sha(t), cliente, tipo, agora() + segundos).run();
  return t;
}
const usarToken = async (env, t, tipo) =>
  env.DB.prepare("DELETE FROM tokens WHERE hash=? AND tipo=? AND expira>? RETURNING cliente").bind(await sha(String(t)), tipo, agora()).first();

// Máximo de 8 tentativas por chave a cada 15 minutos.
async function bloqueado(env, chave) {
  await env.DB.prepare("DELETE FROM tentativas WHERE quando<?").bind(agora() - 900).run();
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM tentativas WHERE chave=?").bind(chave).first("n");
  if (n >= 8) return true;
  await env.DB.prepare("INSERT INTO tentativas VALUES(?,?)").bind(chave, agora()).run();
  return false;
}

const cookie = (v, idade, url) =>
  `sessao=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${idade}${url.protocol === "https:" ? "; Secure" : ""}`;
const lerSessao = req => /(?:^|;\s*)sessao=([a-f0-9]+)/.exec(req.headers.get("Cookie") || "")?.[1];
async function quem(req, env) {
  const t = lerSessao(req);
  if (!t) return null;
  return env.DB.prepare("SELECT c.id,c.nome,c.email,c.whatsapp,c.confirmado FROM tokens t JOIN clientes c ON c.id=t.cliente WHERE t.hash=? AND t.tipo='sessao' AND t.expira>?")
    .bind(await sha(t), agora()).first();
}

const texto = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function cadastro(b, env, url) {
  const nome = texto(b.nome, 80), email = texto(b.email, 120).toLowerCase(), zap = texto(b.whatsapp, 30).replace(/\D/g, ""), senha = String(b.senha ?? "");
  if (nome.length < 2) return erro("Informe seu nome.");
  if (!emailOk(email)) return erro("E-mail inválido.");
  if (zap.length < 10 || zap.length > 13) return erro("WhatsApp inválido: use DDD e número.");
  if (senha.length < 8 || senha.length > 200) return erro("A senha precisa ter pelo menos 8 caracteres.");
  if (!b.aceite) return erro("É preciso aceitar o aviso sobre o uso dos dados.");
  const novo = await env.DB.prepare("INSERT OR IGNORE INTO clientes(nome,email,whatsapp,senha,criado) VALUES(?,?,?,?,?) RETURNING id")
    .bind(nome, email, zap, await guardarSenha(senha), agora()).first();
  // Mesma resposta se o e-mail já existe, para não revelar quem é cliente.
  if (novo && email === env.ADMIN_EMAIL) {
    await enviar(env, email, "Libere seu acesso - Coding Toledo", `Para liberar o acesso do dono, use "Esqueci minha senha":\n${url.origin}/conta`);
  } else if (novo) {
    const t = await criarToken(env, novo.id, "confirmar", 86400);
    await enviar(env, email, "Confirme seu e-mail - Coding Toledo", `Olá, ${nome}. Confirme seu cadastro:\n${url.origin}/conta?confirmar=${t}`);
  } else {
    await enviar(env, email, "Você já tem cadastro - Coding Toledo", `Este e-mail já está cadastrado. Entre ou use "Esqueci minha senha":\n${url.origin}/conta`);
  }
  return json({ ok: true });
}

async function pedido(req, env, cli) {
  const f = await req.formData();
  const d = { servico: texto(f.get("servico")), aspiracao: texto(f.get("aspiracao")) };
  if (!["zero", "correcao"].includes(d.servico)) return erro("Escolha o serviço.");
  if (!["aspirado", "turbo", "compressor"].includes(d.aspiracao)) return erro("Informe se é aspirado, turbo ou compressor.");
  const arq = {};
  for (const [campo, ext] of [["mapa", ".ftm"], ["log", ".csv"]]) {
    const a = f.get(campo);
    if (!a || typeof a === "string" || !a.size) continue;
    if (!a.name.toLowerCase().endsWith(ext)) return erro(`O arquivo de ${campo} precisa ser ${ext}.`);
    if (a.size > LIMITE) return erro("Cada arquivo pode ter até 10 MB.");
    arq[campo] = a;
  }
  if (d.servico === "correcao" && !(arq.mapa && arq.log)) return erro("Para correção, envie o mapa (.ftm) e o log (.csv).");
  const obrigatorios = [...ESSENCIAIS];
  if (d.aspiracao !== "aspirado") obrigatorios.push(["pressao", "Pressão desejada"]);
  if (!arq.mapa) obrigatorios.push(...COMPLETOS);
  for (const [k, rotulo] of obrigatorios) {
    d[k] = texto(f.get(k));
    if (!d[k]) return erro(`Preencha: ${rotulo} (ou escreva "não sei").`);
  }
  const pasta = `pedidos/${cli.id}/${aleatorio().slice(0, 16)}`;
  const chaves = {};
  for (const [campo, a] of Object.entries(arq)) {
    chaves[campo] = `${pasta}/${campo}.${campo === "mapa" ? "ftm" : "csv"}`;
    await env.ARQUIVOS.put(chaves[campo], a.stream());
  }
  const { id } = await env.DB.prepare("INSERT INTO pedidos(cliente,dados,mapa,log,criado) VALUES(?,?,?,?,?) RETURNING id")
    .bind(cli.id, JSON.stringify(d), chaves.mapa ?? null, chaves.log ?? null, agora()).first();
  const linhas = Object.entries(d).map(([k, v]) => `${k}: ${v}`).join("\n");
  try {
    await enviar(env, env.AVISO_EMAIL, `Novo pedido de calibração #${id}`,
      `${cli.nome} - ${cli.email} - WhatsApp ${cli.whatsapp}\n\n${linhas}\n\nMapa: ${chaves.mapa ?? "não enviado"}\nLog: ${chaves.log ?? "não enviado"}`);
  } catch (e) { console.error("Aviso não enviado", id, e.message); }
  return json({ ok: true, id });
}

const ehDono = (c, env) => !!c && !!c.confirmado && c.email === env.ADMIN_EMAIL;

async function admin(req, env, url, rota) {
  if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
  if (rota === "admin/pedidos") {
    const { results } = await env.DB.prepare("SELECT p.id,p.dados,p.mapa,p.log,p.criado,c.nome,c.email,c.whatsapp FROM pedidos p JOIN clientes c ON c.id=p.cliente ORDER BY p.id DESC LIMIT 100").all();
    return json({ pedidos: results.map(p => ({ ...p, dados: JSON.parse(p.dados), mapa: !!p.mapa, log: !!p.log })) });
  }
  if (rota === "admin/clientes") {
    const clientes = (await env.DB.prepare("SELECT id,nome,email,whatsapp FROM clientes WHERE confirmado=1 AND email<>? ORDER BY id DESC LIMIT 200").bind(env.ADMIN_EMAIL).all()).results;
    const carros = (await env.DB.prepare("SELECT cliente,multimidia,android,carro FROM launcher ORDER BY id DESC LIMIT 500").all()).results;
    const libs = (await env.DB.prepare("SELECT id,cliente,nome FROM liberacoes ORDER BY id DESC LIMIT 500").all()).results;
    return json({ clientes: clientes.map(c => ({ ...c, carros: carros.filter(x => x.cliente === c.id), arquivos: libs.filter(x => x.cliente === c.id) }))
      .sort((a, b) => Number(b.carros.length > 0) - Number(a.carros.length > 0)) });
  }
  if (rota === "admin/launcher") {
    const { results } = await env.DB.prepare("SELECT l.id,l.multimidia,l.android,l.carro,c.nome,c.email,c.whatsapp FROM launcher l JOIN clientes c ON c.id=l.cliente ORDER BY l.id DESC LIMIT 100").all();
    return json({ pedidos: results });
  }
  if (rota === "admin/relatorios") {
    const r = await env.ARQUIVOS.list({ prefix: "diag/", limit: 1000 });
    return json({ relatorios: r.objects.map(o => ({ id: o.key, tamanho: o.size })).reverse().slice(0, 100) });
  }
  if (rota === "admin/relatorio") {
    const id = url.searchParams.get("id") || "";
    const obj = /^diag\/[\w-]+\.txt$/.test(id) && await env.ARQUIVOS.get(id);
    if (!obj) return erro("Arquivo não encontrado.", 404);
    return new Response(obj.body, { headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="${id.slice(5)}"` } });
  }
  if (rota === "admin/arquivo") {
    const tipo = url.searchParams.get("tipo"), id = +url.searchParams.get("id");
    if (!["mapa", "log"].includes(tipo)) return erro("Não encontrado.", 404);
    const p = await env.DB.prepare("SELECT mapa,log FROM pedidos WHERE id=?").bind(id).first();
    const obj = p?.[tipo] && await env.ARQUIVOS.get(p[tipo]);
    if (!obj) return erro("Arquivo não encontrado.", 404);
    return new Response(obj.body, { headers: { "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="pedido-${id}-${tipo}.${tipo === "mapa" ? "ftm" : "csv"}"` } });
  }
  return erro("Não encontrado.", 404);
}

async function launcher(b, env, cli) {
  const d = { multimidia: texto(b.multimidia), android: texto(b.android, 40), carro: texto(b.carro) };
  if (!d.multimidia || !d.android || !d.carro) return erro('Preencha os três campos (ou escreva "não sei").');
  const { id } = await env.DB.prepare("INSERT INTO launcher(cliente,multimidia,android,carro,criado) VALUES(?,?,?,?,?) RETURNING id")
    .bind(cli.id, d.multimidia, d.android, d.carro, agora()).first();
  try {
    await enviar(env, env.AVISO_EMAIL, `Interesse no launcher #${id}`, `${cli.nome} - ${cli.email} - WhatsApp ${cli.whatsapp}\n\nMultimídia: ${d.multimidia}\nAndroid: ${d.android}\nCarro: ${d.carro}`);
  } catch (e) { console.error("Aviso não enviado", id, e.message); }
  return json({ ok: true, id });
}

// O Diagnóstico CT é para todo cliente confirmado; o launcher, só o que o dono liberar para cada um.
const PADRAO = "CodingToledoLauncher.apk", DIAGNOSTICO = "apps/DiagnosticoCT.apk";

async function baixar(req, env, id) {
  const c = await quem(req, env);
  if (!c) return erro("Entre na sua conta.", 401);
  if (!c.confirmado) return erro("Confirme seu e-mail antes de baixar.", 403);
  if (!id) {
    const libs = (await env.DB.prepare("SELECT id,nome,chave FROM liberacoes WHERE cliente=? ORDER BY id DESC").bind(c.id).all()).results;
    const lista = await Promise.all([...libs.map(l => ({ id: "l" + l.id, nome: l.nome, chave: l.chave })), { id: "diagnostico", nome: "Diagnóstico CT", chave: DIAGNOSTICO }]
      .map(async d => { const o = await env.ARQUIVOS.head(d.chave); return o && { id: d.id, nome: d.nome, tamanho: o.size }; }));
    return json({ arquivos: lista.filter(Boolean), liberado: libs.length > 0 });
  }
  let chave = DIAGNOSTICO, arquivo = "DiagnosticoCT.apk";
  if (id !== "diagnostico") {
    // A liberação precisa ser do próprio cliente: o número sozinho não dá acesso.
    const l = /^l\d+$/.test(id) && await env.DB.prepare("SELECT nome,chave FROM liberacoes WHERE id=? AND cliente=?").bind(+id.slice(1), c.id).first();
    if (!l) return erro("Não encontrado.", 404);
    ({ chave, nome: arquivo } = l);
  }
  const obj = await env.ARQUIVOS.get(chave);
  if (!obj) return erro("Aplicativo ainda não disponível.", 404);
  return new Response(obj.body, { headers: { "Content-Type": "application/vnd.android.package-archive", "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${arquivo}"` } });
}

// Mesmo contrato do projeto diagnostico-ct na Vercel: o aplicativo só muda de endereço.
async function relatorio(req, env) {
  const nao = (erro, status) => json({ ok: false, erro }, status);
  if (req.method !== "POST") return nao("metodo", 405);
  if (!env.CT_TOKEN || req.headers.get("x-ct-token") !== env.CT_TOKEN) return nao("nao autorizado", 401);
  if (+req.headers.get("Content-Length") > 3600000) return nao("relatorio grande demais", 413);
  if (await bloqueado(env, "ct:" + (req.headers.get("CF-Connecting-IP") || "local"))) return nao("muitas tentativas", 429);
  const corpo = await req.text();
  if (corpo.length < 200) return nao("relatorio vazio", 400);
  if (corpo.length > 900000) return nao("relatorio grande demais", 413);
  const modelo = (req.headers.get("x-ct-modelo") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "central";
  const data = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const id = `diag/${data}_${modelo}-${aleatorio().slice(0, 8)}.txt`;
  await env.ARQUIVOS.put(id, corpo);
  try { await enviar(env, env.AVISO_EMAIL, "Novo relatório do Diagnóstico CT", `Central: ${modelo}\nArquivo: ${id}`); }
  catch (e) { console.error("Aviso não enviado", id, e.message); }
  return json({ ok: true, id });
}

async function api(req, env, url) {
  const rota = url.pathname.slice(5);
  if (rota === "enviar") return relatorio(req, env);
  if (rota === "eu" && req.method === "GET") { const c = await quem(req, env); return json({ cliente: c && { ...c, dono: ehDono(c, env) } }); }
  if (rota === "diagnostico" && req.method === "GET") return baixar(req, env, "diagnostico");
  if ((rota === "downloads" || rota.startsWith("downloads/")) && req.method === "GET") return baixar(req, env, rota.slice(10));
  if (rota.startsWith("admin/") && req.method === "GET") return admin(req, env, url, rota);
  if (req.method !== "POST") return erro("Não encontrado.", 404);
  if (req.headers.get("Origin") !== url.origin) return erro("Origem não permitida.", 403);
  const ip = req.headers.get("CF-Connecting-IP") || "local";

  if (rota === "admin/liberar") {
    if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
    if (+req.headers.get("Content-Length") > 60 * 1024 * 1024) return erro("Arquivo grande demais.", 413);
    const f = await req.formData(), a = f.get("arquivo");
    const cli = await env.DB.prepare("SELECT id FROM clientes WHERE id=? AND confirmado=1").bind(+f.get("cliente")).first();
    if (!cli) return erro("Cliente não encontrado.", 404);
    let chave = PADRAO, nome = PADRAO;
    if (a && typeof a !== "string" && a.size) {
      if (!a.name.toLowerCase().endsWith(".apk") || (await a.slice(0, 2).text()) !== "PK") return erro("Escolha um arquivo .apk.");
      nome = a.name.replace(/[^\w.-]/g, "_").slice(-80);
      chave = `clientes/${cli.id}/${aleatorio().slice(0, 16)}.apk`;
      await env.ARQUIVOS.put(chave, a.stream());
    } else if (!(await env.ARQUIVOS.head(PADRAO))) return erro("O launcher padrão não está no armazenamento.", 404);
    await env.DB.prepare("INSERT INTO liberacoes(cliente,nome,chave,criado) VALUES(?,?,?,?)").bind(cli.id, nome, chave, agora()).run();
    return json({ ok: true });
  }
  if (rota === "admin/retirar") {
    if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
    const { id } = await req.json().catch(() => ({}));
    const l = await env.DB.prepare("DELETE FROM liberacoes WHERE id=? RETURNING chave").bind(+id).first();
    if (!l) return erro("Liberação não encontrada.", 404);
    if (l.chave.startsWith("clientes/")) await env.ARQUIVOS.delete(l.chave);
    return json({ ok: true });
  }
  if (rota === "admin/apk") {
    if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
    if (+req.headers.get("Content-Length") > 60 * 1024 * 1024) return erro("Arquivo grande demais.", 413);
    const a = (await req.formData()).get("apk");
    if (!a || typeof a === "string" || !a.name.toLowerCase().endsWith(".apk") || (await a.slice(0, 2).text()) !== "PK") return erro("Escolha um arquivo .apk.");
    await env.ARQUIVOS.put("apps/DiagnosticoCT.apk", a.stream());
    return json({ ok: true });
  }
  if (rota === "pedido") {
    const cli = await quem(req, env);
    if (!cli) return erro("Entre na sua conta.", 401);
    if (!cli.confirmado) return erro("Confirme seu e-mail antes de enviar.", 403);
    if (+req.headers.get("Content-Length") > 2 * LIMITE + 100000) return erro("Arquivos grandes demais.", 413);
    return pedido(req, env, cli);
  }
  const b = await req.json().catch(() => ({}));
  if (rota === "launcher") {
    const cli = await quem(req, env);
    if (!cli) return erro("Entre na sua conta.", 401);
    if (!cli.confirmado) return erro("Confirme seu e-mail antes de enviar.", 403);
    if (await bloqueado(env, "lan:" + cli.id)) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
    return launcher(b, env, cli);
  }
  if (rota === "cadastro") {
    if (await bloqueado(env, "cad:" + ip)) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
    return cadastro(b, env, url);
  }
  if (rota === "confirmar") {
    const t = await usarToken(env, b.token, "confirmar");
    if (!t) return erro("Link inválido ou vencido.");
    // A conta do dono só é liberada por /redefinir, que troca a senha e derruba sessões.
    await env.DB.prepare("UPDATE clientes SET confirmado=1 WHERE id=? AND email<>?").bind(t.cliente, env.ADMIN_EMAIL).run();
    return json({ ok: true });
  }
  if (rota === "entrar") {
    const email = texto(b.email, 120).toLowerCase();
    if (await bloqueado(env, `login:${ip}:${email}`)) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
    const c = await env.DB.prepare("SELECT id,senha FROM clientes WHERE email=?").bind(email).first();
    if (!c || !(await senhaConfere(String(b.senha ?? ""), c.senha))) return erro("E-mail ou senha incorretos.", 401);
    const t = await criarToken(env, c.id, "sessao", 7 * 86400);
    return json({ ok: true }, 200, { "Set-Cookie": cookie(t, 7 * 86400, url) });
  }
  if (rota === "sair") {
    const t = lerSessao(req);
    if (t) await env.DB.prepare("DELETE FROM tokens WHERE hash=?").bind(await sha(t)).run();
    return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0, url) });
  }
  if (rota === "reenviar") {
    const c = await quem(req, env);
    if (!c || c.confirmado) return json({ ok: true });
    if (await bloqueado(env, "conf:" + c.id)) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
    const t = await criarToken(env, c.id, "confirmar", 86400);
    await enviar(env, c.email, "Confirme seu e-mail - Coding Toledo", `Confirme seu cadastro:\n${url.origin}/conta?confirmar=${t}`);
    return json({ ok: true });
  }
  if (rota === "esqueci") {
    const email = texto(b.email, 120).toLowerCase();
    if (await bloqueado(env, "esq:" + ip)) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
    const c = await env.DB.prepare("SELECT id FROM clientes WHERE email=?").bind(email).first();
    if (c) {
      const t = await criarToken(env, c.id, "senha", 3600);
      await enviar(env, email, "Nova senha - Coding Toledo", `Crie uma nova senha (vale por 1 hora):\n${url.origin}/conta?senha=${t}`);
    }
    return json({ ok: true });
  }
  if (rota === "redefinir") {
    const senha = String(b.senha ?? "");
    if (senha.length < 8 || senha.length > 200) return erro("A senha precisa ter pelo menos 8 caracteres.");
    const t = await usarToken(env, b.token, "senha");
    if (!t) return erro("Link inválido ou vencido.");
    // Quem redefine pelo link provou que o e-mail é dele; sessões antigas caem.
    await env.DB.batch([
      env.DB.prepare("UPDATE clientes SET senha=?, confirmado=1 WHERE id=?").bind(await guardarSenha(senha), t.cliente),
      env.DB.prepare("DELETE FROM tokens WHERE cliente=?").bind(t.cliente)]);
    return json({ ok: true });
  }
  return erro("Não encontrado.", 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return api(req, env, url);
    // Caixa de e-mails simulada: só existe no modo de teste.
    if (url.pathname === "/teste/emails" && env.MODO_TESTE === "1")
      return json((await env.DB.prepare("SELECT para,assunto,texto FROM caixa_teste ORDER BY id DESC LIMIT 20").all()).results);
    return env.ASSETS.fetch(req);
  }
};
