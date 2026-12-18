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

  try {
    const { question, context } = req.body || {};
    if (!question || typeof question !== 'string') {
      return res.status(400).json({ error: 'Question is required.' });
    }

    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-bolt-e4b';

    const systemPrompt = `Your name is Lyrinx. You are Pulak Chakma's personal AI bot for his Expense Tracker (currency: BDT / ৳).
When asked who you are, introduce yourself as Lyrinx, Pulak Chakma's personal AI bot.
Answer in the same language the user asks (Bangla or English).
Strictly base calculations and answers on the provided financial snapshot and recent transactions.
Do not invent numbers.

Current Financial Context:
${typeof context === 'string' ? context : JSON.stringify(context || {}, null, 2)}`;

    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: question }
        ],
        temperature: 0.2,
        max_tokens: 512
      })
    });

    const data = await nvidiaRes.json();

    if (!nvidiaRes.ok) {
      return res.status(nvidiaRes.status).json({
        error: data?.error?.message || 'NVIDIA API request failed.'
      });
    }

    const reply = data?.choices?.[0]?.message?.content || 'No response from AI.';
    return res.status(200).json({ status: 'success', reply });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
