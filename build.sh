#!/bin/sh
# Gera public/conta.js (versão que navegadores antigos de multimídia entendem).
# Rode sempre que mudar public/app.js, public/painel.js, public/campos.js ou antigos.js.
npx --yes esbuild@0.24.0 antigos.js --bundle --format=iife --target=es2016 --charset=utf8 --banner:js='"use strict";' --outfile=public/conta.js
