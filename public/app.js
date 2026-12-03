const state = { history: [], current: null, policy: null, health: null };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const labels = { price_impact:"Price divergence", pool_liquidity:"Pool liquidity", holder_concentration:"Holder concentration", mint_authority:"Mint authority", freeze_authority:"Freeze authority" };

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { "Content-Type":"application/json", ...(options.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed (" + response.status + ")");
  return body;
}
function showPage(name) {
  $$(".page").forEach((page) => page.classList.toggle("active", page.id === "page-" + name));
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.nav === name));
  $("#page-name").textContent = ({overview:"Overview",decisions:"Decision log",policy:"Policies",integrate:"Integrate"})[name] || "Overview";
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
}
function formatValue(row) {
  if (row.unavailable || row.value === null || row.value === undefined) return "Unavailable";
  if (typeof row.value === "boolean") return row.value ? "Active" : "Revoked";
  if (row.unit === "USD") return "$" + Number(row.value).toLocaleString("en-US", {maximumFractionDigits:2});
  if (row.unit === "%") return Number(row.value).toFixed(2) + "%";
  return String(row.value);
}
function renderResult(result) {
  state.current = result;
  $("#empty-result").classList.add("hidden");
  $("#decision-result").classList.remove("hidden");
  const verdict = $("#verdict");
  verdict.textContent = result.verdict;
  verdict.className = "verdict " + result.verdict;
  $("#mode-badge").textContent = result.dataMode === "fixture" ? "SAMPLE FIXTURE" : result.dataMode === "live" ? "LIVE DATA" : "PARTIAL DATA";
  $("#result-summary").textContent = result.demo
    ? result.demo.notice
    : result.verdict === "BLOCK" ? "Vigil stopped this trade. The caller must not construct or sign the transaction."
    : result.verdict === "WARN" ? "The quote passed hard limits but crossed a warning threshold. Apply your agent's review policy."
    : "All five required signals passed. The caller may continue under its own execution controls.";
  $("#trace-count").textContent = result.trace.length + " / 5 signals";
  const list = $("#trace-list");
  list.replaceChildren();
  result.trace.forEach((row) => {
    const item = document.createElement("div"); item.className = "trace-row";
    const name = document.createElement("span"); name.className = "trace-name"; name.textContent = labels[row.check] || row.check;
    const value = document.createElement("span"); value.className = "trace-value"; value.textContent = formatValue(row);
    const level = document.createElement("span"); level.className = "trace-level " + row.level; level.textContent = row.level;
    const source = document.createElement("span"); source.className = "trace-source";
    const info = row.source || {};
    source.textContent = (info.provider || "unknown source") + " · " + (info.mode || "unknown mode");
    if (info.error) source.textContent += " · " + info.error;
    if (info.endpoint && info.endpoint.startsWith("https://")) {
      const link = document.createElement("a"); link.href = info.endpoint; link.target = "_blank"; link.rel = "noreferrer";
      link.textContent = " · source endpoint ↗"; source.append(link);
    }
    item.append(name, value, level, source); list.append(item);
  });
  $("#decision-meta").textContent = "Decision " + (result.id || "—") + " · " + new Date(result.checkedAt || Date.now()).toLocaleString();
}
function addHistory(result, title) {
  state.history.unshift({ id:result.id || String(Date.now()), verdict:result.verdict, title, mode:result.dataMode || "unknown", checkedAt:result.checkedAt || new Date().toISOString(), traceCount:(result.trace || []).length });
  state.history = state.history.slice(0,25);
  renderMetrics(); renderHistory();
}
function renderMetrics() {
  $("#metric-total").textContent = state.history.length;
  $("#metric-blocked").textContent = state.history.filter((item) => item.verdict === "BLOCK").length;
  $("#metric-warn").textContent = state.history.filter((item) => item.verdict === "WARN").length;
  $("#decision-count").textContent = state.history.length;
}
function renderHistory() {
  const container = $("#history-list"); container.replaceChildren();
  if (!state.history.length) {
    const empty = document.createElement("div"); empty.className = "empty-inline";
    empty.textContent = "No checks yet. Run a sample or live assessment from Overview."; container.append(empty); return;
  }
  state.history.forEach((entry) => {
    const row = document.createElement("div"); row.className = "history-row";
    const verdict = document.createElement("span"); verdict.className = "history-verdict " + entry.verdict; verdict.textContent = entry.verdict;
    const title = document.createElement("span"); title.className = "history-title"; title.textContent = entry.title;
    const sub = document.createElement("small"); sub.className = "history-sub"; sub.textContent = entry.mode.toUpperCase() + " DATA · " + entry.traceCount + " SIGNALS"; title.append(sub);
    const time = document.createElement("span"); time.className = "history-time"; time.textContent = new Date(entry.checkedAt).toLocaleTimeString();
    row.append(verdict,title,time); container.append(row);
  });
}
async function runDemo(which) {
  const button = which === "risky" ? $("#demo-risk") : $("#demo-safe"); button.disabled = true;
  try {
    const result = await api("/api/demo/" + which, {method:"POST",body:"{}"});
    renderResult(result); addHistory(result, which === "risky" ? "Thin-pool trap" : "Healthy market sample");
    toast(which === "risky" ? "Risky sample blocked by policy." : "Safe sample passed the policy.");
  } catch (error) { toast(error.message); }
  finally { button.disabled = false; }
}
async function runLive(event) {
  event.preventDefault();
  const button = $("#run-live"), form = new FormData($("#trade-form"));
  const trade = {outputMint:String(form.get("outputMint") || "").trim(),poolAddress:String(form.get("poolAddress") || "").trim(),outputAmountTokens:Number(form.get("outputAmountTokens")),quotedOutputUsd:Number(form.get("quotedOutputUsd"))};
  button.disabled = true; button.textContent = "Checking sources…";
  try {
    const result = await api("/api/check", {method:"POST",body:JSON.stringify(trade)});
    renderResult(result); addHistory(result,"Live trade assessment");
    toast(result.dataMode === "partial" ? "Incomplete source data. Fail-closed policy applied." : "Live assessment complete: " + result.verdict + ".");
  } catch (error) { toast(error.message); }
  finally { button.disabled = false; button.innerHTML = 'Run live check <span>↗</span>'; }
}
function fillPolicy(policy) {
  state.policy = policy;
  Object.entries(policy).forEach(([key,value]) => {
    const input = $("#" + key); if (!input) return;
    if (input.type === "checkbox") input.checked = Boolean(value); else input.value = value;
  });
  $("#policy-status").textContent = "Policy loaded · changes apply to the running process";
}
async function loadPolicy() { const result = await api("/api/policy"); fillPolicy(result.policy); }
async function savePolicy(event) {
  event.preventDefault();
  const keys = ["maxPriceImpactPct","warnPriceImpactPct","minPoolLiquidityUsd","warnPoolLiquidityUsd","maxTopHolderPct","warnTopHolderPct"];
  const next = {}; keys.forEach((key) => { next[key] = Number($("#" + key).value); });
  next.blockOnLiveMintAuthority = $("#blockOnLiveMintAuthority").checked;
  next.blockOnLiveFreezeAuthority = $("#blockOnLiveFreezeAuthority").checked;
  try {
    const result = await api("/api/policy",{method:"PUT",body:JSON.stringify(next)});
    fillPolicy(result.policy); $("#policy-status").textContent = result.message; toast("Policy updated for this server process.");
  } catch (error) { $("#policy-status").textContent = error.message; toast(error.message); }
}
async function loadHealth() {
  try {
    const health = await api("/api/health"); state.health = health;
    $("#api-indicator").textContent = "API CONNECTED"; $("#api-indicator").style.color = "var(--green)";
    $("#metric-source").textContent = health.coingeckoKeyConfigured ? "CoinGecko" : "Not configured";
    $("#metric-source-sub").textContent = health.coingeckoKeyConfigured ? "API key present · " + health.coingeckoPlan + " plan" : "Live checks fail closed until a key is added";
  } catch {
    $("#api-indicator").textContent = "API OFFLINE"; $("#api-indicator").style.color = "var(--red)";
    $("#metric-source").textContent = "Offline"; $("#metric-source-sub").textContent = "Start the local Vigil server";
  }
}
function bindNavigation() {
  $$("[data-nav]").forEach((item) => item.addEventListener("click",(event) => {event.preventDefault();showPage(item.dataset.nav);}));
  window.addEventListener("hashchange",() => showPage(location.hash.slice(1) || "overview"));
}
$("#trade-form").addEventListener("submit",runLive);
$("#demo-risk").addEventListener("click",() => runDemo("risky"));
$("#demo-safe").addEventListener("click",() => runDemo("safe"));
$("#policy-form").addEventListener("submit",savePolicy);
$("#refresh-health").addEventListener("click",loadHealth);
$("#dismiss-notice").addEventListener("click",() => $("#data-notice").remove());
$("#clear-history").addEventListener("click",() => {state.history=[];renderMetrics();renderHistory();toast("Session decision log cleared.");});
bindNavigation(); showPage(location.hash.slice(1) || "overview"); renderMetrics(); renderHistory();
Promise.all([loadHealth(),loadPolicy()]).catch((error) => toast(error.message));
