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
  return env.DB.prepare("SELECT c.id,c.nome,c.email,c.whatsapp,c.confirmado,c.calibracao,c.launcher FROM tokens t JOIN clientes c ON c.id=t.cliente WHERE t.hash=? AND t.tipo='sessao' AND t.expira>?")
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
  if (rota === "admin/versao-atual") {
    const o = await env.ARQUIVOS.head("CodingToledoLauncher.apk");
    const inteiro = await env.ARQUIVOS.head(DOWNLOADS.completo.chave);
    return json({ versao: o?.customMetadata?.versao || "", codigo: o?.customMetadata?.codigo || "", completo: inteiro?.customMetadata?.versao || "" });
  }
  if (rota === "admin/clientes") {
    const clientes = (await env.DB.prepare("SELECT id,nome,email,whatsapp,calibracao,launcher FROM clientes WHERE confirmado=1 AND email<>? ORDER BY id DESC LIMIT 200").bind(env.ADMIN_EMAIL).all()).results;
    return json({ clientes });
  }
  if (rota === "admin/vendas") {
    const { results } = await env.DB.prepare("SELECT c.valor,c.cupom,c.pago,k.nome,k.email FROM compras c JOIN clientes k ON k.id=c.cliente WHERE c.status='paga' ORDER BY c.pago DESC LIMIT 100").all();
    return json({ vendas: results });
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

// Arquivos que o cliente logado pode baixar. Só estas chaves do bucket saem por aqui.
const DOWNLOADS = {
  launcher: { chave: "CodingToledoLauncher.apk", arquivo: "CodingToledoLauncher.apk", nome: "Coding Toledo Launcher" },
  completo: { chave: "apps/LauncherCompleto.apk", arquivo: "CodingToledoLauncherCompleto.apk", nome: "Launcher completo (só o dono)" },
  teste: { chave: "apps/LauncherTeste.apk", arquivo: "CodingToledoLauncherTeste.apk", nome: "Launcher de teste (grátis)" },
  diagnostico: { chave: "apps/DiagnosticoCT.apk", arquivo: "DiagnosticoCT.apk", nome: "Diagnóstico CT" },
};

async function baixar(req, env, id) {
  const c = await quem(req, env);
  if (!c) return erro("Entre na sua conta.", 401);
  if (!c.confirmado) return erro("Confirme seu e-mail antes de baixar.", 403);
  if (!id) {
    const liberado = temLauncher(c, env);
    const lista = await Promise.all(Object.entries(DOWNLOADS).filter(([id]) => (id !== "launcher" || liberado) && (id !== "completo" || ehDono(c, env))).map(async ([id, d]) => {
      const o = await env.ARQUIVOS.head(d.chave);
      return o && { id, nome: d.nome, tamanho: o.size };
    }));
    return json({ arquivos: lista.filter(Boolean), liberado });
  }
  if (!Object.hasOwn(DOWNLOADS, id)) return erro("Não encontrado.", 404);
  if (id === "launcher" && !temLauncher(c, env)) return erro(SEM_LAUNCHER, 403);
  if (id === "completo" && !ehDono(c, env)) return erro("Acesso restrito.", 403);
  const d = DOWNLOADS[id];
  const obj = await env.ARQUIVOS.get(d.chave);
  if (!obj) return erro("Aplicativo ainda não disponível.", 404);
  return new Response(obj.body, { headers: { "Content-Type": "application/vnd.android.package-archive", "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${d.arquivo}"` } });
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
  const id = `diag/${data}_${modelo}_${aleatorio().slice(0, 8)}.txt`;
  await env.ARQUIVOS.put(id, corpo);
  try { await enviar(env, env.AVISO_EMAIL, "Novo relatório do Diagnóstico CT", `Central: ${modelo}\nArquivo: ${id}`); }
  catch (e) { console.error("Aviso não enviado", id, e.message); }
  return json({ ok: true, id });
}

// Lista e leitura dos relatórios: com a conta do dono ou com ?k= igual ao segredo CT_ADMIN (se existir).
async function relatorios(req, env, url, rota) {
  const k = url.searchParams.get("k") || "";
  const comChave = !!env.CT_ADMIN && env.CT_ADMIN.length >= 16 && (await sha(k)) === (await sha(env.CT_ADMIN));
  if (!comChave && !ehDono(await quem(req, env), env)) return erro("nao autorizado", 401);
  const itens = [];
  let cursor;
  do {
    const r = await env.ARQUIVOS.list({ prefix: "diag/", cursor });
    itens.push(...r.objects);
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  itens.sort((a, b) => b.uploaded - a.uploaded || b.key.localeCompare(a.key));
  const seguro = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (rota === "ver") {
    const n = url.searchParams.get("n") ?? "0";
    const item = /^\d+$/.test(n) && itens[+n];
    const obj = item && await env.ARQUIVOS.get(item.key);
    if (!obj) return erro("Relatório não encontrado.", 404);
    return new Response(obj.body, { headers: { ...seguro, "Content-Type": "text/plain; charset=utf-8" } });
  }
  const quando = d => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const chave = comChave ? `k=${encodeURIComponent(k)}&` : "";
  const linhas = itens.map((o, n) => `<li><a href="/api/ver?${chave}n=${n}">${quando(o.uploaded)}</a> · ${Math.max(1, Math.round(o.size / 1024))} KB<br><small>${o.key.slice(5).replace(/[<>&"]/g, "")}</small></li>`).join("");
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relatórios</title><body style="font:16px system-ui;padding:16px"><h1>Relatórios do Diagnóstico CT (${itens.length})</h1><ul>${linhas || "<li>Nenhum ainda.</li>"}</ul>`,
    { headers: { ...seguro, "Content-Type": "text/html; charset=utf-8" } });
}

// Acesso ao launcher: liberado pelo dono, cliente por cliente (o dono sempre tem).
const temLauncher = (c, env) => !!c && (!!c.launcher || c.email === env.ADMIN_EMAIL);
const SEM_LAUNCHER = "Seu launcher ainda não foi liberado. Fale com a Coding Toledo.";

// Login e atualização do launcher instalado na multimídia. Não é navegador: não manda Origin nem cookie.
const APK_LAUNCHER = "CodingToledoLauncher.apk";
// O dono atualiza o launcher completo dele; os clientes, o que está à venda.
const apkDe = async (env, c) => (ehDono(c, env) && (await env.ARQUIVOS.head(DOWNLOADS.completo.chave)) ? DOWNLOADS.completo.chave : APK_LAUNCHER);
const naoLauncher = (erroTxt, status) => json({ ok: false, erro: erroTxt }, status);
async function doToken(env, t, tipo) {
  if (!t) return null;
  return env.DB.prepare("SELECT c.id,c.confirmado,c.email,c.launcher FROM tokens t JOIN clientes c ON c.id=t.cliente WHERE t.hash=? AND t.tipo=? AND t.expira>?")
    .bind(await sha(t), tipo, agora()).first();
}
const bearer = req => /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization") || "")?.[1];

// Licença do launcher pago: o servidor assina e o app só confere com a chave pública, sem internet.
// O par nasce aqui na primeira vez e a parte privada nunca sai do banco.
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const b64url = b => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
async function chaveLicenca(env) {
  const ler = () => env.DB.prepare("SELECT valor FROM config WHERE chave='licenca_rsa'").first("valor");
  let v = await ler();
  if (!v) {
    const par = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]);
    const novo = { privada: b64(await crypto.subtle.exportKey("pkcs8", par.privateKey)), publica: b64(await crypto.subtle.exportKey("spki", par.publicKey)) };
    await env.DB.prepare("INSERT OR IGNORE INTO config VALUES('licenca_rsa',?)").bind(JSON.stringify(novo)).run();
    v = await ler();
  }
  return JSON.parse(v);
}

async function assinarLicenca(env, cliente, centralId) {
  const { privada } = await chaveLicenca(env);
  const k = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(privada), c => c.charCodeAt(0)), RSA, false, ["sign"]);
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ conta: String(cliente), centralId, emitido: agora(), validade: null, v: 1 })));
  return payload + "." + b64url(await crypto.subtle.sign(RSA.name, k, new TextEncoder().encode(payload)));
}

// Mesma central em duas contas: algumas multimídias clonadas repetem o identificador. Só avisa.
async function avisarRepetida(env, c, central) {
  const outra = await env.DB.prepare("SELECT cliente FROM launcher_central WHERE central=? AND cliente<>? LIMIT 1").bind(central, c.id).first();
  if (!outra) return;
  try { await enviar(env, env.AVISO_EMAIL, "Mesma central em duas contas", `Contas ${outra.cliente} e ${c.id} (${c.email}) usam a mesma central: ${central}. Vale conferir.`); }
  catch (e) { console.error("Aviso de central repetida não enviado", e.message); }
}

// Uma conta, uma central. Trocar: uma vez a cada TROCA_DIAS dias.
async function licenciar(req, env, transferir) {
  const c = await doToken(env, bearer(req), "launcher");
  if (!c?.confirmado) return naoLauncher("Token inválido ou expirado.", 401);
  if (!temLauncher(c, env)) return json({ ok: false, erro: "SEM_COMPRA" });
  const b = await req.json().catch(() => null);
  const centralId = String(b?.centralId ?? ""), central = centralId.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(central)) return naoLauncher("centralId inválido.", 400);
  const nova = await env.DB.prepare("INSERT OR IGNORE INTO launcher_central(cliente,central,criado) VALUES(?,?,?)").bind(c.id, central, agora()).run();
  if (nova.meta.changes) await avisarRepetida(env, c, central);
  else {
    const atual = await env.DB.prepare("SELECT central,trocado FROM launcher_central WHERE cliente=?").bind(c.id).first();
    if (atual.central !== central) {
      if (!transferir) return json({ ok: false, erro: "OUTRA_CENTRAL" });
      const prazo = (+env.TROCA_DIAS || 30) * 86400;
      const r = await env.DB.prepare("UPDATE launcher_central SET central=?,trocado=? WHERE cliente=? AND central=? AND (trocado IS NULL OR trocado<=?)")
        .bind(central, agora(), c.id, atual.central, agora() - prazo).run();
      if (!r.meta.changes) return json({ ok: false, erro: "LIMITE_TROCA", disponivelEm: atual.trocado + prazo });
      await env.DB.prepare("INSERT INTO launcher_trocas(cliente,de,para,quando) VALUES(?,?,?,?)").bind(c.id, atual.central, central, agora()).run();
      await avisarRepetida(env, c, central);
    }
  }
  return json({ ok: true, licenca: await assinarLicenca(env, c.id, centralId), conta: String(c.id), validade: null });
}

async function apiLauncher(req, env, url, rota) {
  if (rota === "launcher/ativar" || rota === "launcher/transferir")
    return req.method === "POST" ? licenciar(req, env, rota === "launcher/transferir") : naoLauncher("metodo", 405);
  if (rota === "launcher/login") {
    if (req.method !== "POST") return naoLauncher("metodo", 405);
    const b = await req.json().catch(() => null);
    const email = texto(b?.usuario, 120).toLowerCase(), senha = String(b?.senha ?? "");
    if (!email || !senha || senha.length > 200) return naoLauncher("Informe usuário e senha.", 401);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (await bloqueado(env, `lan-login:${ip}:${email}`)) return naoLauncher("Muitas tentativas. Aguarde 15 minutos.", 429);
    const c = await env.DB.prepare("SELECT id,senha,confirmado,email,launcher FROM clientes WHERE email=?").bind(email).first();
    if (!c || !(await senhaConfere(senha, c.senha))) return naoLauncher("Usuário ou senha incorretos.", 401);
    if (!c.confirmado) return naoLauncher("Confirme seu e-mail antes de entrar.", 401);
    if (!temLauncher(c, env)) return naoLauncher(SEM_LAUNCHER, 403);
    // Vale por 1 ano; trocar a senha no site derruba o token.
    return json({ ok: true, token: await criarToken(env, c.id, "launcher", 365 * 86400) });
  }
  if (req.method !== "GET") return naoLauncher("metodo", 405);
  if (rota === "launcher/chave") return json({ ok: true, publica: (await chaveLicenca(env)).publica, algoritmo: "SHA256withRSA" });
  if (rota === "launcher/versao") {
    const c = await doToken(env, bearer(req), "launcher");
    if (!c?.confirmado) return naoLauncher("Token inválido ou expirado.", 401);
    if (!temLauncher(c, env)) return naoLauncher(SEM_LAUNCHER, 403);
    const chave = await apkDe(env, c), o = await env.ARQUIVOS.head(chave);
    const versao = o?.customMetadata?.versao, versaoCode = +o?.customMetadata?.codigo;
    if (!versao || (!versaoCode && chave === APK_LAUNCHER)) return naoLauncher("Versão ainda não publicada.", 404);
    const t = await criarToken(env, c.id, "baixar", 3600);
    return json({ ok: true, ...(versaoCode && { versaoCode }), versaoNome: versao, versao, tamanho: o.size, url: `${url.origin}/api/launcher/apk?t=${t}` });
  }
  if (rota === "launcher/apk") {
    const c = (await doToken(env, url.searchParams.get("t"), "baixar")) || (await doToken(env, bearer(req), "launcher"));
    if (!c?.confirmado) return naoLauncher("Link inválido ou expirado.", 401);
    if (!temLauncher(c, env)) return naoLauncher(SEM_LAUNCHER, 403);
    const obj = await env.ARQUIVOS.get(await apkDe(env, c));
    if (!obj) return naoLauncher("Arquivo não encontrado.", 404);
    return new Response(obj.body, { headers: { "Content-Type": "application/vnd.android.package-archive", "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store", "Content-Length": String(obj.size), "Content-Disposition": `attachment; filename="${APK_LAUNCHER}"` } });
  }
  return naoLauncher("Não encontrado.", 404);
}

// Venda do launcher pela InfinitePay. Só libera depois de conferir o pagamento direto com eles.
const infinite = env => env.INFINITE_API || "https://api.checkout.infinitepay.io";
const reais = c => "R$ " + (c / 100).toFixed(2).replace(".", ",");

async function precoLauncher(env, cupom) {
  const digitado = texto(cupom, 30).toUpperCase();
  // O cupom fica no banco, não no código (o repositório é público).
  const certo = digitado && (await env.DB.prepare("SELECT valor FROM config WHERE chave='cupom'").first("valor"));
  const comCupom = !!certo && digitado === String(certo).toUpperCase();
  return { valor: comCupom ? +env.PRECO_CUPOM : +env.PRECO, comCupom, cupomInvalido: !!digitado && !comCupom };
}

async function comprar(b, env, url, cli) {
  if (!env.INFINITEPAY_KEY) return erro("A compra pelo site ainda não está disponível.", 503);
  if (cli.launcher) return erro("Seu launcher já está liberado.");
  if (await bloqueado(env, "compra:" + cli.id)) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
  const p = await precoLauncher(env, b.cupom);
  if (p.cupomInvalido) return erro("Cupom inválido.");
  const nsu = aleatorio().slice(0, 32);
  await env.DB.prepare("INSERT INTO compras(cliente,nsu,valor,cupom,status,criado) VALUES(?,?,?,?,'aberta',?)")
    .bind(cli.id, nsu, p.valor, p.comCupom ? 1 : 0, agora()).run();
  const r = await fetch(infinite(env) + "/links", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Api-Key": env.INFINITEPAY_KEY },
    body: JSON.stringify({
      handle: env.INFINITE_HANDLE, order_nsu: nsu, redirect_url: `${url.origin}/conta`, webhook_url: `${url.origin}/api/infinitepay`,
      items: [{ quantity: 1, price: p.valor, description: "Launcher Santa Fe - leitura OBD2" }],
      customer: { name: cli.nome, email: cli.email },
      // assured_installments 0: as taxas do cartão ficam com o comprador.
      options: { assured_installments: 0, payment_methods_enabled: ["credit_card", "pix"], single_payment: true,
        valid_until: new Date(Date.now() + 86400000).toISOString().slice(0, 19) + "Z" },
    }),
  }).catch(() => null);
  const d = r && r.ok ? await r.json().catch(() => null) : null;
  const link = d && (d.url || d.link || d.checkout_url);
  if (!link || !String(link).startsWith("https://")) {
    console.error("InfinitePay /links falhou", r && r.status, d && Object.keys(d).join(","));
    return erro("Não foi possível abrir o pagamento agora. Tente de novo ou chame no WhatsApp.", 502);
  }
  return json({ ok: true, link });
}

async function confirmarCompra(env, nsu, slug, transacao) {
  const compra = await env.DB.prepare("SELECT c.id,c.cliente,c.valor,c.status,k.nome,k.email,k.whatsapp FROM compras c JOIN clientes k ON k.id=c.cliente WHERE c.nsu=?").bind(nsu).first();
  if (!compra) return "desconhecida";
  if (compra.status === "paga") return "paga";
  if (!slug || !transacao) return "aguardando";
  const r = await fetch(infinite(env) + "/payment_check", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handle: env.INFINITE_HANDLE, order_nsu: nsu, transaction_nsu: transacao, slug }),
  }).catch(() => null);
  const d = r && r.ok ? await r.json().catch(() => null) : null;
  if (!d || d.success !== true || d.paid !== true || !(Number(d.amount) >= compra.valor)) return "aguardando";
  // OR IGNORE: a mesma transação não paga dois pedidos; o RETURNING evita avisar duas vezes.
  const nova = await env.DB.prepare("UPDATE OR IGNORE compras SET status='paga', transacao=?, pago=? WHERE id=? AND status<>'paga' RETURNING id")
    .bind(transacao, agora(), compra.id).first();
  if (!nova) return "aguardando";
  await env.DB.prepare("UPDATE clientes SET launcher=1 WHERE id=?").bind(compra.cliente).run();
  try {
    await enviar(env, env.AVISO_EMAIL, `Venda do launcher: ${reais(compra.valor)}`, `${compra.nome} - ${compra.email} - WhatsApp ${compra.whatsapp}\nAcesso liberado automaticamente.`);
    await enviar(env, compra.email, "Seu launcher está liberado - Coding Toledo", `Pagamento confirmado. Baixe o launcher na sua conta:\nhttps://codingtoledo.com.br/downloads`);
  } catch (e) { console.error("Aviso de venda não enviado", compra.id, e.message); }
  return "paga";
}

async function api(req, env, url) {
  const rota = url.pathname.slice(5);
  if (rota === "enviar") return relatorio(req, env);
  if (rota === "infinitepay" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    const estado = await confirmarCompra(env, texto(b.order_nsu, 64), texto(b.invoice_slug, 100), texto(b.transaction_nsu, 100));
    // 400 faz a InfinitePay tentar de novo mais tarde.
    return json({ success: estado !== "aguardando" }, estado === "aguardando" ? 400 : 200);
  }
  if (rota === "oferta" && req.method === "GET") {
    const p = await precoLauncher(env, url.searchParams.get("cupom"));
    if (p.cupomInvalido && (await bloqueado(env, "cupom:" + (req.headers.get("CF-Connecting-IP") || "local")))) return erro("Muitas tentativas. Aguarde 15 minutos.", 429);
    return json({ disponivel: !!env.INFINITEPAY_KEY, ...p });
  }
  if (rota.startsWith("launcher/")) return apiLauncher(req, env, url, rota);
  if ((rota === "listar" || rota === "ver") && req.method === "GET") return relatorios(req, env, url, rota);
  if (rota === "eu" && req.method === "GET") { const c = await quem(req, env); return json({ cliente: c && { ...c, dono: ehDono(c, env) } }); }
  if (rota === "diagnostico" && req.method === "GET") return baixar(req, env, "diagnostico");
  if ((rota === "downloads" || rota.startsWith("downloads/")) && req.method === "GET") return baixar(req, env, rota.slice(10));
  if (rota.startsWith("admin/") && req.method === "GET") return admin(req, env, url, rota);
  if (req.method !== "POST") return erro("Não encontrado.", 404);
  if (req.headers.get("Origin") !== url.origin) return erro("Origem não permitida.", 403);
  const ip = req.headers.get("CF-Connecting-IP") || "local";

  if (rota === "admin/launcher-versao") {
    if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
    if (+req.headers.get("Content-Length") > 90 * 1024 * 1024) return erro("Arquivo grande demais.", 413);
    const f = await req.formData(), a = f.get("apk"), versao = texto(f.get("versao"), 20), codigo = texto(f.get("codigo"), 10);
    const completo = f.get("tipo") === "completo", destino = completo ? DOWNLOADS.completo.chave : APK_LAUNCHER;
    if (!/^\d+(\.\d+){0,3}$/.test(versao)) return erro("Informe a versão no formato 1.2.0.");
    if ((codigo || !completo) && !/^[1-9]\d{0,8}$/.test(codigo)) return erro("Informe o versionCode (só números, ex.: 10007).");
    let corpo;
    if (a && typeof a !== "string" && a.size) {
      if (!a.name.toLowerCase().endsWith(".apk") || (await a.slice(0, 2).text()) !== "PK") return erro("Escolha um arquivo .apk.");
      corpo = a.stream();
    } else {
      // Sem arquivo novo: só marca a versão do que já está guardado.
      corpo = (await env.ARQUIVOS.get(destino))?.body;
      if (!corpo) return erro("Escolha o arquivo do launcher.", 404);
    }
    await env.ARQUIVOS.put(destino, corpo, { customMetadata: { versao, codigo } });
    return json({ ok: true });
  }
  if (rota === "admin/acesso") {
    if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
    const { cliente, produto, ligado } = await req.json().catch(() => ({}));
    if (!["calibracao", "launcher"].includes(produto)) return erro("Produto desconhecido.");
    // "produto" só pode ser um dos dois nomes acima, por isso pode entrar no SQL.
    const c = await env.DB.prepare(`UPDATE clientes SET ${produto}=? WHERE id=? RETURNING id`).bind(ligado ? 1 : 0, +cliente).first();
    return c ? json({ ok: true }) : erro("Cliente não encontrado.", 404);
  }
  if (rota === "admin/apk") {
    if (!ehDono(await quem(req, env), env)) return erro("Acesso restrito.", 403);
    if (+req.headers.get("Content-Length") > 60 * 1024 * 1024) return erro("Arquivo grande demais.", 413);
    const f = await req.formData(), a = f.get("apk");
    const destino = DOWNLOADS[f.get("tipo") === "teste" ? "teste" : "diagnostico"].chave;
    if (!a || typeof a === "string" || !a.name.toLowerCase().endsWith(".apk") || (await a.slice(0, 2).text()) !== "PK") return erro("Escolha um arquivo .apk.");
    await env.ARQUIVOS.put(destino, a.stream());
    return json({ ok: true });
  }
  if (rota === "pedido") {
    const cli = await quem(req, env);
    if (!cli) return erro("Entre na sua conta.", 401);
    if (!cli.confirmado) return erro("Confirme seu e-mail antes de enviar.", 403);
    if (!cli.calibracao) return erro("A calibração não está liberada na sua conta. Fale com a Coding Toledo.", 403);
    if (+req.headers.get("Content-Length") > 2 * LIMITE + 100000) return erro("Arquivos grandes demais.", 413);
    return pedido(req, env, cli);
  }
  const b = await req.json().catch(() => ({}));
  if (rota === "comprar") {
    const cli = await quem(req, env);
    if (!cli) return erro("Entre na sua conta.", 401);
    if (!cli.confirmado) return erro("Confirme seu e-mail antes de comprar.", 403);
    return comprar(b, env, url, cli);
  }
  if (rota === "compra/confirmar") return json({ estado: await confirmarCompra(env, texto(b.order_nsu, 64), texto(b.slug, 100), texto(b.transaction_nsu, 100)) });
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
