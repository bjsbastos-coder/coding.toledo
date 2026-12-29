"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __async = (__this, __arguments, generator) => {
    return new Promise((resolve, reject) => {
      var fulfilled = (value) => {
        try {
          step(generator.next(value));
        } catch (e) {
          reject(e);
        }
      };
      var rejected = (value) => {
        try {
          step(generator.throw(value));
        } catch (e) {
          reject(e);
        }
      };
      var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
      step((generator = generator.apply(__this, __arguments)).next());
    });
  };

  // polyfills.js
  if (!Object.fromEntries) Object.fromEntries = (lista) => Array.from(lista).reduce((o, [k, v]) => {
    o[k] = v;
    return o;
  }, {});
  var nos = (a) => a.map((x) => typeof x === "string" ? document.createTextNode(x) : x);
  if (!Element.prototype.append) Element.prototype.append = function(...a) {
    nos(a).forEach((n) => this.appendChild(n));
  };
  if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function(...a) {
    while (this.firstChild) this.removeChild(this.firstChild);
    nos(a).forEach((n) => this.appendChild(n));
  };

  // public/campos.js
  var ESSENCIAIS = [
    ["marca_modelo", "Marca e modelo"],
    ["ano", "Ano"],
    ["ecu", "Central FuelTech (ex.: FT450)"],
    ["cilindrada", "Cilindrada"],
    ["cilindros", "Número de cilindros"],
    ["combustivel", "Combustível"],
    ["bicos", "Modelo dos bicos (ou a vazão)"],
    ["bicos_qtd", "Quantidade de bicos"]
  ];
  var COMPLETOS = [
    ["ordem_ignicao", "Ordem de ignição"],
    ["taxa", "Taxa de compressão"],
    ["comando", "Comando de válvulas"],
    ["rpm_max", "Rotação máxima"],
    ["potencia", "Potência esperada"],
    ["dead_time", "Dead time dos bicos"],
    ["pressao_combustivel", "Pressão de combustível"],
    ["modo_injecao", "Modo de injeção"],
    ["bobina", "Bobina"],
    ["modulo_ignicao", "Módulo de ignição"],
    ["roda_fonica", "Roda fônica"],
    ["sensor_rotacao", "Sensor de rotação"],
    ["alinhamento", "Alinhamento do 1º dente"],
    ["sensor_fase", "Sensor de fase"],
    ["sonda", "Sonda lambda"],
    ["lenta", "Marcha lenta ou borboleta eletrônica"],
    ["extras", "Boost, comando variável, ventoinha, bomba, ar"]
  ];

  // public/painel.js
  var ROTULOS = Object.fromEntries([...ESSENCIAIS, ...COMPLETOS, ["servico", "Serviço"], ["aspiracao", "Aspiração"], ["pressao", "Pressão desejada"]]);
  var VALORES = { zero: "Mapa do zero", correcao: "Correção com log", aspirado: "Aspirado", turbo: "Turbo", compressor: "Compressor" };
  var el = (tag, texto, attrs = {}) => Object.assign(document.createElement(tag), __spreadValues({ textContent: texto != null ? texto : "" }, attrs));
  function painel(tela2, api2, sair2) {
    return __async(this, null, function* () {
      const { pedidos } = yield api2("admin/pedidos");
      tela2.replaceChildren(el("h2", `Pedidos recebidos (${pedidos.length})`));
      if (!pedidos.length) tela2.append(el("p", "Nenhum pedido ainda."));
      for (const p of pedidos) {
        const caixa = el("details", null, { className: "pedido" });
        caixa.append(el("summary", `#${p.id} · ${p.dados.marca_modelo} · ${VALORES[p.dados.servico]}`));
        caixa.append(el("p", `${p.nome} · ${p.email} · ${new Date(p.criado * 1e3).toLocaleString("pt-BR")}`));
        const zap = p.whatsapp.length <= 11 ? "55" + p.whatsapp : p.whatsapp;
        caixa.append(el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" }));
        for (const tipo of ["mapa", "log"])
          caixa.append(p[tipo] ? el("a", `Baixar ${tipo}`, { href: `/api/admin/arquivo?id=${p.id}&tipo=${tipo}`, className: "acao" }) : el("p", `Sem ${tipo}.`, { className: "nota" }));
        const lista = el("dl");
        for (const [k, v] of Object.entries(p.dados)) lista.append(el("dt", ROTULOS[k] || k), el("dd", VALORES[v] || v));
        caixa.append(lista);
        tela2.append(caixa);
      }
      const interessados = (yield api2("admin/launcher")).pedidos;
      tela2.append(el("h2", `Interessados no launcher (${interessados.length})`));
      for (const i of interessados) {
        const caixa = el("details", null, { className: "pedido" });
        const zap = i.whatsapp.length <= 11 ? "55" + i.whatsapp : i.whatsapp;
        caixa.append(
          el("summary", `#${i.id} · ${i.nome} · ${i.carro}`),
          el("p", `${i.multimidia} · Android ${i.android} · ${i.email}`),
          el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" })
        );
        tela2.append(caixa);
      }
      const { vendas } = yield api2("admin/vendas");
      tela2.append(el("h2", `Vendas do launcher (${vendas.length})`));
      for (const v of vendas)
        tela2.append(el("p", `${new Date(v.pago * 1e3).toLocaleString("pt-BR")} · ${v.nome} · R$ ${(v.valor / 100).toFixed(2).replace(".", ",")}${v.cupom ? " (cupom)" : ""}`));
      const { clientes } = yield api2("admin/clientes");
      tela2.append(el("h2", `Clientes e acessos (${clientes.length})`));
      for (const c of clientes) {
        const caixa = el("details", null, { className: "pedido" }), situacao2 = el("p", "", { className: "nota" });
        const tem = [c.calibracao && "Calibração", c.launcher && "Launcher"].filter(Boolean).join(" + ") || "sem acesso";
        const zap = c.whatsapp.length <= 11 ? "55" + c.whatsapp : c.whatsapp;
        caixa.append(
          el("summary", `${c.nome} · ${tem}`),
          el("p", c.email),
          el("a", "Chamar no WhatsApp", { href: `https://wa.me/${zap}`, target: "_blank", rel: "noopener", className: "acao" })
        );
        for (const [produto, rotulo] of [["launcher", "Launcher"], ["calibracao", "Calibração"]]) {
          const b = el("button", `${c[produto] ? "Desligar" : "Liberar"} ${rotulo}`);
          b.onclick = () => __async(this, null, function* () {
            b.disabled = true;
            try {
              yield api2("admin/acesso", { cliente: c.id, produto, ligado: !c[produto] });
              yield painel(tela2, api2, sair2);
            } catch (x) {
              situacao2.textContent = x.message;
              b.disabled = false;
            }
          });
          caixa.append(b);
        }
        caixa.append(situacao2);
        tela2.append(caixa);
      }
      const { relatorios } = yield api2("admin/relatorios");
      tela2.append(el("h2", `Relatórios do Diagnóstico CT (${relatorios.length})`));
      for (const r of relatorios)
        tela2.append(el("a", r.id.slice(5), { href: `/api/admin/relatorio?id=${encodeURIComponent(r.id)}`, className: "acao" }));
      const form = el("form"), arquivo = el("input", null, { type: "file", name: "apk", accept: ".apk", required: true }), enviar = el("button", "Enviar aplicativo"), situacao = el("p", "", { className: "nota" });
      form.append(el("h2", "Aplicativo Diagnóstico CT"), arquivo, enviar, situacao);
      form.onsubmit = (e) => __async(this, null, function* () {
        e.preventDefault();
        enviar.disabled = true;
        situacao.textContent = "Enviando…";
        try {
          yield api2("admin/apk", new FormData(form));
          situacao.textContent = "Aplicativo atualizado.";
        } catch (x) {
          situacao.textContent = x.message;
        } finally {
          enviar.disabled = false;
        }
      });
      tela2.append(form);
      const tf = el("form"), ta = el("input", null, { type: "file", name: "apk", accept: ".apk", required: true }), tb = el("button", "Enviar app de teste"), ts2 = el("p", "", { className: "nota" });
      tf.append(el("h2", "Launcher de teste (grátis)"), ta, el("input", null, { type: "hidden", name: "tipo", value: "teste" }), tb, ts2);
      tf.onsubmit = (e) => __async(this, null, function* () {
        e.preventDefault();
        tb.disabled = true;
        ts2.textContent = "Enviando…";
        try {
          yield api2("admin/apk", new FormData(tf));
          ts2.textContent = "Aplicativo de teste publicado.";
        } catch (x) {
          ts2.textContent = x.message;
        } finally {
          tb.disabled = false;
        }
      });
      tela2.append(tf);
      const { versao: atual, codigo, completo } = yield api2("admin/versao-atual");
      const lf = el("form"), lc = el("input", null, { type: "text", name: "codigo", inputMode: "numeric", placeholder: "Ex.: 10007", required: true, value: codigo }), lv = el("input", null, { type: "text", name: "versao", placeholder: "Ex.: 1.6", required: true, value: atual }), la = el("input", null, { type: "file", name: "apk", accept: ".apk" }), lb = el("button", "Publicar versão do launcher"), ls = el("p", "", { className: "nota" });
      lf.append(
        el("h2", "Launcher à venda (Santa Fe)"),
        el("p", codigo ? `Versão publicada: ${atual} (versionCode ${codigo})` : "Nenhuma versão informada ainda.", { className: "nota" }),
        el("label", "versionCode (controla a atualização)"),
        lc,
        el("label", "Nome da versão"),
        lv,
        el("label", "APK novo (deixe vazio para só marcar a versão do atual)"),
        la,
        lb,
        ls
      );
      lf.onsubmit = (e) => __async(this, null, function* () {
        e.preventDefault();
        lb.disabled = true;
        ls.textContent = "Enviando…";
        try {
          yield api2("admin/launcher-versao", new FormData(lf));
          yield painel(tela2, api2, sair2);
        } catch (x) {
          ls.textContent = x.message;
          lb.disabled = false;
        }
      });
      tela2.append(lf);
      const cf = el("form"), cv = el("input", null, { type: "text", name: "versao", placeholder: "Ex.: 1.29", required: true, value: completo }), ca = el("input", null, { type: "file", name: "apk", accept: ".apk", required: true }), cb = el("button", "Enviar launcher completo"), cs = el("p", "", { className: "nota" });
      cf.append(
        el("h2", "Launcher completo (só seu)"),
        el("p", completo ? `Versão guardada: ${completo}` : "Nenhum arquivo enviado ainda.", { className: "nota" }),
        el("label", "Versão"),
        cv,
        el("label", "Arquivo APK"),
        ca,
        el("input", null, { type: "hidden", name: "tipo", value: "completo" }),
        cb,
        cs
      );
      cf.onsubmit = (e) => __async(this, null, function* () {
        e.preventDefault();
        cb.disabled = true;
        cs.textContent = "Enviando…";
        try {
          yield api2("admin/launcher-versao", new FormData(cf));
          yield painel(tela2, api2, sair2);
        } catch (x) {
          cs.textContent = x.message;
          cb.disabled = false;
        }
      });
      tela2.append(cf);
      if (completo) tela2.append(el("a", "Baixar o launcher completo", { href: "/api/downloads/completo", className: "acao" }));
      const atualizar = el("button", "Atualizar"), saida = el("button", "Sair", { className: "link" });
      atualizar.onclick = () => painel(tela2, api2, sair2);
      saida.onclick = sair2;
      tela2.append(el("a", "Página de downloads", { href: "/conta?area=downloads", className: "acao" }), atualizar, saida);
    });
  }

  // public/app.js
  var tela = document.getElementById("tela");
  var aviso = document.getElementById("aviso");
  var diz = (m) => {
    aviso.textContent = m || "";
    aviso.hidden = !m;
    if (m) scrollTo(0, 0);
  };
  function api(rota, corpo) {
    return __async(this, null, function* () {
      const ehForm = corpo instanceof FormData;
      const r = yield fetch("/api/" + rota, corpo === void 0 ? { credentials: "same-origin" } : { credentials: "same-origin", method: "POST", body: ehForm ? corpo : JSON.stringify(corpo) });
      const d = yield r.json().catch(() => ({ erro: "Falha no servidor. Tente de novo." }));
      if (!r.ok) throw new Error(d.erro);
      return d;
    });
  }
  var campo = (nome, rotulo, extra = 'type="text"') => `<label>${rotulo}<input name="${nome}" ${extra}></label>`;
  function formulario(html, aoEnviar) {
    tela.innerHTML = html;
    const f = tela.querySelector("form");
    f.onsubmit = (e) => __async(this, null, function* () {
      e.preventDefault();
      diz();
      const b = f.querySelector("button[type=submit]");
      b.disabled = true;
      try {
        yield aoEnviar(f);
      } catch (x) {
        diz(x.message);
      } finally {
        b.disabled = false;
      }
    });
  }
  var dados = (f) => Object.fromEntries(new FormData(f));
  var liga = (id, fn) => {
    const e = document.getElementById(id);
    if (e) e.onclick = () => {
      diz();
      fn();
    };
  };
  function entrar() {
    formulario(
      `<h2>Entrar</h2><form>${campo("email", "E-mail", 'type="email" required autocomplete="email"')}
  ${campo("senha", "Senha", 'type="password" required autocomplete="current-password"')}<button type="submit">Entrar</button></form>
  <button class="link" id="novo">Criar cadastro</button><button class="link" id="esq">Esqueci minha senha</button>`,
      (f) => __async(this, null, function* () {
        yield api("entrar", dados(f));
        abrir();
      })
    );
    liga("novo", () => ir("cadastro"));
    liga("esq", () => ir("esqueci"));
  }
  function cadastrar() {
    formulario(
      `<h2>Criar cadastro</h2><form>${campo("nome", "Nome", 'required autocomplete="name"')}
  ${campo("email", "E-mail", 'type="email" required autocomplete="email"')}${campo("whatsapp", "WhatsApp com DDD", 'type="tel" required')}
  ${campo("senha", "Senha (8 ou mais caracteres)", 'type="password" required minlength="8" autocomplete="new-password"')}
  <label class="marca"><input type="checkbox" name="aceite" required><span>Concordo que a Coding Toledo guarde meus dados e arquivos para atender meus pedidos e falar comigo. Posso pedir a exclusão.</span></label>
  <button type="submit">Cadastrar</button></form><button class="link" id="ja">Já tenho cadastro</button>`,
      (f) => __async(this, null, function* () {
        yield api("cadastro", dados(f));
        ir("", true, "Enviamos um e-mail para você confirmar o cadastro.");
      })
    );
    liga("ja", voltar);
  }
  function esqueci() {
    formulario(
      `<h2>Esqueci minha senha</h2><form>${campo("email", "E-mail", 'type="email" required')}<button type="submit">Enviar link</button></form><button class="link" id="ja">Voltar</button>`,
      (f) => __async(this, null, function* () {
        yield api("esqueci", dados(f));
        ir("", true, "Se o e-mail estiver cadastrado, o link chegará em instantes.");
      })
    );
    liga("ja", voltar);
  }
  function novaSenha(token) {
    formulario(
      `<h2>Nova senha</h2><form>${campo("senha", "Nova senha", 'type="password" required minlength="8" autocomplete="new-password"')}<button type="submit">Salvar</button></form>`,
      (f) => __async(this, null, function* () {
        yield api("redefinir", __spreadValues({ token }, dados(f)));
        ir("", true, "Senha trocada. Entre com a nova senha.");
      })
    );
  }
  function confirmar(cli) {
    tela.innerHTML = `<h2>Confirme seu e-mail</h2><p>Enviamos um link para o seu e-mail. O envio de arquivos libera depois da confirmação.</p>
  <button id="ja">Já confirmei</button><button class="link" id="re">Reenviar o link</button><button class="link" id="sai">Sair</button>`;
    liga("ja", () => abrir());
    liga("sai", sair);
    liga("re", () => __async(this, null, function* () {
      try {
        yield api("reenviar", {});
        diz("Link reenviado.");
      } catch (x) {
        diz(x.message);
      }
    }));
  }
  function sair() {
    return __async(this, null, function* () {
      yield api("sair", {});
      guardaArea();
      ir("", true);
    });
  }
  function pedido(cli) {
    const lista = (l) => l.map(([k, r]) => campo(k, r)).join("");
    formulario(
      `<h2>Calibração FuelTech: dados do carro</h2><p class="nota">Se não souber algum dado, escreva "não sei".</p><form novalidate>
  <label>Serviço<select name="servico"><option value="">Escolha</option><option value="zero">Mapa do zero</option><option value="correcao">Correção com log</option></select></label>
  ${lista(ESSENCIAIS)}
  <label>Aspiração<select name="aspiracao"><option value="">Escolha</option><option value="aspirado">Aspirado</option><option value="turbo">Turbo</option><option value="compressor">Compressor</option></select></label>
  <div id="pressao" hidden>${campo("pressao", "Pressão desejada (bar)")}</div>
  <h3>Arquivos</h3><label>Mapa (.ftm)<input type="file" name="mapa" accept=".ftm"></label>
  <label>Log (.csv)<input type="file" name="log" accept=".csv"></label>
  <div id="completos"><h3>Sem mapa? Complete também</h3>${lista(COMPLETOS)}</div>
  <button type="submit">Enviar</button></form><button class="link" id="volta">Voltar</button><button class="link" id="sai">Sair</button>`,
      (f2) => __async(this, null, function* () {
        const r = yield api("pedido", new FormData(f2));
        tela.innerHTML = `<h2>Recebido!</h2><p>Seu pedido nº ${r.id} chegou. Vamos analisar e, se faltar algo, avisamos você.</p><button id="outro">Enviar outro</button>`;
        liga("outro", () => pedido(cli));
        diz();
      })
    );
    const f = tela.querySelector("form");
    f.aspiracao.onchange = () => document.getElementById("pressao").hidden = !["turbo", "compressor"].includes(f.aspiracao.value);
    f.mapa.onchange = () => document.getElementById("completos").hidden = f.mapa.files.length > 0;
    liga("sai", sair);
    liga("volta", voltar);
  }
  var area = () => {
    try {
      return localStorage.getItem("area");
    } catch (e) {
      return null;
    }
  };
  var guardaArea = (a) => {
    try {
      a ? localStorage.setItem("area", a) : localStorage.removeItem("area");
    } catch (e) {
    }
  };
  function menu(cli) {
    tela.innerHTML = `<h2>Olá! O que você quer fazer?</h2>${cli.calibracao ? '<button id="cal">Calibração FuelTech</button>' : ""}<button id="lan">Launcher multimídia</button><button id="down">Downloads</button><button class="link" id="sai">Sair</button>`;
    liga("cal", () => ir("calibracao"));
    liga("lan", () => ir("launcher"));
    liga("sai", sair);
    liga("down", () => ir("downloads"));
  }
  function launcher(cli) {
    formulario(
      `<h2>Garagem do Launcher</h2><p class="nota">Funciona somente em central multimídia com Android.</p>
  <div class="carro"><img src="/santafe.webp" alt="Hyundai Santa Fe branca"><strong>Hyundai Santa Fe</strong><span>2011 · 3.5 V6</span></div>
  <h3>Teste grátis no seu carro</h3><p class="nota">Instale na multimídia e veja se funciona antes de comprar.</p><div id="teste"></div>
  <h3>Versão completa</h3>
  ${cli.launcher ? '<p class="alerta">Seu launcher está liberado.</p><button type="button" id="down">Baixar o launcher</button>' : '<div id="compra"><p class="nota">Carregando o preço…</p></div>'}
  <h3>Diagnóstico CT</h3><p class="nota">Instale na sua multimídia. Ele envia para nós o relatório da central.</p>
  <a class="acao" href="/api/diagnostico">Baixar Diagnóstico CT</a>
  ${cli.launcher ? "" : '<button type="button" class="link" id="outro">Meu carro não é Santa Fe</button>'}
  <form id="interesse" hidden><h3>Avise quando tiver para o meu carro</h3>${campo("multimidia", "Marca e modelo da multimídia", "required")}
  ${campo("android", "Versão do Android", "required")}${campo("carro", "Carro e ano", "required")}<button type="submit">Tenho interesse</button></form>
  ${cli.launcher ? "" : '<button class="link" id="down">Ver downloads</button>'}<button class="link" id="volta">Voltar</button>`,
      (f) => __async(this, null, function* () {
        yield api("launcher", dados(f));
        f.reset();
        f.hidden = true;
        diz("Recebido! Avisaremos quando houver versão para o seu carro.");
      })
    );
    liga("volta", voltar);
    liga("down", () => ir("downloads"));
    liga("outro", () => {
      document.getElementById("interesse").hidden = false;
    });
    appTeste().catch((x) => diz(x.message));
    if (!cli.launcher) compra().catch((x) => {
      const c = document.getElementById("compra");
      if (c) c.innerHTML = "";
      diz(x.message);
    });
  }
  function appTeste() {
    return __async(this, null, function* () {
      const { arquivos } = yield api("downloads");
      const caixa = document.getElementById("teste");
      if (!caixa) return;
      caixa.innerHTML = arquivos.some((a) => a.id === "teste") ? '<a class="acao" href="/api/downloads/teste">Baixar aplicativo grátis</a>' : '<p class="nota">O aplicativo de teste chega em breve.</p>';
    });
  }
  var reais = (c) => "R$ " + (c / 100).toFixed(2).replace(".", ",");
  function compra(cupom) {
    return __async(this, null, function* () {
      const o = yield api("oferta" + (cupom ? "?cupom=" + encodeURIComponent(cupom) : ""));
      const caixa = document.getElementById("compra");
      if (!caixa) return;
      if (!o.disponivel) {
        caixa.innerHTML = '<p class="nota">A compra pelo site estará disponível em breve.</p>';
        return;
      }
      caixa.innerHTML = `<h3>Comprar o launcher</h3><p>Launcher Santa Fe com leitura OBD2. Atualizações desta versão incluídas. Automação com ESP32 vendida à parte.</p><p class="nota">Por enquanto, a atualização é manual: baixe a versão nova no site e instale por cima.</p>
  <p class="alerta">${reais(o.valor)} no Pix${o.comCupom ? " (cupom aplicado)" : ""}. No cartão, há acréscimo da taxa.</p>
  <label>Cupom (opcional)<input id="cupom" autocapitalize="characters"></label><button type="button" class="link" id="aplicar">Aplicar cupom</button>
  <button type="button" id="pagar">Comprar</button>`;
      const campoCupom = document.getElementById("cupom");
      campoCupom.value = cupom || "";
      if (o.cupomInvalido) diz("Cupom inválido.");
      liga("aplicar", () => compra(campoCupom.value.trim()).catch((x) => diz(x.message)));
      liga("pagar", () => __async(this, null, function* () {
        const b = document.getElementById("pagar");
        b.disabled = true;
        try {
          location.href = (yield api("comprar", { cupom: campoCupom.value.trim() })).link;
        } catch (x) {
          diz(x.message);
          b.disabled = false;
        }
      }));
    });
  }
  function voltaDoPagamento(p) {
    return __async(this, null, function* () {
      history.replaceState(null, "", "/conta#launcher");
      let msg = "Pagamento em conferência. Assim que confirmar, o download aparece aqui.";
      try {
        const r = yield api("compra/confirmar", { order_nsu: p.get("order_nsu"), slug: p.get("slug"), transaction_nsu: p.get("transaction_nsu") });
        if (r.estado === "paga") msg = "Pagamento confirmado! Seu launcher está liberado.";
      } catch (x) {
        msg = x.message;
      }
      yield inicio();
      diz(msg);
    });
  }
  function downloads() {
    return __async(this, null, function* () {
      const { arquivos, liberado } = yield api("downloads");
      tela.innerHTML = `<h2>Downloads</h2><p class="alerta">Aplicativos para central multimídia com Android.</p><div id="lista"></div><button class="link" id="volta">Voltar</button><button class="link" id="sai">Sair</button>`;
      const lista = document.getElementById("lista");
      if (!liberado) lista.append(Object.assign(document.createElement("p"), { textContent: "O launcher aparece aqui depois da compra, quando o pagamento for confirmado." }));
      if (!arquivos.length) lista.textContent = "Nenhum arquivo disponível no momento.";
      for (const a of arquivos) {
        const link = document.createElement("a");
        link.className = "acao";
        link.href = "/api/downloads/" + a.id;
        link.textContent = `Baixar ${a.nome} (${(a.tamanho / 1048576).toFixed(1).replace(".", ",")} MB)`;
        lista.append(link);
      }
      liga("volta", voltar);
      liga("sai", sair);
    });
  }
  function ir(tela_, troca_, mensagem) {
    var _a;
    const n = ((_a = history.state) == null ? void 0 : _a.n) || 0;
    history[troca_ ? "replaceState" : "pushState"]({ n: troca_ ? n : n + 1 }, "", "/conta" + (tela_ ? "#" + tela_ : ""));
    inicio().then(() => mensagem && diz(mensagem));
  }
  function voltar() {
    var _a;
    guardaArea();
    ((_a = history.state) == null ? void 0 : _a.n) ? history.back() : ir("", true);
  }
  function abrir(mensagem) {
    return __async(this, null, function* () {
      var _a;
      const a = area();
      guardaArea();
      history.replaceState({ n: ((_a = history.state) == null ? void 0 : _a.n) || 0 }, "", "/conta");
      const { cliente } = yield api("eu");
      if ((cliente == null ? void 0 : cliente.confirmado) && a && (!cliente.dono || a === "downloads")) return ir(a, false, mensagem);
      if (!(cliente == null ? void 0 : cliente.confirmado)) guardaArea(a);
      yield inicio();
      if (mensagem) diz(mensagem);
    });
  }
  function inicio() {
    return __async(this, null, function* () {
      diz();
      document.body.className = "";
      const { cliente } = yield api("eu");
      const onde = location.hash.slice(1);
      if (!cliente) return ({ cadastro: cadastrar, esqueci }[onde] || entrar)();
      if (!cliente.confirmado) return confirmar(cliente);
      if (onde === "downloads" || onde === "launcher" && !cliente.dono) document.body.className = "tema-launcher";
      if (onde === "downloads") return downloads().catch((x) => diz(x.message));
      if (cliente.dono) return painel(tela, api, sair).catch((x) => diz(x.message));
      ({ calibracao: cliente.calibracao ? pedido : menu, launcher }[onde] || menu)(cliente);
    });
  }
  window.onpopstate = () => inicio();
  var q = new URLSearchParams(location.search);
  if (q.get("area")) guardaArea(q.get("area"));
  var tc = q.get("confirmar");
  var ts = q.get("senha");
  if (tc || ts || q.get("area")) history.replaceState(null, "", "/conta");
  if (q.get("order_nsu")) voltaDoPagamento(q);
  else if (ts) novaSenha(ts);
  else if (tc) api("confirmar", { token: tc }).then(() => abrir("E-mail confirmado."), (x) => abrir(x.message));
  else if (location.hash) inicio();
  else abrir();
})();
