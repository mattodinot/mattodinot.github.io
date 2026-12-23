// Voix : synthèse vocale chinoise de l'appareil, reconnaissance vocale quand elle existe, sinon enregistrement à réécouter.
const Voice = (() => {
  const syn = window.speechSynthesis; let voices = [], tts = null, broken = false, seq = 0;
  const load = () => { voices = (syn?.getVoices() ?? []).filter(v => /^(zh|cmn)[-_]?(Hans[-_])?(CN)?$/i.test(v.lang) || /zh[-_]CN/i.test(v.lang)); };
  if (syn) { load(); syn.addEventListener?.('voiceschanged', load); }
  const best = () => voices.find(v => /premium|enhanced|améliorée/i.test(v.name)) || voices.find(v => /ting|google|xiaoxiao/i.test(v.name)) || voices[0];
  function say(text, rate = .85) {
    const id = ++seq;
    if (!voices.length) load();
    if (tts && !voices.length) return tts.speak(text, { language: 'zh-CN', rate: Math.max(.7, rate) }).then(() => true, () => false);
    if (!syn) return Promise.resolve(false);
    syn.cancel();
    return new Promise(ok => {
      const u = new SpeechSynthesisUtterance(text), v = best(); u.lang = 'zh-CN'; if (v) u.voice = v; u.rate = rate;
      const t = setTimeout(() => ok(false), 3000 + text.length * 700);
      u.onend = () => { clearTimeout(t); ok(id === seq); }; u.onerror = () => { clearTimeout(t); ok(false); };
      Voice.last = u; syn.speak(u);
    });
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Écoute une phrase ; renvoie les propositions, ou lance une erreur dont le code dit pourquoi.
  function listen(live) {
    let r; const p = new Promise((ok, no) => {
      r = new SR(); r.lang = 'zh-CN'; r.interimResults = true; r.maxAlternatives = 3; let last = [], err;
      const t = setTimeout(() => r.stop(), 12000);
      r.onresult = e => { const x = e.results[e.results.length - 1]; last = [...x].map(a => a.transcript); live?.(last[0]); };
      r.onerror = e => { err = e.error; }; r.onend = () => { clearTimeout(t); if (last.length) ok(last); else { if (err && !['no-speech', 'aborted'].includes(err)) broken = true; no(new Error(err || 'no-speech')); } };
      try { syn?.cancel(); r.start(); } catch (e) { clearTimeout(t); broken = true; no(e); }
    });
    return { p, stop: () => { try { r.stop(); } catch { } } };
  }
  async function record() {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true }), m = new MediaRecorder(s), parts = [];
    m.ondataavailable = e => parts.push(e.data);
    const p = new Promise(ok => { m.onstop = () => { s.getTracks().forEach(t => t.stop()); ok(new Blob(parts, { type: m.mimeType })); }; });
    syn?.cancel(); m.start(); const t = setTimeout(() => m.state === 'recording' && m.stop(), 12000);
    return { p, stop: () => { clearTimeout(t); m.state === 'recording' && m.stop(); } };
  }
  return { say, listen, record, stop: () => { syn?.cancel(); tts?.stop(); }, useTts: t => { tts = t; }, get canListen() { return !!SR && !broken; }, get canRecord() { return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder); }, get hasVoice() { return !!voices.length || !!tts; } };
})();
