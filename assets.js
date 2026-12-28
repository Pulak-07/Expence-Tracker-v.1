/* Asset report, account vault, transaction download. Needs window.PT from index.html */
(() => {
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = (k, v) => v === undefined ? JSON.parse(localStorage.getItem(k) || 'null') : localStorage.setItem(k, JSON.stringify(v));
const money = n => '৳ ' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
const toast = (m, t) => { const s = $('pt-msg'); s.textContent = m; s.style.color = t === 'error' ? '#fca5a5' : '#86efac'; };
let pass = '';                                   // never saved anywhere
let vault = {};                                  // name -> {holder, number, branch}
const kinds = () => store('pt_kinds') || {};
const kindOf = n => kinds()[n] || (/bkash|nagad|rocket|upay|wallet/i.test(n) ? 'wallet' : 'bank');

/* ---------- encryption (AES-GCM) ---------- */
const b64 = a => { let s = ''; new Uint8Array(a).forEach(c => s += String.fromCharCode(c)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function keyFrom(salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function unlock() {
  pass = $('pt-pass').value;
  if (pass.length < 8) { pass = ''; return toast('Passphrase needs 8+ characters', 'error'); }
  const { data, error } = await PT.db.from('account_vault').select('*').eq('id', 'main').maybeSingle();
  if (error) { pass = ''; return toast('Vault load failed: ' + error.message, 'error'); }
  if (data) {
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(data.iv) }, await keyFrom(unb64(data.salt)), unb64(data.data));
      const saved = JSON.parse(new TextDecoder().decode(plain));
      $('pt-accounts').innerHTML = ''; vault = { ...vault, ...saved.vault }; store('pt_kinds', saved.kinds);
    } catch { pass = ''; return toast('Wrong passphrase', 'error'); }
  }
  $('pt-locked').hidden = true; toast(data ? 'Saved details loaded' : 'New vault: fill details, then press Save', 'success');
  drawAccounts();
  PT.refresh();
}
async function saveVault() {
  if (!pass) return toast('Enter a passphrase and press Unlock first', 'error');
  const k = kinds();
  document.querySelectorAll('.pt-acc').forEach(r => {
    const n = r.dataset.name; k[n] = r.querySelector('select').value;
    vault[n] = Object.fromEntries([...r.querySelectorAll('input')].map(i => [i.name, i.value.trim()]));
  });
  store('pt_kinds', k);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(salt), new TextEncoder().encode(JSON.stringify({ vault, kinds: k })));
  const { error } = await PT.db.from('account_vault').upsert({ id: 'main', salt: b64(salt), iv: b64(iv), data: b64(data), updated_at: new Date().toISOString() });
  toast(error ? 'Save failed: ' + error.message : 'Account details saved (encrypted)', error ? 'error' : 'success');
}
function keepTyped() {
  document.querySelectorAll('.pt-acc').forEach(r => vault[r.dataset.name] = Object.fromEntries([...r.querySelectorAll('input')].map(i => [i.name, i.value])));
}
function drawAccounts() {
  keepTyped();
  $('pt-accounts').innerHTML = PT.banks.map(b => {
    const v = vault[b.name] || {}, k = kindOf(b.name);
    return `<div class="pt-acc" data-name="${esc(b.name)}"><b>${esc(b.name)}: ${money(PT.state.balances.bankAccounts[b.name])}</b>
    <select><option value="bank"${k === 'bank' ? ' selected' : ''}>Bank account</option><option value="wallet"${k === 'wallet' ? ' selected' : ''}>MFS</option></select>
    <input name="holder" placeholder="Account holder" value="${esc(v.holder)}">
    <input name="number" placeholder="Account / wallet number" value="${esc(v.number ?? (b.number === 'Account' ? '' : b.number))}">
    <input name="branch" placeholder="Branch and routing no." value="${esc(v.branch)}"></div>`;
  }).join('') || '<p>Add accounts in the app first.</p>';
}

/* ---------- manual assets ---------- */
function addRow(r = { name: '', value: '', debt: false }) {
  const d = document.createElement('div'); d.className = 'pt-row';
  d.innerHTML = `<input placeholder="Land, gold, laptop, loan..." value="${esc(r.name)}"><input type="number" step="0.01" placeholder="Value" value="${esc(r.value)}"><label><input type="checkbox"${r.debt ? ' checked' : ''}> Debt</label>`;
  d.oninput = () => store('pt_manual', manual());
  $('pt-manual').append(d);
}
const manual = () => [...document.querySelectorAll('.pt-row')].map(d => {
  const [a, b, c] = d.querySelectorAll('input'); return { name: a.value, value: b.value, debt: c.checked };
});

/* ---------- report ---------- */
const table = (head, rows) => `<table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px"><tr>${head.map(h => `<th style="background:#0f172a;color:#fff;border:1px solid #0f172a;padding:4px;text-align:left">${h}</th>`).join('')}</tr>${rows.map(r => `<tr style="page-break-inside:avoid">${r.map(c => `<td style="border:1px solid #cbd5e1;padding:4px">${c}</td>`).join('')}</tr>`).join('')}</table>`;
const h2 = t => `<h3 style="color:#0c4a6e;border-bottom:2px solid #0c4a6e;font-size:13px;margin:12px 0 5px">${t}</h3>`;
const page = (title, body) => `<html><head><meta charset="UTF-8"><style>@page{size:A4;margin:12mm}body{font-family:'Times New Roman',serif;color:#0f172a}</style></head><body>
<table style="width:100%;background:#0c4a6e;color:#fff;padding:10px"><tr><td style="color:#fff"><b style="font-size:18px">EXPENSE TRACKER VAULT</b><br>${esc(title)}</td>
<td style="color:#fff;font-size:11px;text-align:right">Ref: PT-${Date.now()}<br>Account Holder: Pulak Chakma<br>Generated: ${today()} (BDT)</td></tr></table>
${body}<p style="text-align:center;font-size:10px;color:#64748b">Computer-generated statement - Designed &amp; Developed by Pulak Chakma</p></body></html>`;

function assetHtml() {
  const bal = PT.state.balances, rows = manual().filter(r => r.name && Number(r.value));
  const list = k => PT.banks.filter(b => kindOf(b.name) === k).map(b => {
    const v = vault[b.name] || {};
    return { amt: bal.bankAccounts[b.name] || 0, row: [esc(b.name), esc(v.holder), esc(v.number), esc(v.branch), money(bal.bankAccounts[b.name])] };
  });
  const sum = a => a.reduce((s, x) => s + (Number(x.amt ?? x.value) || 0), 0);
  const bank = list('bank'), wallet = list('wallet'), own = rows.filter(r => !r.debt), debt = rows.filter(r => r.debt);
  const assets = (bal.cash || 0) + sum(bank) + sum(wallet) + (bal.dps || 0) + sum(own);
  const head = ['Account', 'Holder', 'Number', 'Branch', 'Balance'];
  return page('Asset Report', h2('Summary') + table(['Category', 'Amount'], [
    ['Pocket cash', money(bal.cash)], ['Bank accounts', money(sum(bank))], ['MFS', money(sum(wallet))],
    ['DPS savings', money(bal.dps)], ['Other assets', money(sum(own))], ['<b>Total assets</b>', `<b>${money(assets)}</b>`],
    ['Total debts', money(sum(debt))], ['<b>Net worth</b>', `<b>${money(assets - sum(debt))}</b>`]])
    + (bank.length ? h2('Bank accounts') + table(head, bank.map(x => x.row)) : '')
    + (wallet.length ? h2('MFS') + table(head, wallet.map(x => x.row)) : '')
    + (rows.length ? h2('Other assets and debts') + table(['Item', 'Type', 'Value'], rows.map(r => [esc(r.name), r.debt ? 'Debt' : 'Asset', money(r.value)])) : ''));
}
function txList() {
  const a = $('pt-from').value, b = $('pt-to').value, acc = $('pt-filter').value;
  if (!a || !b || a > b) throw new Error('Choose a valid From and To date');
  const list = PT.state.transactions.filter(t => { const d = String(t.date).slice(0, 10); return d >= a && d <= b && (!acc || t.source === acc || t.target_source === acc); })
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  if (!list.length) throw new Error('No transactions in this range');
  return list;
}
const route = t => t.target_source ? `${t.source} -> ${t.target_source}` : t.source;
function txHtml() {
  const list = txList(), cat = list.some(t => t.category);
  return page(`Transaction Statement: ${$('pt-from').value} to ${$('pt-to').value}`, table(['Date', 'Type', 'Account', 'Description', ...(cat ? ['Category'] : []), 'Amount', 'Fee'],
    list.map(t => [esc(t.date), esc(t.type), esc(route(t)), esc(t.description), ...(cat ? [esc(t.category)] : []), money(t.amount), money(t.fee)])));
}
function saveFile(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function txCsv() {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [['Date', 'Time', 'Type', 'Account', 'Description', 'Category', 'Amount', 'Fee'], ...txList().map(t => [t.date, t.time, t.type, route(t), t.description, t.category, t.amount, t.fee])];
  saveFile(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }), `Transactions_${today()}.csv`);
  toast('CSV downloaded', 'success');
}
async function server(html, channel, name) {
  toast('Working, please wait...');
  const cfg = await (await fetch('/api/config')).json();
  if (!cfg.appsScriptUrl) throw new Error('APPS_SCRIPT_URL is missing in Vercel');
  const r = await fetch(cfg.appsScriptUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'assetPdf', payload: { html, channel, name } }) });
  const text = await r.text();
  let res;
  try { res = JSON.parse(text); } catch { throw new Error('Apps Script did not return data. Check deployment access is "Anyone".'); }
  if (res.status !== 'success') throw new Error(res.message);
  if (res.message === 'Action acknowledged') throw new Error('Nothing was sent. Apps Script is still the old version: paste code.gs, then deploy a New version.');
  if (channel === 'download') saveFile(new Blob([unb64(res.base64)], { type: 'application/pdf' }), `${name}_${today()}.pdf`);
  toast(res.message, 'success');
}
const fresh = async () => { toast('Loading data from Supabase...'); await PT.reload(); };
async function send(channel) {
  if (!confirm(`Send the asset report, including account numbers, by ${channel}?`)) return;
  await fresh(); await server(assetHtml(), channel, 'Asset_Report');
}

/* ---------- UI ---------- */
document.body.insertAdjacentHTML('beforeend', `<style>
#pt-btn{position:fixed;left:12px;bottom:90px;z-index:45;padding:10px 14px;border-radius:99px;background:#0c4a6e;color:#fff}
#pt-modal{position:fixed;inset:0;z-index:60;overflow:auto;background:#0f172a;color:#e2e8f0;padding:16px}
#pt-modal[hidden],#pt-btn[hidden],#pt-locked[hidden],#pt-open[hidden]{display:none}
#pt-modal>div{max-width:640px;margin:auto}#pt-modal input,#pt-modal select,#pt-modal textarea{background:#1e293b;border:1px solid #475569;border-radius:8px;padding:8px;width:100%;margin:3px 0}
#pt-modal input[type=checkbox]{width:auto}#pt-modal button{background:#0c4a6e;border-radius:8px;padding:8px 12px;margin:4px 4px 4px 0}
.pt-acc{border-bottom:1px solid #334155;padding:8px 0}.pt-row{display:grid;grid-template-columns:1fr 110px 70px;gap:6px;align-items:center}</style>
<button id="pt-btn" hidden>📊 Assets</button>
<div id="pt-modal" hidden><div><button id="pt-close">✕ Close</button><p id="pt-msg" role="status" style="position:sticky;top:0;background:#0f172a;margin:0;padding:6px 0"></p>
<div id="pt-locked"><p>Optional: passphrase (8+ characters) to save or load account details. You create it yourself. If you forget it, saved account details cannot be recovered.</p><input type="password" id="pt-pass"><button id="pt-unlock">Unlock</button></div>
<h3>Accounts</h3><div id="pt-accounts"></div><button id="pt-save">Save account details</button>
<div>
<h3>Other assets and debts</h3><div id="pt-manual"></div><button id="pt-add">Add row</button>
<h3>Asset report</h3><button id="pt-dl">Download PDF</button><button id="pt-tg">Send Telegram</button><button id="pt-mail">Send email</button>
<h3>Transaction download</h3><label>From<input type="date" id="pt-from" value="${today().slice(0, 8)}01"></label><label>To<input type="date" id="pt-to" value="${today()}"></label>
<select id="pt-filter"></select><button id="pt-st">Download PDF</button><button id="pt-csv">Download CSV</button></div></div></div>`);
(store('pt_manual') || []).forEach(addRow);
const open = () => {
  $('pt-modal').hidden = false; drawAccounts(); $('pt-msg').textContent = '';
  $('pt-filter').innerHTML = '<option value="">All accounts</option>' + ['Cash', ...PT.banks.map(b => b.name)].map(n => `<option>${esc(n)}</option>`).join('');
};
const on = (id, fn) => $(id).onclick = async () => {
  const b = $(id); b.disabled = true;
  try { await fn(); } catch (e) { toast('Error: ' + e.message, 'error'); } finally { b.disabled = false; }
};
on('pt-btn', open); on('pt-close', () => $('pt-modal').hidden = true); on('pt-unlock', unlock); on('pt-save', saveVault);
on('pt-add', () => addRow()); on('pt-dl', async () => { await fresh(); await server(assetHtml(), 'download', 'Asset_Report'); });
on('pt-tg', () => send('telegram')); on('pt-mail', () => send('email'));
on('pt-st', async () => { await fresh(); await server(txHtml(), 'download', 'Transactions'); }); on('pt-csv', async () => { await fresh(); txCsv(); });
$('pt-accounts').onchange = e => {
  if (e.target.tagName !== 'SELECT') return;
  const k = kinds(); k[e.target.closest('.pt-acc').dataset.name] = e.target.value;
  store('pt_kinds', k); PT.refresh();
};
setInterval(() => {                              // show only when logged in
  const inApp = !$('app-view').classList.contains('hidden');
  $('pt-btn').hidden = !inApp;
  if (!inApp) { $('pt-modal').hidden = true; if (pass) { pass = ''; vault = {}; $('pt-accounts').innerHTML = ''; $('pt-pass').value = ''; $('pt-locked').hidden = false; } }
}, 800);
})();
