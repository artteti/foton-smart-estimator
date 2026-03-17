import { useState, useEffect, useRef } from 'react';
import { SendHorizonal, CheckCircle, Bot, User, Hammer } from 'lucide-react';

// ─── Pricing ────────────────────────────────────────────────────────────────

const PRICES = {
  painting: { rate: 40, label: 'Malowanie', emoji: '🖌' },
  flooring: { rate: 60, label: 'Panele / podłoga', emoji: '🪵' },
  tiles:    { rate: 120, label: 'Płytki',    emoji: '🔲' },
} as const;

type ServiceKey = keyof typeof PRICES;

// ─── NLP ─────────────────────────────────────────────────────────────────────

/**
 * Extracts the first number from a string, handling formats like:
 * "25", "25m2", "25m²", "25 metrów", "25,5", "25.5"
 */
function extractNumber(text: string): number | null {
  const match = text.match(/(\d+[.,]?\d*)/);
  if (!match) return null;
  const value = parseFloat(match[1].replace(',', '.'));
  return isNaN(value) ? null : value;
}

/**
 * Detects renovation service from message keywords.
 * Returns the service key or 'painting' as the safe default.
 */
function detectService(lower: string): ServiceKey {
  if (/płytk|kafelek|terakot|gres|łazienk|kuchni/.test(lower)) return 'tiles';
  if (/panel|podłog|parkiet|laminat|deska|floor/.test(lower))   return 'flooring';
  if (/malow|pomalow|farb|ścian|salon|pokój|sypial/.test(lower)) return 'painting';
  return 'painting'; // default assumption
}

interface ProcessResult {
  reply: string;
  total: number | null;
}

/**
 * Core AI brain: parses the user message and builds a full-sentence reply
 * that always ends with [TOTAL: XXX PLN] when a quote can be calculated.
 */
function processMessage(userMessage: string): ProcessResult {
  const lower = userMessage.toLowerCase();
  const area  = extractNumber(userMessage);

  // No number found → ask for area
  if (area === null) {
    return {
      reply: 'Chętnie pomogę! Podaj metraż pomieszczenia, np. **25m2** lub samo **25**.',
      total: null,
    };
  }

  const service = detectService(lower);
  const { rate, label } = PRICES[service];
  const total = Math.round(area * rate);
  const wasDefaulted = service === 'painting' &&
    !/malow|pomalow|farb|ścian|salon|pokój|sypial/.test(lower);

  const intro = wasDefaulted
    ? `Przyjmuję **${area} m²** malowania (usługa domyślna).`
    : `Świetnie! Wyceniam **${label.toLowerCase()}** na powierzchni **${area} m²**.`;

  const reply =
    `${intro}\n\n` +
    `Stawka: **${rate} PLN/m²** × ${area} m² = **${total.toLocaleString('pl-PL')} zł**.\n\n` +
    `Cena obejmuje robociznę i materiały bazowe w standardzie FOTON.\n\n` +
    `[TOTAL: ${total} PLN]`;

  return { reply, total };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseTotalTag(text: string): number | null {
  const match = text.match(/\[TOTAL:\s*([\d.,]+)\s*PLN\]/i);
  if (!match) return null;
  const value = parseFloat(match[1].replace(',', '.'));
  return isNaN(value) ? null : value;
}

/** Renders **bold**, _hint_ and \n → <br/>, strips [TOTAL:...] tag */
function renderMarkdown(text: string): string {
  return text
    .replace(/\[TOTAL:[^\]]+\]/gi, '')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/_(.+?)_/g, '<em class="text-violet-300 not-italic text-xs opacity-75">$1</em>')
    .replace(/\n/g, '<br/>');
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface Message {
  role: 'user' | 'assistant';
  text: string;
}

// ─── Component ───────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  'Malowanie salonu 25m²',
  'Panele w sypialni 18m²',
  'Płytki w łazience 8m²',
];

const GREETING: Message = {
  role: 'assistant',
  text:
    'Cześć! Jestem kalkulatorem remontowym **FOTON**.\n\n' +
    'Wycenię dla Ciebie:\n' +
    '• 🖌 **Malowanie** — 40 PLN/m²\n' +
    '• 🪵 **Panele / podłoga** — 60 PLN/m²\n' +
    '• 🔲 **Płytki** — 120 PLN/m²\n\n' +
    'Napisz np. **„25"** lub **„malowanie 30m²"** — obliczę od razu!',
};

export default function App() {
  const [messages,   setMessages]   = useState<Message[]>([GREETING]);
  const [input,      setInput]      = useState('');
  const [totalPrice, setTotalPrice] = useState<number | null>(null);
  const [isTyping,   setIsTyping]   = useState(false);
  const [approved,   setApproved]   = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // ── Sync totalPrice from latest AI message containing [TOTAL:...] ──────────
  useEffect(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role !== 'assistant') continue;
      const extracted = parseTotalTag(messages[i].text);
      if (extracted !== null) {
        setTotalPrice(extracted);
        return;
      }
    }
  }, [messages]);

  // ── Auto-scroll ────────────────────────────────────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // ── Send ───────────────────────────────────────────────────────────────────
  const send = (text: string = input) => {
    const trimmed = text.trim();
    if (!trimmed || isTyping) return;

    setApproved(false);
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setIsTyping(true);

    setTimeout(() => {
      const { reply } = processMessage(trimmed);
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
      setIsTyping(false);
    }, 1500);
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-6xl flex gap-4 h-[88vh]">

        {/* ══════════════ LEFT — Chat 60% ══════════════ */}
        <div className="flex flex-col w-[60%] bg-slate-900 rounded-2xl shadow-2xl border border-slate-700/50 overflow-hidden">

          {/* Header */}
          <div className="flex items-center gap-3 px-6 py-4 border-b border-slate-700/60 bg-slate-900/80 backdrop-blur shrink-0">
            <div className="w-9 h-9 rounded-full bg-violet-600 flex items-center justify-center shadow-lg">
              <Bot size={18} className="text-white" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">FOTON AI</p>
              <p className="text-xs text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse" />
                {isTyping ? 'Analizuje remont…' : 'Online'}
              </p>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center shadow
                  ${msg.role === 'assistant' ? 'bg-violet-600' : 'bg-slate-600'}`}>
                  {msg.role === 'assistant' ? <Bot size={14} className="text-white" /> : <User size={14} className="text-white" />}
                </div>
                <div
                  className={`max-w-[78%] px-4 py-3 rounded-2xl text-sm leading-relaxed shadow
                    ${msg.role === 'assistant'
                      ? 'bg-slate-800 text-slate-200 rounded-tl-sm'
                      : 'bg-violet-600 text-white rounded-tr-sm'}`}
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.text) }}
                />
              </div>
            ))}

            {/* Typing indicator */}
            {isTyping && (
              <div className="flex gap-3 items-start">
                <div className="w-8 h-8 rounded-full bg-violet-600 flex items-center justify-center shadow flex-shrink-0">
                  <Bot size={14} className="text-white" />
                </div>
                <div className="bg-slate-800 px-4 py-3 rounded-2xl rounded-tl-sm">
                  <p className="text-xs text-violet-400 font-medium animate-pulse mb-2">AI analizuje remont…</p>
                  <div className="flex gap-1">
                    {[0, 150, 300].map((d) => (
                      <span key={d} className="w-2 h-2 rounded-full bg-slate-500 animate-bounce"
                        style={{ animationDelay: `${d}ms` }} />
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Suggestion chips — only while no real conversation yet */}
          {messages.length <= 1 && (
            <div className="px-5 pb-3 flex flex-wrap gap-2 shrink-0">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)}
                  className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 rounded-full px-3 py-1.5 transition-colors">
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Input bar */}
          <div className="px-4 pb-4 pt-2 border-t border-slate-700/60 shrink-0">
            <div className="flex items-end gap-2 bg-slate-800 rounded-xl border border-slate-600 focus-within:border-violet-500 transition-colors px-3 py-2">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKey}
                placeholder="Opisz projekt lub wpisz sam metraż, np. 25…"
                className="flex-1 bg-transparent text-sm text-slate-200 placeholder-slate-500 resize-none outline-none leading-relaxed max-h-28"
              />
              <button
                onClick={() => send()}
                disabled={!input.trim() || isTyping}
                className="w-8 h-8 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors flex-shrink-0 mb-0.5">
                <SendHorizonal size={15} className="text-white" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mt-1.5 text-center">Enter — wyślij · Shift+Enter — nowa linia</p>
          </div>
        </div>

        {/* ══════════════ RIGHT — Budget 40% ══════════════ */}
        <div className="flex flex-col w-[40%] gap-4">

          {/* Budget card */}
          <div className="flex-1 bg-slate-900 rounded-2xl shadow-2xl border border-slate-700/50 p-7 flex flex-col items-center justify-center text-center">

            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4">
              <Hammer size={22} className="text-emerald-400" />
            </div>

            <p className="text-xs uppercase tracking-[0.2em] text-slate-500 font-semibold mb-1">
              Szacowany Budżet
            </p>
            <p className="text-slate-600 text-xs mb-8">Warszawa · FOTON Standard</p>

            {/* Big counter */}
            <div className="relative mb-8 w-full">
              <div className="absolute inset-0 blur-3xl bg-emerald-500/10 rounded-full scale-150 pointer-events-none" />
              <p className={`relative text-6xl font-bold tracking-tight transition-all duration-700
                ${totalPrice !== null ? 'text-emerald-400' : 'text-slate-700'}`}>
                {totalPrice !== null ? totalPrice.toLocaleString('pl-PL') : '—'}
              </p>
              <p className={`relative text-base font-semibold mt-1 transition-colors duration-700
                ${totalPrice !== null ? 'text-emerald-600' : 'text-slate-700'}`}>
                PLN
              </p>
            </div>

            {/* Breakdown */}
            {totalPrice !== null ? (
              <div className="w-full space-y-2 mb-8 text-left">
                <div className="flex justify-between text-xs text-slate-500 border-b border-slate-800 pb-2">
                  <span>Robocizna</span>
                  <span className="text-slate-300">{Math.round(totalPrice * 0.65).toLocaleString('pl-PL')} PLN</span>
                </div>
                <div className="flex justify-between text-xs text-slate-500 border-b border-slate-800 pb-2">
                  <span>Materiały</span>
                  <span className="text-slate-300">{Math.round(totalPrice * 0.35).toLocaleString('pl-PL')} PLN</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-white pt-1">
                  <span>Razem</span>
                  <span className="text-emerald-400">{totalPrice.toLocaleString('pl-PL')} PLN</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600 max-w-[190px] mb-8">
                Opisz projekt w czacie, aby zobaczyć szacunek kosztów
              </p>
            )}

            {/* CTA */}
            <button
              disabled={totalPrice === null || approved}
              onClick={() => setApproved(true)}
              className={`w-full flex items-center justify-center gap-2 py-3.5 rounded-xl font-semibold text-sm transition-all duration-300 shadow-lg
                ${approved
                  ? 'bg-emerald-600 text-white cursor-default'
                  : totalPrice !== null
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-white hover:scale-[1.02] shadow-emerald-900/40'
                    : 'bg-slate-800 text-slate-600 cursor-not-allowed'}`}>
              <CheckCircle size={17} />
              {approved ? 'Wysłano — Dziękujemy!' : 'Zatwierdź i Wyślij'}
            </button>

            {approved && (
              <p className="text-xs text-emerald-500 mt-3 animate-pulse">
                Nasz zespół skontaktuje się z Tobą wkrótce.
              </p>
            )}
          </div>



        </div>
      </div>
    </div>
  );
}
