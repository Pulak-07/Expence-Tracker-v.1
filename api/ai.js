/**
 * ============================================================================
 * LYRINX — PULAK CHAKMA'S PERSONAL EXPENSE TRACKER AI (Vercel Serverless API)
 * ============================================================================
 * File: api/ai.js
 * Endpoint: POST /api/ai
 * Required Vercel Environment Variables:
 *   - GROQ_API_KEY         (from console.groq.com)
 *   - GROQ_MODEL           (optional, defaults to openai/gpt-oss-120b)
 *   - SUPABASE_URL         (your Supabase project URL)
 *   - SUPABASE_ANON_KEY    (your Supabase anon/publishable key)
 * ============================================================================
 */

export default async function handler(req, res) {
  // Prevent caching so live balances & AI replies are always fresh
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const question = String(body.question || '').trim();
    const clientContext = body.context || {};
    const loggedInUser = body.user || clientContext.user || null;

    if (!question) {
      return res.status(400).json({ error: 'Question is required.' });
    }

    const groqApiKey = (process.env.GROQ_API_KEY || '').trim();
    if (!groqApiKey) {
      return res.status(500).json({ error: 'GROQ_API_KEY is not configured in Vercel environment variables.' });
    }

    const model = (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim();
    const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const supabaseKey = (process.env.SUPABASE_ANON_KEY || '').trim();

    // Smart detection: only fetch Supabase when the user actually asks about finances
    const isFinanceQuery = /(balance|bal|taka|tk|৳|money|cash|bank|wallet|bkash|nagad|rocket|mfs|asset|assets|dps|expense|spend|spent|income|deposit|cost|fee|budget|summary|report|total|net\s*worth|saving|transaction|history|statement|month|khoroch|khoroc|ay|aay|byay|hisab|joma|baki|koto)/i.test(question);
    const isDetailRequest = /(detail|details|list|all\s+transaction|breakdown|full|history|statement|sob\s+hisab|bistarito|protita)/i.test(question);
    const isCasualChat = !isFinanceQuery;

    // 1. Fetch live data from Supabase (skip entirely for casual chat so replies are instant!)
    let allTxsRaw = [];
    let allDpsRaw = [];
    let allAccountsRaw = [];
    let allCustomAssetsRaw = [];

    if (!isCasualChat && supabaseUrl && supabaseKey) {
      try {
        const sbController = new AbortController();
        const sbTimer = setTimeout(() => sbController.abort(), 3500);

        const headers = {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Range: '0-9999'
        };

        const [txRes, dpsRes, accRes, assetRes] = await Promise.all([
          fetch(`${supabaseUrl}/rest/v1/transactions?select=*&order=date.asc,time.asc`, {
            method: 'GET',
            headers,
            signal: sbController.signal
          }),
          fetch(`${supabaseUrl}/rest/v1/dps?select=*&order=date.asc`, {
            method: 'GET',
            headers,
            signal: sbController.signal
          }),
          fetch(`${supabaseUrl}/rest/v1/bank_accounts?select=*`, {
            method: 'GET',
            headers,
            signal: sbController.signal
          }),
          fetch(`${supabaseUrl}/rest/v1/custom_assets?select=*`, {
            method: 'GET',
            headers,
            signal: sbController.signal
          })
        ]);

        clearTimeout(sbTimer);

        if (txRes.ok) allTxsRaw = (await txRes.json()) || [];
        if (dpsRes.ok) allDpsRaw = (await dpsRes.json()) || [];
        if (accRes.ok) allAccountsRaw = (await accRes.json()) || [];
        if (assetRes.ok) allCustomAssetsRaw = (await assetRes.json()) || [];
      } catch (sbErr) {
        console.warn('Supabase fetch skipped/timed out, falling back to client context:', sbErr.message);
      }
    }

    // Fallback to client snapshot if Supabase wasn't reachable
    const allTxs = Array.isArray(allTxsRaw) && allTxsRaw.length > 0
      ? allTxsRaw
      : (Array.isArray(clientContext.recentTransactions) ? clientContext.recentTransactions : []);
    const allDps = Array.isArray(allDpsRaw) ? allDpsRaw : [];
    const allAccounts = Array.isArray(allAccountsRaw) ? allAccountsRaw : [];
    const allCustomAssets = Array.isArray(allCustomAssetsRaw) ? allCustomAssetsRaw : [];

    // Build lookup map to separate Mobile Wallets (MFS) from Bank Accounts
    const accountTypeMap = {};
    allAccounts.forEach((acc) => {
      if (acc.name) {
        accountTypeMap[String(acc.name).trim().toLowerCase()] =
          acc.account_type === 'mobile_wallet' ? 'mobile_wallet' : 'bank';
      }
    });

    const isMobileWallet = (name = '') => {
      const key = String(name).trim().toLowerCase();
      if (accountTypeMap[key]) return accountTypeMap[key] === 'mobile_wallet';
      return /(bkash|nagad|rocket|upay|mcash|surecash|tap|ok wallet|mfs)/i.test(key);
    };

    // 2. Pre-calculate exact balances & summaries on the server
    let cashBal = 0;
    let bankBal = 0;
    let mobileBal = 0;
    const bankBalances = {};
    const mobileBalances = {};

    let totalIncome = 0;
    let totalExpense = 0;
    let totalFees = 0;

    // Current month in Asia/Dhaka (UTC+6)
    const nowDhaka = new Date(Date.now() + 6 * 60 * 60 * 1000);
    const currentYM = nowDhaka.toISOString().slice(0, 7);

    let monthIncome = 0;
    let monthExpense = 0;
    let monthFees = 0;

    const monthlySummary = {};
    const monthCategoryTotals = {};
    const allTimeCategoryTotals = {};

    allTxs.forEach((t) => {
      const amt = Number(t.amount) || 0;
      const fee = Number(t.fee) || 0;
      const src = String(t.source || 'Cash').trim();
      const tgt = String(t.target_source || t.targetSource || '').trim();
      const dateStr = String(t.date || '').split('T')[0];
      const ym = dateStr.slice(0, 7) || 'unknown';
      const desc = String(t.description || 'General').trim();
      const rawCat = String(t.category || '').trim();
      const cat = (rawCat || desc).toLowerCase();

      const applyDelta = (accountName, delta) => {
        if (accountName.toLowerCase() === 'cash') {
          cashBal += delta;
        } else if (isMobileWallet(accountName)) {
          mobileBal += delta;
          mobileBalances[accountName] = (mobileBalances[accountName] || 0) + delta;
        } else {
          bankBal += delta;
          bankBalances[accountName] = (bankBalances[accountName] || 0) + delta;
        }
      };

      if (!monthlySummary[ym]) {
        monthlySummary[ym] = { income: 0, expense: 0, fees: 0 };
      }

      if (t.type === 'Expense') {
        applyDelta(src, -amt);
        totalExpense += amt;
        monthlySummary[ym].expense += amt;
        allTimeCategoryTotals[cat] = (allTimeCategoryTotals[cat] || 0) + amt;
        if (dateStr.startsWith(currentYM)) {
          monthExpense += amt;
          monthCategoryTotals[cat] = (monthCategoryTotals[cat] || 0) + amt;
        }
      } else if (t.type === 'Deposit') {
        applyDelta(src, amt);
        totalIncome += amt;
        monthlySummary[ym].income += amt;
        if (dateStr.startsWith(currentYM)) {
          monthIncome += amt;
        }
      } else if (t.type === 'Adjustment') {
        const isDec =
          t.adjustment_direction === 'decrease' ||
          t.adjustment_direction === 'subtract' ||
          desc.startsWith('[-]');
        const delta = isDec ? -Math.abs(amt) : Math.abs(amt);
        applyDelta(src, delta);
      } else if (t.type === 'Bank_to_Current') {
        cashBal += amt;
        applyDelta(src, -(amt + fee));
        totalFees += fee;
        monthlySummary[ym].fees += fee;
        if (dateStr.startsWith(currentYM)) monthFees += fee;
      } else if (t.type === 'Cash_to_Bank') {
        cashBal -= amt + fee;
        applyDelta(tgt || src, amt);
        totalFees += fee;
        monthlySummary[ym].fees += fee;
        if (dateStr.startsWith(currentYM)) monthFees += fee;
      } else if (t.type === 'Bank_to_Bank' || t.type === 'Transfer') {
        const dest = tgt || String(t.destination || '').trim() || 'BANK';
        applyDelta(src, -(amt + fee));
        applyDelta(dest, amt);
        totalFees += fee;
        monthlySummary[ym].fees += fee;
        if (dateStr.startsWith(currentYM)) monthFees += fee;
      }
    });

    let dpsTotal = 0;
    const dpsLines = allDps.map((d) => {
      const amt = Number(d.amount) || 0;
      dpsTotal += amt;
      return `${String(d.date || '').split('T')[0]}|${d.bank || 'Bank'}|৳${amt}|Inst:${d.installment_no || d.installmentNo || ''}`;
    });

    let customAssetsTotal = 0;
    const customAssetLines = allCustomAssets.map((a) => {
      const amt = Number(a.amount) || 0;
      customAssetsTotal += amt;
      return `${a.label || 'Asset'} (${a.asset_type || 'Other'}): ৳${amt.toFixed(2)}`;
    });

    const totalNetWorth = cashBal + mobileBal + bankBal + dpsTotal + customAssetsTotal;

    const monthlyLines = Object.keys(monthlySummary)
      .sort()
      .map((ym) => {
        const m = monthlySummary[ym];
        return `${ym}: In=৳${m.income.toFixed(2)}, Out=৳${m.expense.toFixed(2)}, Fee=৳${m.fees.toFixed(2)}, Net=৳${(m.income - m.expense - m.fees).toFixed(2)}`;
      })
      .join('\n');

    const topMonthCats = Object.entries(monthCategoryTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([k, v]) => `${k}: ৳${v.toFixed(2)}`)
      .join(', ');

    const topAllTimeCats = Object.entries(allTimeCategoryTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([k, v]) => `${k}: ৳${v.toFixed(2)}`)
      .join(', ');

    // Keep raw transaction list compact (last 50) so responses stay fast without timing out
    const txSlice = isCasualChat
      ? []
      : (allTxs.length > 50 ? allTxs.slice(-50) : allTxs);

    const txLines = txSlice
      .map((t) => {
        const d = String(t.date || '').split('T')[0];
        const fee = Number(t.fee) > 0 ? `(f:${t.fee})` : '';
        const cat = String(t.category || '').trim();
        const catTag = cat ? `[${cat}]` : '';
        const desc = String(t.description || '').replace(/\s+/g, ' ').trim();
        return `${d}|${t.type}|${t.source || 'Cash'}|৳${t.amount}${fee}|${catTag}${desc}`;
      })
      .join('\n');

    const formattedContext = isCasualChat
      ? `Logged-In User: ${loggedInUser ? JSON.stringify(loggedInUser) : 'Pulak Chakma'}`
      : [
          `Data Source: ${allTxsRaw.length > 0 ? 'Full Live Supabase Database' : 'Client Context Snapshot'}`,
          `Total Records: ${allTxs.length} transactions, ${allDps.length} DPS entries, ${allCustomAssets.length} custom assets`,
          `Logged-In User: ${loggedInUser ? JSON.stringify(loggedInUser) : 'Authorized Dashboard User (Pulak Chakma)'}`,
          `Current Month: ${currentYM}`,
          `Pocket Cash Balance: ৳${cashBal.toFixed(2)}`,
          `Total Mobile Wallet (MFS) Balance: ৳${mobileBal.toFixed(2)}`,
          `Mobile Wallet Breakdown: ${JSON.stringify(mobileBalances)}`,
          `Total Bank Account Balance: ৳${bankBal.toFixed(2)}`,
          `Bank Breakdown: ${JSON.stringify(bankBalances)}`,
          `DPS Total: ৳${dpsTotal.toFixed(2)}`,
          `Custom Assets Total: ৳${customAssetsTotal.toFixed(2)}`,
          `Custom Assets Breakdown: ${customAssetLines.join(', ') || 'None'}`,
          `Total Net Worth / Grand Total Assets (Cash + MFS + Bank + DPS + Custom Assets): ৳${totalNetWorth.toFixed(2)}`,
          `This Month Totals: Income=৳${monthIncome.toFixed(2)}, Expense=৳${monthExpense.toFixed(2)}, Fees=৳${monthFees.toFixed(2)}, Net=৳${(monthIncome - monthExpense - monthFees).toFixed(2)}`,
          `All-Time Totals: Income=৳${totalIncome.toFixed(2)}, Expense=৳${totalExpense.toFixed(2)}, Fees=৳${totalFees.toFixed(2)}`,
          `Monthly Summary (All Time):\n${monthlyLines || 'None'}`,
          `This Month Expense Categories: ${topMonthCats || 'None'}`,
          `All-Time Top Expense Categories: ${topAllTimeCats || 'None'}`,
          `DPS Entries:\n${dpsLines.join('\n') || 'None'}`,
          ...(isDetailRequest
            ? [`Recent Transactions (${txSlice.length} of ${allTxs.length}; totals above include 100% of records):\n${txLines || 'None'}`]
            : [])
        ].join('\n');

    const systemPrompt = isCasualChat
      ? `Your name is Lyrinx. You are Pulak Chakma's chill, friendly, human-like personal AI buddy.
Talk casually and naturally—like a close friend hanging out. Keep replies short, warm, and engaging (light emojis are totally fine).
Do NOT mention financial numbers or balances unless the user specifically asks about them.
Match the user's language (Bangla, Banglish, or English).
${formattedContext}`
      : `Your name is Lyrinx. You are Pulak Chakma's chill, smart personal AI buddy for his Expense Tracker (currency: BDT / ৳).
Match the user's language (Bangla, Banglish, or English). Keep your tone relaxed, friendly, and human—never robotic.

RESPONSE RULES:
- When asked for "balance", "summary", or general money status: DO NOT dump full transaction lists or bank-by-bank breakdowns unless asked. Give ONLY a clean, short summary (key numbers only).
- Always end a summary or balance reply with 1 short, chill, practical suggestion or tip based on the numbers (e.g., saving tip, spending heads-up, or next check-in).
- Only provide detailed breakdowns or transaction lists if the user specifically asks for "details", "list", "breakdown", or "history".
- Use ONLY the verified financial data below.

${formattedContext}`;

    // 3. Call Groq API with a strict AbortController timeout (Groq usually replies in <1s)
    const aiController = new AbortController();
    const aiTimer = setTimeout(() => aiController.abort(), 8500);

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqApiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: question }
          ],
          temperature: isCasualChat ? 0.75 : 0.35,
          max_tokens: isCasualChat ? 200 : (isDetailRequest ? 1024 : 400)
        }),
        signal: aiController.signal
      });

      clearTimeout(aiTimer);

      const rawText = await response.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        return res.status(502).json({
          error: `Groq API returned invalid response (HTTP ${response.status}).`
        });
      }

      if (!response.ok) {
        return res.status(response.status).json({
          error: data.error?.message || `Groq API Error (HTTP ${response.status}).`
        });
      }

      const reply = data.choices?.[0]?.message?.content;
      if (!reply) {
        return res.status(502).json({ error: 'Lyrinx received an empty response from Groq API.' });
      }

      return res.status(200).json({ reply });
    } catch (aiErr) {
      clearTimeout(aiTimer);
      if (aiErr.name === 'AbortError') {
        return res.status(504).json({
          error: 'Lyrinx took too long to respond (Groq API timeout). Please try again.'
        });
      }
      throw aiErr;
    }
  } catch (err) {
    console.error('Lyrinx /api/ai error:', err);
    return res.status(500).json({
      error: `Lyrinx server error: ${err.message || 'Unknown error'}`
    });
  }
}
