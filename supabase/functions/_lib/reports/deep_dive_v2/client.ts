// Deep Dive 2.0: the one inline script of the share page, and its CSP hash.
// The page works without it (every chart is static SVG). It only enhances:
//   1. Theme button `button[data-dd-theme]`: Auto -> Light -> Dark, sets or removes html[data-theme], label
//      "Theme: Auto|Light|Dark", remembered in localStorage "dd-theme". With nothing stored it starts from the
//      server's html[data-theme] (the ?theme= of the in-app page). A page without the button (the in-app embed)
//      never touches html[data-theme], so the theme the server set stays.
//   2. Reading mode `button[data-dd-mode="short"|"full"]`: toggles body.short-view and aria-pressed.
//      Not remembered: a Deep Dive always opens short. A link to a chapter (chip, hash) opens the full report.
//   3. Chip nav `nav.chipnav a[href^="#"]`: class "on" for the section in view, scrolled into view sideways.
//   4. Price box: reads `script#dd-data` (ClientData) and `input[data-dd="price"]`; on input it fills
//      `[data-dd="pe"]` and `[data-dd="price-text"]`, and shows `[data-dd-when="price"]` or `[data-dd-when="noprice"]`.
// The texts match priceTexts() below, so the server can render the same initial state.
// CLIENT_JS is ASCII-only, contains no "</", and must be emitted byte for byte: `<script>${CLIENT_JS}</script>`.
// Pure TS (no Deno APIs).

/** The JSON in `<script type="application/json" id="dd-data">` (escape "<" as < when serialising). */
export interface ClientData {
  price: number | null;
  eps: number | null;
  /** The fact pack's reporting currency. Anything but "USD" ships with price and eps null. */
  currency: string;
}

/** Text shown in the price fields when no price is stored and none is typed. */
export const NO_PRICE_TEXT = "Type a price";
/** Text shown when a ratio cannot be computed (no EPS, or not positive). */
export const NA_TEXT = "n/a";
// pn() reads a typed amount like the app's parseAmount (DcfScreenModel.kt): "12,50" is 12.50, "1,234" is 1234. Only stricter: "1.5.5" is no price.
/** Pure part: number reading and text formatting. No DOM access, evaluated on its own in the tests. */
export const CLIENT_CORE_JS: string = String.raw`
var NP="Type a price",NA="n/a";
function isF(v){return typeof v==="number"&&isFinite(v)}
function grp(v,k){var s=Math.abs(v).toFixed(k).split(".");return s[0].replace(/\B(?=(\d{3})+(?!\d))/g,",")+(s[1]?"."+s[1]:"")}
function pn(raw){var t=raw.replace(/\u2212/g,"-").replace(/[\s\u00a0$]/g,""),c=t.lastIndexOf(","),q=t.lastIndexOf("."),
w=t.slice(0,Math.max(c,0)).replace(/^-/,""),th=t.length-c-1===3&&w.length>=1&&w.length<=3&&w!=="0",x=-1;
if(c>=0&&q>=0)x=Math.max(c,q);else if(q>=0)x=t.indexOf(".")===q?q:-1;else if(c>=0)x=t.indexOf(",")===c&&!th?c:-1;
if(x<0&&(c>=0||q>=0)&&!/^\d{1,3}([.,]\d{3})+$/.test(t))return null;
var s=t.split("").map(function(h,i){return i===x?".":h===","||h==="."?"":h}).join("");
return /^-?(\d+\.?\d*|\.\d+)$/.test(s)&&isF(Number(s))?Number(s):null}
function two(raw){var t=raw.replace(/[\s\u00a0$]/g,"");if(!/^[1-9]\d{0,2}[.,]\d{3}$/.test(t))return null;
var x=t.replace(",",".").replace(/0+$/,"").replace(/\.$/,"");return [t.replace(/[.,]/,""),/\.\d{3}$/.test(x)?x+"0":x]}
function texts(D,p){var o={pe:NP,price:""};if(!isF(p)||p<=0)return o;
var e=D&&D.eps;o.price="$"+grp(p,2);o.pe=isF(e)&&e>0?grp(p/e,1)+"x":NA;return o}
`;

const CLIENT_DOM_JS = String.raw`
var d=document,de=d.documentElement,W=window;
function qa(s){return Array.prototype.slice.call(d.querySelectorAll(s))}
function sg(k){try{return W.localStorage.getItem(k)}catch(e){return null}}
function ss(k,v){try{W.localStorage.setItem(k,v)}catch(e){}}
var TM=["auto","light","dark"],tb=qa("button[data-dd-theme]"),ti=Math.max(0,TM.indexOf(sg("dd-theme")||de.getAttribute("data-theme")));
function thm(){var m=TM[ti],t=m.charAt(0).toUpperCase()+m.slice(1);
if(m==="auto")de.removeAttribute("data-theme");else de.setAttribute("data-theme",m);
tb.forEach(function(b){var l=d.createElement("span");l.className="l";l.textContent="Theme: ";b.textContent="";
b.appendChild(l);b.appendChild(d.createTextNode(t));b.setAttribute("aria-label","Theme: "+t+". Switch light or dark")})}
tb.forEach(function(b){b.addEventListener("click",function(){ti=(ti+1)%3;thm();ss("dd-theme",TM[ti])})});if(tb.length)thm();
qa("button[data-dd-print]").forEach(function(b){b.addEventListener("click",function(){if(typeof W.print==="function")W.print()})});
var mb=qa("button[data-dd-mode]");
function mode(m){d.body.classList.toggle("short-view",m==="short");
mb.forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-dd-mode")===m))})}
mb.forEach(function(b){b.addEventListener("click",function(){mode(b.getAttribute("data-dd-mode"))})});
var fromShort=0;
function open(h){var s=h&&h.length>1?d.getElementById(h.slice(1)):null;
if(!s||s.id==="short"||(s.closest&&!s.closest("main")))return null;
if(d.body.classList.contains("short-view"))fromShort=1;mode("full");return s}
qa('a[href^="#"]').forEach(function(a){a.addEventListener("click",function(){open(a.getAttribute("href"))})});
if(W.location){var fs=open(W.location.hash);if(fs&&fs.scrollIntoView)fs.scrollIntoView();
W.addEventListener("hashchange",function(){var s=open(W.location.hash);if(s&&s.scrollIntoView)s.scrollIntoView();
else if(!s&&fromShort&&W.location.hash.length<2){fromShort=0;mode("short")}})}
var cl=qa('nav.chipnav a[href^="#"]');
function chip(id){var on=null;cl.forEach(function(a){var h=a.getAttribute("href")==="#"+id;a.classList.toggle("on",h);if(h)on=a});
var n=on&&on.parentNode;if(!n||!(n.scrollWidth>n.clientWidth))return;var r=on.getBoundingClientRect(),nr=n.getBoundingClientRect(),
x=n.scrollLeft+(r.left-nr.left)-(n.clientWidth-r.width)/2,rm=W.matchMedia&&W.matchMedia("(prefers-reduced-motion: reduce)").matches;
if(n.scrollTo)n.scrollTo({left:x,behavior:rm?"auto":"smooth"});else n.scrollLeft=x}
if(cl.length&&W.IntersectionObserver){var io=new W.IntersectionObserver(function(es){es.forEach(function(en){
if(en.isIntersecting)chip(en.target.id)})},{rootMargin:"-45% 0px -50% 0px"});
cl.forEach(function(a){var s=d.getElementById(a.getAttribute("href").slice(1));if(s)io.observe(s)})}
var D={},dj=d.querySelector("script#dd-data");if(dj){try{D=JSON.parse(dj.textContent)||{}}catch(e){D={}}}
var inp=d.querySelector('input[data-dd="price"]');
function rd(){if(!inp)return isF(D.price)&&D.price>0?D.price:null;if(two(String(inp.value||"")))return null;var v=pn(String(inp.value||""));return v!==null&&v>0?v:null}
function put(s,t){qa(s).forEach(function(el){el.textContent=t})}
var bad="That is not a price. Type a number above 0, such as 190.50.";
var ask=d.querySelector('[data-dd="ask"]'),pk=qa("button[data-dd-pick]");
pk.forEach(function(b,i){b.addEventListener("click",function(){var t=two(String(inp.value||""));if(t){inp.value=t[i];upd()}})});
function upd(){var q=inp?two(String(inp.value||"")):null,say=bad;
if(q){var qs=["$"+grp(Number(q[0]),0),"$"+grp(Number(q[1]),/\.\d{4}$/.test(q[1])?3:2)];say="Did you mean "+qs[0]+" or "+qs[1]+"?";
pk.forEach(function(b,i){b.textContent=qs[i]})}
if(ask){if(q)ask.removeAttribute("hidden");else ask.setAttribute("hidden","")}
var p=rd(),o=texts(D,p),has=p!==null,typed=!!inp&&String(inp.value||"").trim()!=="";
qa("[data-dd-when]").forEach(function(el){if(el.getAttribute("data-dd-when")!=="noprice")return;
if(el.getAttribute("data-dd-text")===null)el.setAttribute("data-dd-text",el.textContent);
el.textContent=!has&&typed?say:el.getAttribute("data-dd-text")});
if(inp){if(!has&&typed&&!q)inp.setAttribute("aria-invalid","true");else inp.removeAttribute("aria-invalid")}
put('[data-dd="pe"]',o.pe);put('[data-dd="price-text"]',o.price);
qa("[data-dd-when]").forEach(function(el){if((el.getAttribute("data-dd-when")==="price")===has)el.removeAttribute("hidden");
else el.setAttribute("hidden","")})}
if(inp){inp.addEventListener("input",upd);inp.addEventListener("change",upd)}upd();
`;

/** The page's only inline script. Emit exactly as is. */
export const CLIENT_JS: string = `(function(){"use strict";${CLIENT_CORE_JS}${CLIENT_DOM_JS}})();`;

/** base64(sha256(CLIENT_JS)), for `script-src 'sha256-<this>'`. Checked by client_test.ts. */
export const CLIENT_JS_SHA256 = "Xr43xqo1Nnuuye/asozvh24E+YyMVrRd/jtn4jmX9cY=";

/** The CSP header value for the share page. */
export const SHARE_PAGE_CSP: string = `default-src 'none'; script-src 'sha256-${CLIENT_JS_SHA256}'; ` +
  "style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; " +
  "frame-ancestors 'none'";

export interface PriceTexts {
  /** P/E at the price, "25.6x", or NA_TEXT / NO_PRICE_TEXT. */
  pe: string;
  /** "$191.00", or "" without a price. */
  price: string;
}

const isF = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function grp(v: number, k: number): string {
  const [i, f] = Math.abs(v).toFixed(k).split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : "");
}

/** TS twin of the client's texts(): the strings the price box shows at `price`, for the server's first render. */
export function priceTexts(data: ClientData | null, price: number | null): PriceTexts {
  const o: PriceTexts = {
    pe: NO_PRICE_TEXT,
    price: "",
  };
  if (!isF(price) || price <= 0) return o;
  o.price = "$" + grp(price, 2);
  const eps = data?.eps;
  o.pe = isF(eps) && eps > 0 ? grp(price / eps, 1) + "x" : NA_TEXT;
  return o;
}
