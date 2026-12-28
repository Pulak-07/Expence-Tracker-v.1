/* Asset report, account vault, bulk entry. Needs window.PT from index.html */
(() => {
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = (k, v) => v === undefined ? JSON.parse(localStorage.getItem(k) || 'null') : localStorage.setItem(k, JSON.stringify(v));
const money = n => '৳ ' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
const toast = (m, t) => PT.toast(m, t);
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
      vault = saved.vault; store('pt_kinds', saved.kinds);
    } catch { pass = ''; return toast('Wrong passphrase', 'error'); }
  }
  $('pt-locked').hidden = true; $('pt-open').hidden = false;
  drawAccounts();
}
async function saveVault() {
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
function drawAccounts() {
  $('pt-accounts').innerHTML = PT.banks.map(b => {
    const v = vault[b.name] || {}, k = kindOf(b.name);
    return `<div class="pt-acc" data-name="${esc(b.name)}"><b>${esc(b.name)}: ${money(PT.state.balances.bankAccounts[b.name])}</b>
    <select><option value="bank"${k === 'bank' ? ' selected' : ''}>Bank account</option><option value="wallet"${k === 'wallet' ? ' selected' : ''}>Mobile wallet</option></select>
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
const page = (title, body) => `<div style="width:720px;background:#fff;color:#0f172a;font-family:'Times New Roman',serif">
<div style="background:#0c4a6e;color:#fff;padding:12px 16px;border-radius:6px;display:flex;justify-content:space-between">
<div><div style="font-size:20px;font-weight:bold">EXPENSE TRACKER VAULT</div><div>${esc(title)}</div></div>
<div style="font-size:11px;text-align:right">Ref: PT-${Date.now()}<br>Account Holder: Pulak Chakma<br>Generated: ${today()} (BDT)</div></div>
${body}<p style="text-align:center;font-size:10px;color:#64748b">Computer-generated statement • Designed &amp; Developed by Pulak Chakma</p></div>`;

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
    ['Pocket cash', money(bal.cash)], ['Bank accounts', money(sum(bank))], ['Mobile wallets', money(sum(wallet))],
    ['DPS savings', money(bal.dps)], ['Other assets', money(sum(own))], ['<b>Total assets</b>', `<b>${money(assets)}</b>`],
    ['Total debts', money(sum(debt))], ['<b>Net worth</b>', `<b>${money(assets - sum(debt))}</b>`]])
    + (bank.length ? h2('Bank accounts') + table(head, bank.map(x => x.row)) : '')
    + (wallet.length ? h2('Mobile wallets') + table(head, wallet.map(x => x.row)) : '')
    + (rows.length ? h2('Other assets and debts') + table(['Item', 'Type', 'Value'], rows.map(r => [esc(r.name), r.debt ? 'Debt' : 'Asset', money(r.value)])) : ''));
}
function statementHtml() {
  const m = $('pt-month').value;
  const tx = PT.state.transactions.filter(t => String(t.date).startsWith(m)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const withCat = tx.some(t => t.category);
  return page('Monthly Statement: ' + m, table(['Date', 'Type', 'Account', 'Description', ...(withCat ? ['Category'] : []), 'Amount', 'Fee'],
    tx.map(t => [esc(t.date), esc(t.type), esc(t.source), esc(t.description), ...(withCat ? [esc(t.category)] : []), money(t.amount), money(t.fee)])));
}
const pdf = html => html2pdf().set({ margin: 8, image: { type: 'jpeg', quality: .92 }, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4' }, pagebreak: { mode: ['css', 'legacy'] } }).from(html, 'string');
async function download(html, name) {
  try { await pdf(html).save(`${name}_${today()}.pdf`); } catch (e) { toast('PDF failed: ' + e.message, 'error'); }
}
async function send(channel) {
  if (!confirm(`Send the asset report, including account numbers, by ${channel}?`)) return;
  const uri = await pdf(assetHtml()).outputPdf('datauristring');
  const res = await PT.run('sendAssetPdf', { base64: uri.split(',')[1], channel });
  if (res) toast(res.message, 'success');
}

/* ---------- bulk entry: date, type, account, amount, description, category ---------- */
async function bulk() {
  const errors = [], list = [];
  $('pt-bulk').value.split('\n').map(l => l.trim()).filter(Boolean).forEach((line, i) => {
    const [date, type, acc, amount, description, category = ''] = line.split(',').map(s => s.trim());
    const t = ['Expense', 'Deposit'].find(x => x.toLowerCase() === String(type).toLowerCase());
    const source = ['Cash', ...PT.banks.map(b => b.name)].find(x => x.toLowerCase() === String(acc).toLowerCase());
    const d = new Date(date + 'T00:00:00Z');
    const okDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(d) && d.toISOString().startsWith(date);
    if (!okDate || !t || !source || !(Number(amount) > 0) || !description) return errors.push(i + 1);
    list.push({ id: crypto.randomUUID(), date, time: '12:00', type: t, source, amount: Number(amount), fee: 0, description, category, created_at: new Date().toISOString() });
  });
  if (errors.length) return toast('Nothing saved. Check line(s): ' + errors.join(', '), 'error');
  if (!list.length || !confirm(`Add ${list.length} entries?`)) return;
  $('pt-bulk').value = '';
  await PT.addMany(list);
  drawAccounts(); toast(list.length + ' entries added', 'success');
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
<div id="pt-modal" hidden><div><button id="pt-close">✕ Close</button>
<div id="pt-locked"><p>Vault passphrase (8+ characters). If you forget it, saved account details cannot be recovered.</p><input type="password" id="pt-pass"><button id="pt-unlock">Unlock</button></div>
<div id="pt-open" hidden><h3>Accounts</h3><div id="pt-accounts"></div><button id="pt-save">Save account details</button>
<h3>Other assets and debts</h3><div id="pt-manual"></div><button id="pt-add">Add row</button>
<h3>Asset report</h3><button id="pt-dl">Download PDF</button><button id="pt-tg">Send Telegram</button><button id="pt-mail">Send email</button>
<h3>Monthly statement</h3><input type="month" id="pt-month" value="${today().slice(0, 7)}"><button id="pt-st">Download PDF</button>
<h3>Bulk entry</h3><p>One per line: date, type, account, amount, description, category (optional). No commas inside a field.</p>
<textarea id="pt-bulk" rows="5" placeholder="2026-01-05, Expense, Cash, 250, Lunch, Food"></textarea><button id="pt-import">Import entries</button></div></div></div>`);
(store('pt_manual') || []).forEach(addRow);
const open = () => { $('pt-modal').hidden = false; if (pass) drawAccounts(); };
const on = (id, fn) => $(id).onclick = fn;
on('pt-btn', open); on('pt-close', () => $('pt-modal').hidden = true); on('pt-unlock', unlock); on('pt-save', saveVault);
on('pt-add', () => addRow()); on('pt-dl', () => download(assetHtml(), 'Asset_Report'));
on('pt-tg', () => send('telegram')); on('pt-mail', () => send('email'));
on('pt-st', () => download(statementHtml(), 'Statement')); on('pt-import', bulk);
setInterval(() => {                              // show only when logged in
  const inApp = !$('app-view').classList.contains('hidden');
  $('pt-btn').hidden = !inApp;
  if (!inApp) { $('pt-modal').hidden = true; if (pass) { pass = ''; vault = {}; $('pt-accounts').innerHTML = ''; $('pt-pass').value = ''; $('pt-locked').hidden = false; $('pt-open').hidden = true; } }
}, 800);
})();
