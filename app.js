/**
 * ============================================================================
 * EXPENSE TRACKER — APPLICATION CONTROLLER (app.js)
 * Handles UI rendering, navigation, transactions, Bulk Entry, Transfer,
 * DPS, Master Ledger, Optional Categories, Asset Calculation Report,
 * Direct Download, Mail, Telegram, and Chart.js Analytics.
 * ============================================================================
 */

let expenseChartInstance = null;
let currentTransferDir = "Bank_to_Current";

// ------------------ INITIALIZATION ------------------
document.addEventListener("DOMContentLoaded", () => {
    window.AppData.init();
    initClock();
    setDefaultDates();
    populateCategoryDatalist();
    renderAll();
});

function initClock() {
    const el = document.getElementById("live-clock");
    if (!el) return;
    const update = () => {
        const now = new Date();
        el.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    };
    update();
    setInterval(update, 1000);
}

function setDefaultDates() {
    const today = new Date().toISOString().split("T")[0];
    const dpsDate = document.getElementById("dps-date-input");
    if (dpsDate) dpsDate.value = today;

    const monthInput = document.getElementById("analytics-month");
    if (monthInput) monthInput.value = today.slice(0, 7);

    const customDate = document.getElementById("custom-date");
    if (customDate) customDate.value = today;

    const transferDate = document.getElementById("transfer-date");
    if (transferDate) transferDate.value = today;
}

function populateCategoryDatalist() {
    const dl = document.getElementById("expense-category-presets");
    if (!dl) return;
    dl.innerHTML = window.APP_CONFIG.CATEGORY_PRESETS.map(c => `<option value="${c}">`).join("");
}

function fmtMoney(num) {
    const cur = window.APP_CONFIG.CURRENCY;
    const val = parseFloat(num) || 0;
    return `${cur} ${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function showToast(message, type = "success") {
    const container = document.getElementById("tracker-toast-container");
    if (!container) return;
    const colors = {
        success: "bg-emerald-950/95 border-emerald-500/40 text-emerald-200",
        error: "bg-rose-950/95 border-rose-500/40 text-rose-200",
        info: "bg-slate-900/95 border-brand-500/40 text-brand-200"
    };
    const icons = {
        success: "fa-circle-check text-emerald-400",
        error: "fa-circle-exclamation text-rose-400",
        info: "fa-circle-info text-brand-400"
    };
    const toast = document.createElement("div");
    toast.className = `pointer-events-auto border rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-3 text-xs font-semibold animate-fadeInScale ${colors[type] || colors.info}`;
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.info} text-base"></i><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transition = "opacity 0.3s ease";
        setTimeout(() => toast.remove(), 300);
    }, 3200);
}

// ------------------ NAVIGATION ------------------
function switchTrackerTab(tabName) {
    document.querySelectorAll(".view-panel").forEach(p => p.classList.add("hidden"));
    const target = document.getElementById(`view-${tabName}`);
    if (target) target.classList.remove("hidden");

    // Update desktop nav styles
    document.querySelectorAll("[id^='desktop-nav-']").forEach(btn => {
        btn.className = "px-3.5 py-2 text-xs font-semibold rounded-xl text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-all";
    });
    const dBtn = document.getElementById(`desktop-nav-${tabName}`);
    if (dBtn) {
        dBtn.className = "px-3.5 py-2 text-xs font-semibold rounded-xl text-brand-400 bg-brand-500/10 border border-brand-500/20 transition-all shadow-sm";
    }

    // Update mobile nav styles
    document.querySelectorAll("[id^='mobile-nav-']").forEach(btn => {
        btn.classList.remove("text-brand-400");
        btn.classList.add("text-slate-400");
    });
    const mBtn = document.getElementById(`mobile-nav-${tabName}`);
    if (mBtn) {
        mBtn.classList.add("text-brand-400");
        mBtn.classList.remove("text-slate-400");
    }

    if (tabName === "reports") {
        renderAssetCalculationReport();
        generateAnalytics();
        onReportTypeOrPeriodChange();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
}

// ------------------ RENDER ALL ------------------
function renderAll() {
    const balances = window.AppData.computeBalances();

    // Top 4 KPI Cards
    const setEl = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };
    setEl("balance-cash", fmtMoney(balances.cash));
    setEl("balance-mobile", fmtMoney(balances.mobileTotal));
    setEl("balance-bank", fmtMoney(balances.bankTotal));
    setEl("balance-dps", fmtMoney(balances.dps));

    renderAccountGrids(balances);
    renderAccountSelectOptions();
    renderMonthlySnapshot();
    renderMiniLedger();
    renderMasterLedger();
    renderSetupAccountsList();
    renderAssetCalculationReport();
    renderCustomAssetsList();
}

function renderAccountGrids(balances) {
    const mobileGrid = document.getElementById("mobile-wallets-grid");
    const bankGrid = document.getElementById("bank-accounts-grid");

    const mobiles = window.AppData.getMobileWallets();
    const banks = window.AppData.getBankAccounts();

    if (mobileGrid) {
        if (mobiles.length === 0) {
            mobileGrid.innerHTML = `<div class="col-span-full text-center text-slate-500 py-5 text-xs font-semibold">No mobile wallets added yet.</div>`;
        } else {
            mobileGrid.innerHTML = mobiles.map(acc => `
                <div class="bg-slate-900/70 border border-violet-500/20 rounded-2xl p-3.5 hover:border-violet-400/40 transition">
                    <div class="flex justify-between items-center mb-1">
                        <span class="text-xs font-bold text-white truncate">${acc.name}</span>
                        <span class="text-[9px] uppercase font-bold px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300">MFS</span>
                    </div>
                    <p class="text-[10px] text-slate-400 truncate">${acc.account_number || "No number"}</p>
                    <p class="text-sm font-extrabold text-violet-300 mt-2">${fmtMoney(balances.accountBalances[acc.name] || 0)}</p>
                </div>
            `).join("");
        }
    }

    if (bankGrid) {
        if (banks.length === 0) {
            bankGrid.innerHTML = `<div class="col-span-full text-center text-slate-500 py-5 text-xs font-semibold">No bank accounts added yet.</div>`;
        } else {
            bankGrid.innerHTML = banks.map(acc => `
                <div class="bg-slate-900/70 border border-brand-500/20 rounded-2xl p-3.5 hover:border-brand-400/40 transition">
                    <div class="flex justify-between items-center mb-1">
                        <span class="text-xs font-bold text-white truncate">${acc.name}</span>
                        <span class="text-[9px] uppercase font-bold px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-300">Bank</span>
                    </div>
                    <p class="text-[10px] text-slate-400 truncate">${acc.account_number || "No A/C"}</p>
                    <p class="text-sm font-extrabold text-brand-300 mt-2">${fmtMoney(balances.accountBalances[acc.name] || 0)}</p>
                </div>
            `).join("");
        }
    }
}

function renderAccountSelectOptions() {
    const accounts = window.AppData.accounts;
    const opts = accounts.map(a => {
        const tag = a.account_type === "mobile_wallet" ? "📱 MFS" : "🏦 Bank";
        return `<option value="${a.name}" class="bg-slate-900">${tag} — ${a.name}</option>`;
    }).join("");

    const customBankSelect = document.getElementById("tx_custom_bank");
    if (customBankSelect) customBankSelect.innerHTML = opts || `<option value="">Add an account in Reports tab</option>`;

    const tSource = document.getElementById("transfer_source");
    const tDest = document.getElementById("transfer_dest");
    const allWithCash = `<option value="Cash" class="bg-slate-900">💵 Pocket Cash</option>` + opts;

    if (tSource && tDest) {
        if (currentTransferDir === "Bank_to_Current") {
            tSource.innerHTML = opts;
            tDest.innerHTML = `<option value="Cash" class="bg-slate-900">💵 Pocket Cash</option>`;
        } else if (currentTransferDir === "Cash_to_Bank") {
            tSource.innerHTML = `<option value="Cash" class="bg-slate-900">💵 Pocket Cash</option>`;
            tDest.innerHTML = opts;
        } else {
            tSource.innerHTML = allWithCash;
            tDest.innerHTML = allWithCash;
        }
    }
}

function renderMonthlySnapshot() {
    const now = new Date();
    const curMonth = now.toISOString().slice(0, 7);
    let monthIncome = 0;
    let monthExpense = 0;

    window.AppData.transactions.forEach(tx => {
        const txMonth = (tx.date || "").slice(0, 7);
        const amt = parseFloat(tx.amount) || 0;
        if (txMonth === curMonth) {
            if (tx.type === "Deposit") monthIncome += amt;
            if (tx.type === "Expense") monthExpense += amt;
        }
    });

    const saved = monthIncome - monthExpense;
    const rate = monthIncome > 0 ? Math.round((saved / monthIncome) * 100) : 0;

    const el = id => document.getElementById(id);
    if (el("stat-month-income")) el("stat-month-income").textContent = fmtMoney(monthIncome);
    if (el("stat-month-expense")) el("stat-month-expense").textContent = fmtMoney(monthExpense);
    if (el("stat-month-saved")) el("stat-month-saved").textContent = fmtMoney(saved);
    if (el("stat-month-saved-rate")) el("stat-month-saved-rate").textContent = `${rate}% net savings rate`;

    const budget = window.AppData.monthlyBudget;
    const usageText = el("budget-usage-text");
    const bar = el("budget-progress-bar");
    if (budget > 0 && usageText && bar) {
        const pct = Math.min(100, Math.round((monthExpense / budget) * 100));
        usageText.textContent = `${fmtMoney(monthExpense)} / ${fmtMoney(budget)} (${pct}%)`;
        bar.style.width = `${pct}%`;
        bar.className = `h-full transition-all duration-500 rounded-full ${pct > 90 ? "bg-rose-500" : pct > 70 ? "bg-amber-500" : "bg-emerald-500"}`;
    } else if (usageText && bar) {
        usageText.textContent = "No budget target set";
        bar.style.width = "0%";
    }
}

// ------------------ ADD ENTRY ------------------
function toggleAccountSection(source) {
    const srcInput = document.getElementById("tx_source");
    const tabCash = document.getElementById("acc-tab-cash");
    const tabBank = document.getElementById("acc-tab-bank");
    const bankBox = document.getElementById("custom-bank-selector-container");
    const btnText = document.getElementById("tx-btn-text");

    if (srcInput) srcInput.value = source;
    if (source === "Cash") {
        tabCash.className = "flex-1 py-2.5 text-center text-xs sm:text-sm font-semibold rounded-xl bg-brand-500 text-slate-950 shadow-md transition-all";
        tabBank.className = "flex-1 py-2.5 text-center text-xs sm:text-sm font-semibold rounded-xl text-slate-400 hover:text-white transition-all";
        bankBox.classList.add("hidden");
        if (btnText) btnText.textContent = "Save Cash Transaction";
    } else {
        tabBank.className = "flex-1 py-2.5 text-center text-xs sm:text-sm font-semibold rounded-xl bg-brand-500 text-slate-950 shadow-md transition-all";
        tabCash.className = "flex-1 py-2.5 text-center text-xs sm:text-sm font-semibold rounded-xl text-slate-400 hover:text-white transition-all";
        bankBox.classList.remove("hidden");
        if (btnText) btnText.textContent = "Save Account Transaction";
    }
}

function selectFormType(source, type) {
    toggleAccountSection(source);
    const radio = document.querySelector(`input[name="tx_type"][value="${type}"]`);
    if (radio) {
        radio.checked = true;
        onTxTypeChanged();
    }
}

function onTxTypeChanged() {
    const val = document.querySelector('input[name="tx_type"]:checked')?.value || "Expense";
    const expLabel = document.getElementById("label-type-expense");
    const depLabel = document.getElementById("label-type-deposit");
    if (val === "Expense") {
        expLabel.className = "cursor-pointer border-2 border-rose-500 rounded-2xl p-3.5 text-center block bg-rose-500/10 transition-all";
        depLabel.className = "cursor-pointer border-2 border-white/5 rounded-2xl p-3.5 text-center block bg-slate-900/50 hover:bg-slate-900 transition-all";
    } else {
        depLabel.className = "cursor-pointer border-2 border-emerald-500 rounded-2xl p-3.5 text-center block bg-emerald-500/10 transition-all";
        expLabel.className = "cursor-pointer border-2 border-white/5 rounded-2xl p-3.5 text-center block bg-slate-900/50 hover:bg-slate-900 transition-all";
    }
}

function applyQuickTemplate(source, type, amount, desc, category) {
    selectFormType(source, type);
    document.getElementById("tx_amount").value = amount;
    document.getElementById("tx_description").value = desc;
    document.getElementById("tx_category").value = category || "";
    showToast(`Template applied: ${desc}`, "info");
}

function toggleCustomTimeFields(checkbox, prefix) {
    const box = document.getElementById(prefix === "tx" ? "custom-time-fields" : "transfer-time-fields");
    if (!box) return;
    if (checkbox.checked) box.classList.remove("hidden");
    else box.classList.add("hidden");
}

function handleKeywordInput(input, suggestionBoxId, targetInputId) {
    const box = document.getElementById(suggestionBoxId);
    if (!box) return;
    const q = input.value.trim().toLowerCase();
    if (!q) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
    }
    const matches = window.APP_CONFIG.KEYWORD_SUGGESTIONS.filter(s => s.toLowerCase().includes(q)).slice(0, 6);
    if (matches.length === 0) {
        box.classList.add("hidden");
        return;
    }
    box.classList.remove("hidden");
    box.classList.add("flex");
    box.innerHTML = matches.map(m =>
        `<button type="button" onclick="selectKeywordSuggestion('${targetInputId}', '${suggestionBoxId}', '${m}')" class="suggestion-chip px-2.5 py-1 rounded-xl text-xs font-semibold">${m}</button>`
    ).join("");
}

function selectKeywordSuggestion(inputId, boxId, text) {
    const inp = document.getElementById(inputId);
    const box = document.getElementById(boxId);
    if (inp) inp.value = text;
    if (box) box.classList.add("hidden");
}

function handleTransactionSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const rawSource = document.getElementById("tx_source").value;
    const source = rawSource === "Cash" ? "Cash" : (document.getElementById("tx_custom_bank").value || "Cash");
    const type = form.tx_type.value;
    const amount = parseFloat(form.tx_amount.value);
    const description = form.tx_description.value.trim();
    const category = (form.tx_category.value || "").trim(); // Optional: empty string if not filled

    const useCustomTime = document.getElementById("custom-time-toggle").checked;
    const now = new Date();
    const date = useCustomTime && document.getElementById("custom-date").value
        ? document.getElementById("custom-date").value
        : now.toISOString().split("T")[0];
    const time = useCustomTime && document.getElementById("custom-time").value
        ? document.getElementById("custom-time").value
        : now.toTimeString().slice(0, 5);

    if (!amount || amount <= 0) {
        showToast("Please enter a valid amount.", "error");
        return;
    }

    const tx = {
        id: window.AppData.generateId("tx"),
        date,
        time,
        type,
        source,
        amount,
        description,
        category // Will only be displayed in ledger/reports if non-empty
    };

    window.AppData.transactions.unshift(tx);
    window.AppData.saveTransactions();
    form.reset();
    document.getElementById("custom-time-fields").classList.add("hidden");
    onTxTypeChanged();
    renderAll();
    showToast(`${type} of ${fmtMoney(amount)} saved!`, "success");
}

// ------------------ TRANSFERS ------------------
function setTransferDirection(dir) {
    currentTransferDir = dir;
    const btnB2C = document.getElementById("transfer-dir-b2c");
    const btnC2B = document.getElementById("transfer-dir-c2b");
    const btnB2B = document.getElementById("transfer-dir-b2b");
    const destBox = document.getElementById("transfer-destination-container");

    const inactive = "py-2.5 text-center text-xs font-semibold rounded-xl text-slate-400 hover:text-white transition-all";
    const active = "py-2.5 text-center text-xs font-semibold rounded-xl bg-brand-500 text-slate-950 shadow-md transition-all";

    btnB2C.className = dir === "Bank_to_Current" ? active : inactive;
    btnC2B.className = dir === "Cash_to_Bank" ? active : inactive;
    btnB2B.className = dir === "Bank_to_Bank" ? active : inactive;

    if (dir === "Bank_to_Current") {
        destBox.classList.add("hidden");
        document.getElementById("transfer_desc").value = "Withdrawn pocket cash from account";
    } else if (dir === "Cash_to_Bank") {
        destBox.classList.remove("hidden");
        document.getElementById("transfer_desc").value = "Deposited cash into account";
    } else {
        destBox.classList.remove("hidden");
        document.getElementById("transfer_desc").value = "Account to account transfer";
    }
    renderAccountSelectOptions();
}

function handleTransferSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const source = form.transfer_source.value;
    const dest = currentTransferDir === "Bank_to_Current" ? "Cash" : form.transfer_dest.value;
    const amount = parseFloat(form.transfer_amount.value);
    const fee = parseFloat(form.transfer_fee.value) || 0;
    const description = form.transfer_desc.value.trim();

    if (source === dest) {
        showToast("Source and destination accounts must be different.", "error");
        return;
    }

    const useCustom = document.getElementById("transfer-time-toggle").checked;
    const now = new Date();
    const date = useCustom && document.getElementById("transfer-date").value
        ? document.getElementById("transfer-date").value
        : now.toISOString().split("T")[0];
    const time = useCustom && document.getElementById("transfer-time").value
        ? document.getElementById("transfer-time").value
        : now.toTimeString().slice(0, 5);

    window.AppData.transactions.unshift({
        id: window.AppData.generateId("tr"),
        date,
        time,
        type: "Transfer",
        source,
        destination: dest,
        amount,
        fee,
        description,
        category: ""
    });
    window.AppData.saveTransactions();
    form.reset();
    renderAll();
    showToast(`Transferred ${fmtMoney(amount)} from ${source} to ${dest}.`, "success");
}

// ------------------ DPS ------------------
function handleDPSSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const bank = form.dps_bank.value.trim();
    const acNo = form.dps_ac_no.value.trim();
    const amount = parseFloat(form.dps_amount.value);
    const installment = form.dps_installment.value.trim();
    const date = form.dps_date.value;
    const note = form.dps_note.value.trim();

    window.AppData.transactions.unshift({
        id: window.AppData.generateId("dps"),
        date,
        time: new Date().toTimeString().slice(0, 5),
        type: "DPS",
        source: `${bank} (${acNo})`,
        amount,
        description: `${installment}${note ? " — " + note : ""}`,
        category: "DPS"
    });
    window.AppData.saveTransactions();
    form.reset();
    setDefaultDates();
    renderAll();
    showToast(`DPS installment of ${fmtMoney(amount)} registered!`, "success");
}

// ------------------ LEDGER RENDERING ------------------
function renderMiniLedger() {
    const box = document.getElementById("mini-ledger-list");
    if (!box) return;
    const latest = [...window.AppData.transactions].slice(0, 5);
    if (latest.length === 0) {
        box.innerHTML = `<div class="p-8 text-center text-slate-400 text-xs">No transactions yet. Add your first entry!</div>`;
        return;
    }
    box.innerHTML = latest.map(tx => {
        const isPos = tx.type === "Deposit" || tx.type === "DPS";
        const color = tx.type === "Expense" ? "text-rose-400" : isPos ? "text-emerald-400" : "text-brand-300";
        const catBadge = tx.category && tx.category.trim() !== ""
            ? `<span class="ml-1.5 px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-300 text-[9px] font-bold">${tx.category}</span>`
            : "";
        return `
            <div class="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition">
                <div class="min-w-0">
                    <p class="text-xs sm:text-sm font-bold text-white truncate">${tx.description || tx.type}${catBadge}</p>
                    <p class="text-[10px] text-slate-400 mt-0.5">${tx.date} • ${tx.source}${tx.destination ? " → " + tx.destination : ""}</p>
                </div>
                <span class="text-xs sm:text-sm font-extrabold shrink-0 ${color}">${tx.type === "Expense" ? "-" : ""}${fmtMoney(tx.amount)}</span>
            </div>
        `;
    }).join("");
}

function getFilteredTransactions() {
    const search = (document.getElementById("ledger-search")?.value || "").toLowerCase();
    const typeFilter = document.getElementById("ledger-type-filter")?.value || "All";

    let list = window.AppData.transactions.filter(tx => {
        const matchType = typeFilter === "All" || tx.type === typeFilter;
        const haystack = `${tx.description || ""} ${tx.source || ""} ${tx.destination || ""} ${tx.category || ""} ${tx.date || ""}`.toLowerCase();
        return matchType && haystack.includes(search);
    });

    list.sort((a, b) => {
        const da = `${a.date || ""} ${a.time || ""}`;
        const db = `${b.date || ""} ${b.time || ""}`;
        return window.AppData.sortOrder === "desc" ? db.localeCompare(da) : da.localeCompare(db);
    });
    return list;
}

function filterLedgers() {
    renderMasterLedger();
}

function toggleLedgerSortOrder() {
    const order = window.AppData.toggleSortOrder();
    const lbl = document.getElementById("sort-order-label");
    if (lbl) lbl.textContent = order === "desc" ? "Newest" : "Oldest";
    renderMasterLedger();
}

function renderMasterLedger() {
    const list = getFilteredTransactions();
    const tbody = document.getElementById("master-ledger-table-body");
    const mobileBox = document.getElementById("master-ledger-vertical-container");
    const countEl = document.getElementById("table-total-indicator");

    if (countEl) countEl.textContent = `Total Entries: ${list.length}`;

    if (tbody) {
        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-slate-500 text-xs">No matching transactions found.</td></tr>`;
        } else {
            tbody.innerHTML = list.map(tx => {
                const catBadge = tx.category && tx.category.trim() !== ""
                    ? `<span class="inline-block ml-1.5 px-2 py-0.5 rounded-full bg-brand-500/15 border border-brand-500/20 text-brand-300 text-[10px] font-bold">${tx.category}</span>`
                    : "";
                const feeNote = tx.fee > 0 ? `<span class="text-[10px] text-amber-400 block">Fee: ${fmtMoney(tx.fee)}</span>` : "";
                const valColor = tx.type === "Expense" ? "text-rose-400" : tx.type === "Deposit" ? "text-emerald-400" : "text-brand-300";
                return `
                    <tr class="hover:bg-white/[0.02] transition">
                        <td class="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">${tx.date}<br><span class="text-[10px] text-slate-500">${tx.time || ""}</span></td>
                        <td class="py-3 px-4"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-200 border border-white/10">${tx.type}</span></td>
                        <td class="py-3 px-4 text-xs text-slate-200">${tx.source}${tx.destination ? " → " + tx.destination : ""}</td>
                        <td class="py-3 px-4 text-xs text-white">${tx.description || "-"}${catBadge}${feeNote}</td>
                        <td class="py-3 px-4 text-right text-xs font-extrabold ${valColor}">${fmtMoney(tx.amount)}</td>
                        <td class="py-3 px-4 text-center">
                            <button onclick="deleteTransaction('${tx.id}')" class="text-rose-400 hover:text-rose-300 p-1.5 rounded-lg hover:bg-rose-500/10" title="Delete"><i class="fa-solid fa-trash-can text-xs"></i></button>
                        </td>
                    </tr>
                `;
            }).join("");
        }
    }

    if (mobileBox) {
        if (list.length === 0) {
            mobileBox.innerHTML = `<div class="p-6 text-center text-slate-500 text-xs bg-slate-900/50 rounded-2xl">No matching transactions.</div>`;
        } else {
            mobileBox.innerHTML = list.map(tx => {
                const catBadge = tx.category && tx.category.trim() !== ""
                    ? `<span class="px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-300 text-[9px] font-bold">${tx.category}</span>`
                    : "";
                const valColor = tx.type === "Expense" ? "text-rose-400" : tx.type === "Deposit" ? "text-emerald-400" : "text-brand-300";
                return `
                    <div class="bg-slate-900/70 border border-white/10 rounded-2xl p-4 space-y-1.5">
                        <div class="flex justify-between items-start gap-2">
                            <div class="min-w-0">
                                <p class="text-sm font-bold text-white truncate">${tx.description || tx.type}</p>
                                <p class="text-[11px] text-slate-400">${tx.date} • ${tx.source}${tx.destination ? " → " + tx.destination : ""}</p>
                            </div>
                            <span class="text-sm font-extrabold ${valColor} shrink-0">${fmtMoney(tx.amount)}</span>
                        </div>
                        <div class="flex justify-between items-center pt-1.5 border-t border-white/5">
                            <div class="flex items-center gap-1.5">
                                <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold">${tx.type}</span>
                                ${catBadge}
                            </div>
                            <button onclick="deleteTransaction('${tx.id}')" class="text-rose-400 text-xs font-bold flex items-center gap-1"><i class="fa-solid fa-trash-can"></i> Delete</button>
                        </div>
                    </div>
                `;
            }).join("");
        }
    }
}

function deleteTransaction(id) {
    window.AppData.transactions = window.AppData.transactions.filter(t => t.id !== id);
    window.AppData.saveTransactions();
    renderAll();
    showToast("Transaction deleted.", "info");
}

function refreshLedgerData() {
    window.AppData.loadAll();
    renderAll();
    showToast("Ledger refreshed.", "success");
}

// ------------------ BANK ACCOUNTS & MOBILE WALLETS CRUD ------------------
function handleBankCreate(e) {
    e.preventDefault();
    const name = document.getElementById("new-bank-name").value.trim();
    const account_number = document.getElementById("new-bank-number").value.trim();
    const account_type = document.getElementById("new-bank-type").value;
    const branch = document.getElementById("new-bank-branch").value.trim();

    if (!name) return;

    window.AppData.accounts.push({
        id: window.AppData.generateId("acc"),
        name,
        account_number,
        account_type,
        branch,
        holder_name: window.APP_CONFIG.OWNER_NAME
    });
    window.AppData.saveAccounts();
    e.target.reset();
    renderAll();
    showToast(`${name} saved as ${account_type === "mobile_wallet" ? "Mobile Wallet" : "Bank Account"}!`, "success");
}

function deleteAccount(id) {
    window.AppData.accounts = window.AppData.accounts.filter(a => a.id !== id);
    window.AppData.saveAccounts();
    renderAll();
    showToast("Account removed.", "info");
}

function renderSetupAccountsList() {
    const box = document.getElementById("setup-banks-list");
    if (!box) return;
    if (window.AppData.accounts.length === 0) {
        box.innerHTML = `<div class="col-span-full text-xs text-slate-500 py-4 text-center">No accounts saved yet.</div>`;
        return;
    }
    box.innerHTML = window.AppData.accounts.map(acc => {
        const isMFS = acc.account_type === "mobile_wallet";
        return `
            <div class="bg-slate-900/70 border ${isMFS ? "border-violet-500/20" : "border-brand-500/20"} rounded-2xl p-4 flex justify-between items-start gap-3">
                <div class="min-w-0">
                    <div class="flex items-center gap-2">
                        <p class="text-sm font-bold text-white truncate">${acc.name}</p>
                        <span class="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${isMFS ? "bg-violet-500/20 text-violet-300" : "bg-brand-500/20 text-brand-300"}">${isMFS ? "Mobile Wallet" : "Bank"}</span>
                    </div>
                    <p class="text-xs text-slate-300 mt-1">A/C: ${acc.account_number || "N/A"}</p>
                    ${acc.branch ? `<p class="text-[11px] text-slate-400">${acc.branch}</p>` : ""}
                </div>
                <button onclick="deleteAccount('${acc.id}')" class="text-rose-400 hover:text-rose-300 p-1.5 rounded-lg hover:bg-rose-500/10"><i class="fa-solid fa-trash-can text-xs"></i></button>
            </div>
        `;
    }).join("");
}

// ------------------ CUSTOM ASSETS & ASSET CALCULATION REPORT ------------------
function handleAddCustomAsset(e) {
    e.preventDefault();
    const label = document.getElementById("custom-asset-label").value.trim();
    const asset_type = document.getElementById("custom-asset-type").value;
    const amount = parseFloat(document.getElementById("custom-asset-amount").value) || 0;
    if (!label) return;

    window.AppData.customAssets.push({
        id: window.AppData.generateId("asset"),
        label,
        asset_type,
        amount
    });
    window.AppData.saveCustomAssets();
    e.target.reset();
    renderAll();
    showToast("Custom asset added to calculation.", "success");
}

function deleteCustomAsset(id) {
    window.AppData.customAssets = window.AppData.customAssets.filter(a => a.id !== id);
    window.AppData.saveCustomAssets();
    renderAll();
}

function renderCustomAssetsList() {
    const box = document.getElementById("custom-assets-list");
    if (!box) return;
    if (window.AppData.customAssets.length === 0) {
        box.innerHTML = "";
        return;
    }
    box.innerHTML = window.AppData.customAssets.map(a => `
        <div class="flex items-center justify-between bg-slate-900/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs">
            <div>
                <span class="font-bold text-white">${a.label}</span>
                <span class="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">${a.asset_type}</span>
            </div>
            <div class="flex items-center gap-3">
                <span class="font-extrabold text-emerald-300">${fmtMoney(a.amount)}</span>
                <button onclick="deleteCustomAsset('${a.id}')" class="text-rose-400 hover:text-rose-300"><i class="fa-solid fa-xmark"></i></button>
            </div>
        </div>
    `).join("");
}

function renderAssetCalculationReport() {
    const b = window.AppData.computeBalances();
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = fmtMoney(val); };
    set("asset-cash-val", b.cash);
    set("asset-mobile-val", b.mobileTotal);
    set("asset-bank-val", b.bankTotal);
    set("asset-dps-val", b.dps);
    set("asset-other-val", b.customAssetsTotal);
    set("asset-grand-total", b.grandTotal);
}

function buildAssetReportHTML() {
    const b = window.AppData.computeBalances();
    const dateStr = new Date().toLocaleString();
    const mobileRows = window.AppData.getMobileWallets().map(a => `
        <tr><td>${a.name}</td><td>${a.account_number || "N/A"}</td><td>Mobile Wallet</td><td style="text-align:right">${fmtMoney(b.accountBalances[a.name] || 0)}</td></tr>
    `).join("");
    const bankRows = window.AppData.getBankAccounts().map(a => `
        <tr><td>${a.name}</td><td>${a.account_number || "N/A"} ${a.branch ? `(${a.branch})` : ""}</td><td>Bank Account</td><td style="text-align:right">${fmtMoney(b.accountBalances[a.name] || 0)}</td></tr>
    `).join("");
    const otherRows = window.AppData.customAssets.map(a => `
        <tr><td>${a.label}</td><td>${a.asset_type}</td><td>Custom Asset</td><td style="text-align:right">${fmtMoney(a.amount)}</td></tr>
    `).join("");

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Total Asset Calculation Report</title>
<style>
  body { font-family: 'Times New Roman', serif; padding: 32px; color: #0f172a; }
  .header { border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px; }
  .header h1 { margin: 0; font-size: 22px; }
  .header p { margin: 4px 0 0; font-size: 13px; color: #475569; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  th { background: #f1f5f9; }
  .total { font-weight: bold; font-size: 16px; background: #e0f2fe; }
</style>
</head>
<body>
  <div class="header">
    <h1>${window.APP_CONFIG.OWNER_NAME} • ${window.APP_CONFIG.ORG_NAME}</h1>
    <p>Total Asset Calculation Report — Generated on ${dateStr}</p>
  </div>
  <table>
    <thead><tr><th>Asset / Account</th><th>Details / A/C No.</th><th>Type</th><th style="text-align:right">Balance</th></tr></thead>
    <tbody>
      <tr><td>Pocket Cash</td><td>Physical Cash</td><td>Cash</td><td style="text-align:right">${fmtMoney(b.cash)}</td></tr>
      ${mobileRows}
      ${bankRows}
      <tr><td>DPS Savings</td><td>Long-Term Deposits</td><td>DPS</td><td style="text-align:right">${fmtMoney(b.dps)}</td></tr>
      ${otherRows}
      <tr class="total"><td colspan="3">Grand Total Assets</td><td style="text-align:right">${fmtMoney(b.grandTotal)}</td></tr>
    </tbody>
  </table>
</body>
</html>`;
}

function downloadAssetCalculationReport() {
    const html = buildAssetReportHTML();
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Asset_Report_${new Date().toISOString().split("T")[0]}.html`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Asset Report downloaded!", "success");
}

function buildAssetTextSummary() {
    const b = window.AppData.computeBalances();
    return `${window.APP_CONFIG.OWNER_NAME} • ${window.APP_CONFIG.ORG_NAME}\n` +
        `TOTAL ASSET CALCULATION REPORT\n` +
        `-----------------------------\n` +
        `Pocket Cash: ${fmtMoney(b.cash)}\n` +
        `Mobile Wallets (MFS): ${fmtMoney(b.mobileTotal)}\n` +
        `Bank Accounts: ${fmtMoney(b.bankTotal)}\n` +
        `DPS Savings: ${fmtMoney(b.dps)}\n` +
        `Other Assets: ${fmtMoney(b.customAssetsTotal)}\n` +
        `-----------------------------\n` +
        `GRAND TOTAL: ${fmtMoney(b.grandTotal)}`;
}

function sendAssetReportToEmail() {
    const subject = encodeURIComponent("Total Asset Calculation Report");
    const body = encodeURIComponent(buildAssetTextSummary());
    window.open(`mailto:${window.APP_CONFIG.DEFAULT_EMAIL}?subject=${subject}&body=${body}`, "_blank");
    showToast("Opening mail client with report...", "info");
}

function sendAssetReportToTelegram() {
    const text = encodeURIComponent(buildAssetTextSummary());
    window.open(`https://t.me/share/url?url=&text=${text}`, "_blank");
    showToast("Opening Telegram share...", "info");
}

// ------------------ STATEMENTS & REPORTS ------------------
function onReportPeriodChange() {
    const period = document.getElementById("auto-report-period").value;
    const row = document.getElementById("custom-range-row");
    if (period === "custom") {
        row.classList.remove("hidden");
        row.classList.add("grid");
    } else {
        row.classList.add("hidden");
        row.classList.remove("grid");
    }
    onReportTypeOrPeriodChange();
}

function onReportTypeOrPeriodChange() {
    const kpiBox = document.getElementById("report-visual-kpis");
    const detailsBox = document.getElementById("report-visual-details-box");
    const b = window.AppData.computeBalances();

    if (kpiBox) {
        kpiBox.innerHTML = `
            <div class="bg-slate-900/80 p-3 rounded-xl border border-emerald-500/20 text-center">
                <p class="text-[10px] text-emerald-400 uppercase font-bold">Cash</p>
                <p class="text-sm font-extrabold text-white mt-0.5">${fmtMoney(b.cash)}</p>
            </div>
            <div class="bg-slate-900/80 p-3 rounded-xl border border-violet-500/20 text-center">
                <p class="text-[10px] text-violet-400 uppercase font-bold">Mobile Wallets</p>
                <p class="text-sm font-extrabold text-white mt-0.5">${fmtMoney(b.mobileTotal)}</p>
            </div>
            <div class="bg-slate-900/80 p-3 rounded-xl border border-brand-500/20 text-center">
                <p class="text-[10px] text-brand-400 uppercase font-bold">Bank Accounts</p>
                <p class="text-sm font-extrabold text-white mt-0.5">${fmtMoney(b.bankTotal)}</p>
            </div>
            <div class="bg-slate-900/80 p-3 rounded-xl border border-pink-500/20 text-center">
                <p class="text-[10px] text-pink-400 uppercase font-bold">DPS</p>
                <p class="text-sm font-extrabold text-white mt-0.5">${fmtMoney(b.dps)}</p>
            </div>
        `;
    }
    if (detailsBox) {
        detailsBox.innerHTML = `<p class="text-xs text-slate-300">Ready to download or share statement for <strong>${window.AppData.transactions.length}</strong> recorded transactions.</p>`;
    }
}

function downloadCurrentStatementReport() {
    exportLedgerToCSV();
}

function sendAutomatedReport() {
    const channel = document.getElementById("auto-report-channel").value;
    if (channel === "email") sendAssetReportToEmail();
    else if (channel === "telegram") sendAssetReportToTelegram();
    else {
        sendAssetReportToTelegram();
        sendAssetReportToEmail();
    }
}

function exportLedgerToCSV() {
    const rows = [["Date", "Time", "Type", "Source", "Destination", "Category", "Description", "Amount", "Fee"]];
    window.AppData.transactions.forEach(tx => {
        rows.push([
            tx.date || "", tx.time || "", tx.type || "", tx.source || "",
            tx.destination || "", tx.category || "", (tx.description || "").replace(/,/g, " "),
            tx.amount || 0, tx.fee || 0
        ]);
    });
    const csv = rows.map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Expense_Ledger_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("CSV downloaded!", "success");
}

// ------------------ ANALYTICS CHART ------------------
function generateAnalytics() {
    const canvas = document.getElementById("expense-pie-chart");
    const details = document.getElementById("analytics-details");
    const monthVal = document.getElementById("analytics-month")?.value || new Date().toISOString().slice(0, 7);
    if (!canvas || typeof Chart === "undefined") return;

    const categoryTotals = {};
    window.AppData.transactions.forEach(tx => {
        if (tx.type === "Expense" && (tx.date || "").slice(0, 7) === monthVal) {
            const key = tx.category && tx.category.trim() !== "" ? tx.category.trim() : "Uncategorized";
            categoryTotals[key] = (categoryTotals[key] || 0) + (parseFloat(tx.amount) || 0);
        }
    });

    const labels = Object.keys(categoryTotals);
    const data = Object.values(categoryTotals);

    if (expenseChartInstance) expenseChartInstance.destroy();

    expenseChartInstance = new Chart(canvas, {
        type: "doughnut",
        data: {
            labels: labels.length ? labels : ["No Expenses"],
            datasets: [{
                data: data.length ? data : [1],
                backgroundColor: ["#0ea5e9", "#10b981", "#f43f5e", "#f59e0b", "#8b5cf6", "#ec4899", "#64748b"],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { display: false } }
        }
    });

    if (details) {
        details.innerHTML = labels.length
            ? labels.map(l => `<div class="flex justify-between text-xs bg-slate-900/60 px-3 py-2 rounded-xl"><span class="text-slate-300">${l}</span><span class="font-bold text-white">${fmtMoney(categoryTotals[l])}</span></div>`).join("")
            : `<p class="text-xs text-slate-500 text-center py-3">No expenses logged for ${monthVal}.</p>`;
    }
}

// ------------------ MODALS (BULK ENTRY, BUDGET, ADJUST) ------------------
function openBulkEntryModal() {
    document.getElementById("bulk-entry-modal").classList.remove("hidden");
    const container = document.getElementById("bulk-rows-container");
    if (container && container.children.length === 0) {
        addBulkEntryRow();
        addBulkEntryRow();
    }
}

function closeBulkEntryModal() {
    document.getElementById("bulk-entry-modal").classList.add("hidden");
}

function addBulkEntryRow() {
    const container = document.getElementById("bulk-rows-container");
    if (!container) return;
    const today = new Date().toISOString().split("T")[0];
    const accOpts = `<option value="Cash" class="bg-slate-900">Cash</option>` +
        window.AppData.accounts.map(a => `<option value="${a.name}" class="bg-slate-900">${a.name}</option>`).join("");

    const row = document.createElement("div");
    row.className = "bulk-row grid grid-cols-2 sm:grid-cols-12 gap-2 bg-slate-900/70 p-2.5 rounded-xl border border-white/10";
    row.innerHTML = `
        <input type="date" class="bulk-date sm:col-span-2 glass-input rounded-lg px-2 py-1.5 text-xs" value="${today}">
        <select class="bulk-type sm:col-span-2 glass-input rounded-lg px-2 py-1.5 text-xs">
            <option value="Expense" class="bg-slate-900">Expense</option>
            <option value="Deposit" class="bg-slate-900">Deposit</option>
        </select>
        <select class="bulk-source sm:col-span-2 glass-input rounded-lg px-2 py-1.5 text-xs">${accOpts}</select>
        <input type="number" step="0.01" placeholder="Amount" class="bulk-amount sm:col-span-2 glass-input rounded-lg px-2 py-1.5 text-xs font-bold">
        <input type="text" placeholder="Description" class="bulk-desc sm:col-span-2 glass-input rounded-lg px-2 py-1.5 text-xs">
        <input type="text" placeholder="Category (opt)" class="bulk-cat sm:col-span-2 glass-input rounded-lg px-2 py-1.5 text-xs">
    `;
    container.appendChild(row);
}

function saveBulkEntries() {
    const rows = document.querySelectorAll("#bulk-rows-container .bulk-row");
    let count = 0;
    rows.forEach(r => {
        const amount = parseFloat(r.querySelector(".bulk-amount").value);
        const description = r.querySelector(".bulk-desc").value.trim();
        if (!amount || amount <= 0) return;
        window.AppData.transactions.unshift({
            id: window.AppData.generateId("blk"),
            date: r.querySelector(".bulk-date").value || new Date().toISOString().split("T")[0],
            time: "12:00",
            type: r.querySelector(".bulk-type").value,
            source: r.querySelector(".bulk-source").value,
            amount,
            description: description || "Bulk entry",
            category: r.querySelector(".bulk-cat").value.trim()
        });
        count++;
    });

    if (count > 0) {
        window.AppData.saveTransactions();
        renderAll();
        document.getElementById("bulk-rows-container").innerHTML = "";
        closeBulkEntryModal();
        showToast(`${count} bulk entries saved!`, "success");
    } else {
        showToast("Enter at least one valid row amount.", "error");
    }
}

function openBudgetModal() {
    document.getElementById("budget-input").value = window.AppData.monthlyBudget || "";
    document.getElementById("budget-modal").classList.remove("hidden");
}
function closeBudgetModal() {
    document.getElementById("budget-modal").classList.add("hidden");
}
function saveBudgetLimit() {
    const val = parseFloat(document.getElementById("budget-input").value) || 0;
    window.AppData.saveBudget(val);
    closeBudgetModal();
    renderMonthlySnapshot();
    showToast("Monthly budget limit updated!", "success");
}

function openAdjustBalanceModal() {
    const sel = document.getElementById("adjust-source");
    if (sel) {
        sel.innerHTML = `<option value="Cash" class="bg-slate-900">Pocket Cash</option>` +
            window.AppData.accounts.map(a => `<option value="${a.name}" class="bg-slate-900">${a.name}</option>`).join("");
    }
    document.getElementById("adjust-modal").classList.remove("hidden");
}
function closeAdjustBalanceModal() {
    document.getElementById("adjust-modal").classList.add("hidden");
}
function saveBalanceAdjustment() {
    const source = document.getElementById("adjust-source").value;
    const direction = document.getElementById("adjust-direction").value;
    const amount = parseFloat(document.getElementById("adjust-amount").value) || 0;
    const note = document.getElementById("adjust-note").value.trim() || "Manual balance sync";

    if (amount <= 0) {
        showToast("Enter a valid adjustment amount.", "error");
        return;
    }
    window.AppData.transactions.unshift({
        id: window.AppData.generateId("adj"),
        date: new Date().toISOString().split("T")[0],
        time: new Date().toTimeString().slice(0, 5),
        type: "Adjustment",
        adjustment_direction: direction,
        source,
        amount,
        description: note,
        category: ""
    });
    window.AppData.saveTransactions();
    closeAdjustBalanceModal();
    renderAll();
    showToast("Balance adjusted!", "success");
}
