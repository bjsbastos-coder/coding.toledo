if (!Object.fromEntries) Object.fromEntries = lista => Array.from(lista).reduce((o, [k, v]) => { o[k] = v; return o; }, {});
const nos = a => a.map(x => typeof x === "string" ? document.createTextNode(x) : x);
if (!Element.prototype.append) Element.prototype.append = function (...a) { nos(a).forEach(n => this.appendChild(n)); };
if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function (...a) { while (this.firstChild) this.removeChild(this.firstChild); nos(a).forEach(n => this.appendChild(n)); };
