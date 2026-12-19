export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'NVIDIA_API_KEY is missing in Vercel Environment Variables.'
    });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = process.env.SUPABASE_ANON_KEY || '';

  // Helper to fetch full table data directly from Supabase REST API
  async function fetchSupabaseTable(table, orderQuery = '') {
    if (!supabaseUrl || !supabaseKey) return [];
    try {
      const url = `${supabaseUrl}/rest/v1/${table}?select=*${orderQuery}`;
      const r = await fetch(url, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Range: '0-9999'
        }
      });
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  try {
    const { question, context } = req.body || {};
    if (!question || typeof question !== 'string') {
      return res.status(400).json({ error: 'Question is required.' });
    }

    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-bolt-e4b';

    // Pull full live data from Supabase (falls back to browser context if env vars missing)
    const [allTxsRaw, allDpsRaw] = await Promise.all([
      fetchSupabaseTable('transactions', '&order=date.asc,time.asc'),
      fetchSupabaseTable('dps', '&order=date.asc')
    ]);

    const ctxObj = (context && typeof context === 'object') ? context : {};
    const allTxs = allTxsRaw.length > 0
      ? allTxsRaw
      : (Array.isArray(ctxObj.recentTransactions) ? ctxObj.recentTransactions : []);
    const allDps = allDpsRaw.length > 0
      ? allDpsRaw
      : (Array.isArray(ctxObj.dpsEntries) ? ctxObj.dpsEntries : []);

    // Optional logged-in user metadata passed from frontend
    const loggedInUser = ctxObj.user || ctxObj.currentUser || null;

    // Pre-calculate exact balances and totals across ALL records
    let cashBal = 0;
    let bankBal = 0;
    const bankBalances = {};
    let totalIncome = 0;
    let totalExpense = 0;
    let totalFees = 0;

    const now = new Date();
    const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let monthIncome = 0;
    let monthExpense = 0;
    let monthFees = 0;

    const monthlySummary = {};
    const allTimeCategories = {};
    const monthCategories = {};

    allTxs.forEach(t => {
      const amt = Number(t.amount) || 0;
      const fee = Number(t.fee) || 0;
      const src = String(t.source || 'Cash').trim();
      const tgt = String(t.target_source || t.targetSource || '').trim();
      const dateStr = String(t.date || '').split('T')[0];
      const ym = dateStr.slice(0, 7) || 'unknown';
      const desc = String(t.description || 'General').trim();
      const cat = desc.toLowerCase();

      if (!monthlySummary[ym]) {
        monthlySummary[ym] = { income: 0, expense: 0, fees: 0 };
      }

      if (t.type === 'Expense') {
        if (src.toLowerCase() === 'cash') cashBal -= amt;
        else {
          bankBal -= amt;
          bankBalances[src] = (bankBalances[src] || 0) - amt;
        }
        totalExpense += amt;
        monthlySummary[ym].expense += amt;
        allTimeCategories[cat] = (allTimeCategories[cat] || 0) + amt;
        if (dateStr.startsWith(currentYM)) {
          monthExpense += amt;
          monthCategories[cat] = (monthCategories[cat] || 0) + amt;
        }
      } else if (t.type === 'Deposit') {
        if (src.toLowerCase() === 'cash') cashBal += amt;
        else {
          bankBal += amt;
          bankBalances[src] = (bankBalances[src] || 0) + amt;
        }
        totalIncome += amt;
        monthlySummary[ym].income += amt;
        if (dateStr.startsWith(currentYM)) monthIncome += amt;
      } else if (t.type === 'Adjustment') {
        const isDec = t.adjustment_direction === 'decrease' || desc.startsWith('[-]');
        const delta = isDec ? -Math.abs(amt) : Math.abs(amt);
        if (src.toLowerCase() === 'cash') cashBal += delta;
        else {
          bankBal += delta;
          bankBalances[src] = (bankBalances[src] || 0) + delta;
        }
      } else if (t.type === 'Bank_to_Current') {
        cashBal += amt;
        bankBal -= (amt + fee);
        bankBalances[src] = (bankBalances[src] || 0) - (amt + fee);
        totalFees += fee;
        monthlySummary[ym].fees += fee;
        if (dateStr.startsWith(currentYM)) monthFees += fee;
      } else if (t.type === 'Cash_to_Bank') {
        cashBal -= (amt + fee);
        const target = tgt || src;
        bankBal += amt;
        bankBalances[target] = (bankBalances[target] || 0) + amt;
        totalFees += fee;
        monthlySummary[ym].fees += fee;
        if (dateStr.startsWith(currentYM)) monthFees += fee;
      } else if (t.type === 'Bank_to_Bank') {
        bankBal -= fee;
        bankBalances[src] = (bankBalances[src] || 0) - (amt + fee);
        bankBalances[tgt || 'BANK'] = (bankBalances[tgt || 'BANK'] || 0) + amt;
        totalFees += fee;
        monthlySummary[ym].fees += fee;
        if (dateStr.startsWith(currentYM)) monthFees += fee;
      }
    });

    let dpsTotal = 0;
    const dpsLines = allDps.map(d => {
      const amt = Number(d.amount) || 0;
      dpsTotal += amt;
      return `${String(d.date || '').split('T')[0]}|${d.bank || 'Bank'}|৳${amt}|Inst:${d.installment_no || d.installmentNo || ''}`;
    });

    const totalNetWorth = cashBal + bankBal + dpsTotal;

    const monthlyLines = Object.keys(monthlySummary).sort().map(ym => {
      const m = monthlySummary[ym];
      return `${ym}: In=৳${m.income.toFixed(2)}, Out=৳${m.expense.toFixed(2)}, Fee=৳${m.fees.toFixed(2)}, Net=৳${(m.income - m.expense - m.fees).toFixed(2)}`;
    }).join('\n');

    const topMonthCats = Object.entries(monthCategories)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([k, v]) => `${k}: ৳${v.toFixed(2)}`)
      .join(', ');

    const topAllTimeCats = Object.entries(allTimeCategories)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([k, v]) => `${k}: ৳${v.toFixed(2)}`)
      .join(', ');

    // Keep raw transaction list compact to stay within NVIDIA Free API limits
    const txSlice = allTxs.length > 200 ? allTxs.slice(-200) : allTxs;
    const txLines = txSlice.map(t => {
      const d = String(t.date || '').split('T')[0];
      const fee = Number(t.fee) > 0 ? `(f:${t.fee})` : '';
      return `${d}|${t.type}|${t.source || 'Cash'}|৳${t.amount}${fee}|${String(t.description || '').replace(/\s+/g, ' ').trim()}`;
    }).join('\n');

    const formattedContext = [
      `Data Source: ${allTxsRaw.length > 0 ? 'Full Live Supabase Database' : 'Client Context Snapshot'}`,
      `Total Records: ${allTxs.length} transactions, ${allDps.length} DPS entries`,
      `Logged-In User: ${loggedInUser ? JSON.stringify(loggedInUser) : 'Authorized Dashboard User (Pulak Chakma)'}`,
      `Current Month: ${currentYM}`,
      `Pocket Cash Balance: ৳${cashBal.toFixed(2)}`,
      `Total Bank Balance: ৳${bankBal.toFixed(2)}`,
      `Bank Breakdown: ${JSON.stringify(bankBalances)}`,
      `DPS Total: ৳${dpsTotal.toFixed(2)}`,
      `Total Net Worth (Cash + Bank + DPS): ৳${totalNetWorth.toFixed(2)}`,
      `This Month Totals: Income=৳${monthIncome.toFixed(2)}, Expense=৳${monthExpense.toFixed(2)}, Fees=৳${monthFees.toFixed(2)}, Net=৳${(monthIncome - monthExpense - monthFees).toFixed(2)}`,
      `All-Time Totals: Income=৳${totalIncome.toFixed(2)}, Expense=৳${totalExpense.toFixed(2)}, Fees=৳${totalFees.toFixed(2)}`,
      `Monthly Summary (All Time):\n${monthlyLines || 'None'}`,
      `This Month Expense Categories: ${topMonthCats || 'None'}`,
      `All-Time Top Expense Categories: ${topAllTimeCats || 'None'}`,
      `DPS Entries:\n${dpsLines.join('\n') || 'None'}`,
      `Recent Transactions (${txSlice.length} of ${allTxs.length}; totals above include 100% of records):\n${txLines || 'None'}`
    ].join('\n');

    const systemPrompt = `Your name is Lyrinx. You are Pulak Chakma's personal AI bot for his Expense Tracker (currency: BDT / ৳).
When asked who you are, introduce yourself as Lyrinx, Pulak Chakma's personal AI bot.
Answer in the same language the user asks (Bangla or English).
Always use the pre-calculated totals and verified Supabase data below. Never invent numbers.

${formattedContext}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8500);

    let nvidiaRes;
    try {
      nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: question }
          ],
          temperature: 0.1,
          max_tokens: 768
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const rawText = await nvidiaRes.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      return res.status(502).json({
        error: 'NVIDIA API returned an invalid response. Please try again.'
      });
    }

    if (!nvidiaRes.ok) {
      return res.status(nvidiaRes.status).json({
        error: data?.error?.message || 'NVIDIA API request failed.'
      });
    }

    const reply = data?.choices?.[0]?.message?.content || 'No response from AI.';
    return res.status(200).json({ status: 'success', reply });
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).json({
        error: 'Lyrinx took too long to respond (NVIDIA Free API timeout). Please ask a shorter question or try again.'
      });
    }
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
