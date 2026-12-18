// Tony's memory + growth, stored in this browser. The Worker does the thinking.
(function () {
  const KEY = 'tony_state_v1';
  const TRAITS = ['curiosity', 'warmth', 'humor', 'shyness', 'boldness'];
  const STAGES = [['newborn', 0], ['toddler', 30], ['child', 120], ['teen', 400], ['adult', 1000]];

  const fresh = () => ({
    born: Date.now(), xp: 0,
    traits: { curiosity: 50, warmth: 50, humor: 50, shyness: 50, boldness: 50 },
    memories: [], facts: [], history: [],
  });

  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.traits) return s; } catch (e) {}
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  let state = load();
  const stageName = () => [...STAGES].reverse().find(([, min]) => state.xp >= min)[0];
  const ready = () => !!window.TONY_WORKER_URL;

  // Optional long-term memory on the phone's SD card (tony_memory server, see TONY_MEMORY_URL in tony_config.js)
  async function sd(path, body) {
    if (!window.TONY_MEMORY_URL) return null;
    try {
      const r = await fetch(window.TONY_MEMORY_URL + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-tony-token': window.TONY_MEMORY_TOKEN || '' },
        body: JSON.stringify(body),
      });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }

  async function chat(text) {
    try {
      const recalled = ((await sd('/recall', { query: text, k: 4 })) || []).map((m) => String(m.text).slice(0, 200));
      const ctx = { ...state, memories: [...recalled, ...state.memories.slice(-9)].slice(-15) };
      const res = await fetch(window.TONY_WORKER_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: text, state: ctx }),
      });
      if (!res.ok) throw new Error(res.status);
      const r = await res.json();

      state.history.push({ role: 'user', text }, { role: 'tony', text: r.say });
      state.history = state.history.slice(-8);
      if (r.memory) state.memories.push(r.memory);
      if (r.fact) state.facts.push(r.fact);
      state.memories = state.memories.slice(-40);
      state.facts = state.facts.slice(-40);
      for (const t of TRAITS) {
        state.traits[t] = Math.max(0, Math.min(100, state.traits[t] + (r.trait_changes?.[t] || 0)));
      }
      state.xp += 1 + (r.memory ? 1 : 0) + (r.fact ? 1 : 0);
      save();
      sd('/remember', { text: r.memory || ('Friend said "' + text + '" and I said "' + r.say + '"'), kind: 'conversation', importance: r.memory ? 0.6 : 0.3 });
      return { say: r.say, expression: r.expression };
    } catch (e) {
      return { say: '...', expression: 'FOCUS' }; // nothing is saved if the brain failed
    }
  }

  window.TonyBrain = {
    ready, chat, stageName,
    get state() { return state; },
    reset() { state = fresh(); save(); },
  };
})();
