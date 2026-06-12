// ============================================================
// APP — English Learning App (Chinese → English)
// ============================================================
const EBBINGHAUS = [1, 2, 4, 7, 15, 30]; // days between reviews

function migrateLearned() {
  const raw = JSON.parse(localStorage.getItem("en_learned") || "[]");
  // If it's an array of strings (old format), convert to objects
  if (raw.length > 0 && typeof raw[0] === "string") {
    const now = new Date().toISOString();
    const migrated = raw.map(en => ({
      en, stage: 0,
      learnedAt: now,
      lastReview: now,
      nextReview: new Date(Date.now() + 86400000).toISOString(),
    }));
    localStorage.setItem("en_learned", JSON.stringify(migrated));
    return migrated;
  }
  return raw;
}

const S = {
  vocabulary: JSON.parse(localStorage.getItem("en_vocab2") || "[]"),
  history: JSON.parse(localStorage.getItem("en_history2") || "[]"),
  quizCorrect: 0,
  sentences: [], idx: 0, total: 0, correct: 0,
  // Learned sentences with Ebbinghaus review data
  learned: migrateLearned(),
  // Daily mode
  dailySentences: [],
  dailyIdx: 0, dailyTotal: 0, dailyCorrect: 0,
  dailyDate: "",
  // Review mode
  reviewSentences: [],
  reviewIdx: 0, reviewTotal: 0, reviewCorrect: 0,
};

function switchMode(mode, btn) {
  document.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
  btn.classList.add("active");
  document.getElementById("panel-" + mode).classList.add("active");
  if (mode === "vocab") { renderVocab(); renderHistory(); }
  if (mode === "daily") { startDailyStudy(); }
  if (mode === "review") { startReview(); }
}

function updateReviewBadge() {
  const due = getDueReviews().length;
  const badge = document.getElementById("reviewBadge");
  if (badge) {
    badge.textContent = due > 0 ? due : "";
    badge.style.display = due > 0 ? "inline" : "none";
  }
}

function switchTab(tab, btn) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach(t => t.classList.remove("active"));
  btn.classList.add("active");
  document.getElementById("tab-" + tab).classList.add("active");
}

function initTopics() {
  document.getElementById("topicGrid").innerHTML = Object.entries(TOPICS).map(([k, t]) =>
    `<button class="topic-btn" onclick="startQuiz('${k}')"><span class="topic-icon">${t.icon}</span><span class="topic-name">${t.name}</span><span class="topic-count">${t.sentences.length} 句</span></button>`
  ).join("");
}

function startQuiz(key) {
  const topic = TOPICS[key];
  S.sentences = topic.sentences.map(s => ({ zh: s.zh, en: s.en, hints: s.hints, answered: false, correct: false }));
  for (let i = S.sentences.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [S.sentences[i], S.sentences[j]] = [S.sentences[j], S.sentences[i]]; }
  S.idx = 0; S.correct = 0; S.total = S.sentences.length;
  document.getElementById("quizSetup").style.display = "none";
  document.getElementById("quizResult").style.display = "none";
  document.getElementById("quizActive").style.display = "block";
  document.getElementById("topicBadge").textContent = topic.icon + " " + topic.name;
  document.removeEventListener("keydown", quizKeyHandler);
  document.addEventListener("keydown", quizKeyHandler);
  showSentence();
}

function quizKeyHandler(e) {
  if (e.key !== "Enter") return;
  const active = document.activeElement;
  if (!active || !active.classList.contains("word-input")) return;
  e.preventDefault();
  const inputs = document.querySelectorAll(".word-input");
  const idx = Array.from(inputs).indexOf(active);
  if (idx < inputs.length - 1) {
    for (let i = idx + 1; i < inputs.length; i++) {
      if (!inputs[i].value.trim() || inputs[i].classList.contains("wrong")) { inputs[i].focus(); return; }
    }
    inputs[idx + 1].focus();
  } else { checkWords(); }
}

function showSentence() {
  if (S.idx >= S.sentences.length) { finishQuiz(); return; }
  const s = S.sentences[S.idx];
  s.answered = false; s.correct = false;
  document.getElementById("breakdownSection").style.display = "none";
  document.getElementById("hintChips").style.display = "none";
  document.getElementById("chineseHint").textContent = "\u{1F4A1} 点击“提示”查看单词含义";
  document.getElementById("chinesePrompt").textContent = s.zh;
  document.getElementById("progressFill").style.width = (S.idx / S.total * 100) + "%";
  document.getElementById("progressText").textContent = S.correct + "/" + S.total;
  document.getElementById("quizStatus").textContent = "";
  const words = s.en.split(/\s+/);
  document.getElementById("wordInputRow").innerHTML = words.map((w, i) => {
    const expected = w.replace(/[^a-zA-Z']/g, "");
    const clean = expected.toLowerCase();
    const zh = s.hints[clean] || s.hints[expected] || EN_DICT[clean] || guessWordEN(clean) || "";
    return `<div class="word-input-box"><input type="text" class="word-input" id="wi_${i}" data-expected="${expected}" data-idx="${i}" autocomplete="off" spellcheck="false" maxlength="${Math.max(w.length + 4, 12)}" style="width:${Math.max(65, w.length * 12 + 20)}px"><span class="word-index">${i + 1}</span><span class="word-hint" id="hint_${i}" data-zh="${zh}" data-en="${expected}"></span><span class="word-bottom-row"><span class="hint-trigger" id="trig_${i}" onclick="toggleWordHint(${i})">\u{1F4A1}</span><span class="speak-trigger" id="spk_${i}" onclick="speakWord('${expected}')">\u{1F50A}</span></span></div>`;
  }).join("");
  setTimeout(() => { const f = document.querySelector(".word-input"); if (f) f.focus(); }, 100);
}

function toggleWordHint(idx) {
  const h = document.getElementById("hint_" + idx);
  if (!h) return;

  // Hide all other hints first
  document.querySelectorAll(".word-hint").forEach(el => { el.classList.remove("show", "show-en"); el.textContent = ""; });
  document.querySelectorAll(".hint-trigger").forEach(el => el.classList.remove("active"));

  // Cycle: hidden → Chinese → English → hidden
  const state = h.dataset.state || "0";
  if (state === "0") {
    // Show Chinese
    h.classList.add("show");
    h.textContent = h.dataset.zh || "?";
    h.dataset.state = "1";
    document.getElementById("trig_" + idx)?.classList.add("active");
  } else if (state === "1") {
    // Show English
    h.classList.remove("show");
    h.classList.add("show-en");
    h.textContent = h.dataset.en || "?";
    h.dataset.state = "2";
  } else {
    // Hide
    h.dataset.state = "0";
  }
}

// Don't hide hints on focus — stay visible until clicked again

function checkWords() {
  const s = S.sentences[S.idx];
  if (s.answered && s.correct) { nextSentence(); return; }
  const inputs = document.querySelectorAll(".word-input");
  const expected = s.en.split(/\s+/);
  let allOk = true, wrong = 0;
  inputs.forEach((inp, i) => {
    inp.classList.remove("correct", "wrong");
    if (inp.value.trim().toLowerCase() === expected[i].replace(/[^\w']/g, "").toLowerCase()) { inp.classList.add("correct"); }
    else { inp.classList.add("wrong"); wrong++; allOk = false; }
  });
  const st = document.getElementById("quizStatus");
  if (allOk) {
    const wasFirstTry = !s.answered;
    s.answered = true; s.correct = true; S.correct++;
    if (wasFirstTry) markLearned(s.en);
    document.getElementById("scoreCount").textContent = S.correct;
    Object.keys(s.hints).forEach(w => saveVocabWord(w, s.hints[w]));
    st.innerHTML = '<span style="color:var(--success);font-weight:600;">\u{1F389} 全部正确！</span>';
    inputs.forEach(inp => inp.disabled = true);
    renderWordBreakdown(s.en);
    setTimeout(nextSentence, 2000);
  } else {
    st.innerHTML = `<span style="color:var(--error);">⚠️ 还有 <strong>${wrong}</strong> 个不对，修改红色标记的单词</span>`;
    for (const inp of inputs) { if (inp.classList.contains("wrong")) { inp.focus(); break; } }
  }
  document.getElementById("progressText").textContent = S.correct + "/" + S.total;
}

function showWordHints() {
  const s = S.sentences[S.idx]; if (!s) return;
  const chips = document.getElementById("hintChips");
  const el = document.getElementById("chineseHint");
  if (chips.style.display === "flex") { chips.style.display = "none"; el.textContent = "\u{1F4A1} 点击“提示”查看单词含义"; return; }
  chips.innerHTML = Object.entries(s.hints).map(([w, m]) => `<span class="hint-chip"><span class="chip-word">${w}</span><span class="chip-arrow">→</span><span class="chip-zh">${m}</span></span>`).join("");
  chips.style.display = "flex";
  el.textContent = "\u{1F4A1} 点击“提示”可收起";
}

function revealAnswer() {
  const s = S.sentences[S.idx]; if (!s) return;
  const inputs = document.querySelectorAll(".word-input");
  const expected = s.en.split(/\s+/);
  inputs.forEach((inp, i) => { const ex = expected[i].replace(/[^\w']/g, ""); if (!inp.classList.contains("correct")) { inp.value = ex; inp.classList.remove("wrong"); inp.classList.add("correct"); } });
  if (!s.answered) { s.answered = true; s.correct = true; S.correct++; document.getElementById("scoreCount").textContent = S.correct; }
  Object.keys(s.hints).forEach(w => saveVocabWord(w, s.hints[w]));
  document.getElementById("quizStatus").innerHTML = '<span style="color:var(--text2);">\u{1F441} 已显示答案</span>';
  document.getElementById("progressText").textContent = S.correct + "/" + S.total;
  renderWordBreakdown(s.en);
  setTimeout(nextSentence, 2200);
}

function nextSentence() { S.idx++; showSentence(); }
function skipSentence() {
  const s = S.sentences[S.idx]; if (!s.answered) { const inputs = document.querySelectorAll(".word-input"); const expected = s.en.split(/\s+/); inputs.forEach((inp, i) => { inp.value = expected[i].replace(/[^\w']/g, ""); inp.classList.remove("wrong"); }); s.answered = true; s.correct = false; }
  nextSentence();
}

function finishQuiz() {
  document.getElementById("quizActive").style.display = "none";
  document.getElementById("quizResult").style.display = "block";
  const pct = S.total > 0 ? Math.round(S.correct / S.total * 100) : 0;
  document.getElementById("finalScore").textContent = pct + "%";
  document.getElementById("finalDetail").textContent = "答对 " + S.correct + " / " + S.total + " 题";
  const labels = ["\u{1F4D6} 多多练习！", "\u{1F4AA} 再接再厉！", "\u{1F44F} 很棒！", "\u{1F3C6} 完美通关！"];
  document.getElementById("finalLabel").textContent = labels[pct >= 100 ? 3 : pct >= 80 ? 2 : pct >= 60 ? 1 : 0];
}

function restartQuiz() {
  S.idx = 0; S.correct = 0;
  S.sentences.forEach(s => { s.answered = false; s.correct = false; });
  for (let i = S.sentences.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [S.sentences[i], S.sentences[j]] = [S.sentences[j], S.sentences[i]]; }
  document.getElementById("quizResult").style.display = "none";
  document.getElementById("quizActive").style.display = "block";
  showSentence();
}

function endQuiz() {
  document.removeEventListener("keydown", quizKeyHandler);
  document.getElementById("quizActive").style.display = "none";
  document.getElementById("quizResult").style.display = "none";
  document.getElementById("quizSetup").style.display = "block";
}

function saveVocabWord(word, meaning) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (S.vocabulary.some(v => v.word === w)) return;
  S.vocabulary.push({ word: w, meaning: meaning || "", addedAt: new Date().toISOString() });
  localStorage.setItem("en_vocab2", JSON.stringify(S.vocabulary));
  document.getElementById("vocabCount").textContent = S.vocabulary.length;
}

// ============================================================
// DICTIONARY (for word breakdown & free translate)
// ============================================================
const EN_DICT = {
  "the":"这","a":"一个","an":"一个","is":"是","am":"是","are":"是","was":"是过去","were":"是过去",
  "be":"是","been":"曾经","i":"我","you":"你","he":"他","she":"她","it":"它","we":"我们","they":"他们",
  "my":"我的","your":"你的","his":"他的","her":"她的","our":"我们的","their":"他们的",
  "this":"这个","that":"那个","and":"和","or":"或者","but":"但是","so":"所以","because":"因为",
  "if":"如果","in":"在里","on":"在上","at":"在","to":"到","for":"为了","with":"和","from":"从",
  "of":"的","about":"关于","can":"能","will":"将","would":"会","should":"应该","must":"必须",
  "like":"喜欢","love":"爱","have":"有","do":"做","go":"去","come":"来","say":"说","tell":"告诉",
  "know":"知道","think":"想","want":"想要","need":"需要","help":"帮助","work":"工作","play":"玩",
  "eat":"吃","drink":"喝","sleep":"睡觉","read":"阅读","write":"写","see":"看见","look":"看",
  "watch":"观看","hear":"听见","listen":"听","run":"跑","walk":"走","sit":"坐","stand":"站",
  "good":"好的","bad":"坏的","big":"大的","small":"小的","new":"新的","old":"旧的","long":"长的",
  "short":"短的","hot":"热的","cold":"冷的","happy":"开心","sad":"难过","tired":"累",
  "hungry":"饿","beautiful":"美丽","friend":"朋友","family":"家庭","home":"家","school":"学校",
  "book":"书","word":"单词","sentence":"句子","time":"时间","day":"天","night":"晚上",
  "morning":"早上","today":"今天","tomorrow":"明天","yesterday":"昨天","weather":"天气",
  "food":"食物","water":"水","money":"钱","hello":"你好","hi":"嗨","thanks":"谢谢",
  "please":"请","sorry":"对不起","welcome":"欢迎","yes":"是的","no":"不","ok":"好的",
  "not":"不","never":"永不","always":"总是","often":"经常","sometimes":"有时","usually":"通常",
  "s":"","o'clock":"点钟","every":"每个","much":"许多","many":"许多","some":"一些","any":"任何",
  "all":"所有","more":"更多","most":"最多","few":"很少","enough":"足够","right":"对","wrong":"错",
  "first":"第一","last":"最后","next":"下一个","person":"人","people":"人们","man":"男人",
  "woman":"女人","child":"孩子","teacher":"老师","student":"学生","doctor":"医生",
  "car":"车","bus":"公交","train":"火车","plane":"飞机","city":"城市","country":"国家",
  "world":"世界","place":"地方","name":"名字","number":"数字","question":"问题",
  "thing":"事情","part":"部分","kind":"种类","way":"方式","life":"生活","death":"死亡",
  "start":"开始","finish":"完成","stop":"停止","open":"打开","close":"关闭","turn":"转动",
  "up":"向上","down":"向下","out":"外面","off":"离开","away":"离开","back":"回来",
  "here":"这里","there":"那里","where":"哪里","why":"为什么","how":"如何","what":"什么",
  "o'clock":"点钟",
};

function renderWordBreakdown(sentence) {
  const sec = document.getElementById("breakdownSection");
  const grid = document.getElementById("breakdownGrid");
  sec.style.display = "block";
  grid.innerHTML = sentence.split(/\s+/).map(w => {
    const c = w.replace(/[^a-zA-Z']/g, "").toLowerCase();
    const m = EN_DICT[c] || guessWordEN(c) || "?";
    const saved = S.vocabulary.some(v => v.word === c);
    return `<div class="breakdown-word" onclick="addFreeVocab('${c}','${(m||"?").replace(/'/g,"\\'")}')"><div class="bw-en">${w}</div><div class="bw-zh">${m}</div>${saved ? '<div class="bw-saved">⭐</div>' : ""}</div>`;
  }).join("");
  sec.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function guessWordEN(w) {
  if (w.endsWith("ing")) return "正在...";
  if (w.endsWith("ed")) return "...了";
  if (w.endsWith("ly")) return "...地";
  if (w.endsWith("tion") || w.endsWith("sion")) return "...名词";
  if (w.endsWith("ment")) return "...名词";
  if (w.endsWith("ness")) return "...性";
  if (w.endsWith("able") || w.endsWith("ible")) return "可...的";
  if (w.endsWith("ful")) return "充满...的";
  if (w.endsWith("less")) return "没有...的";
  if (w.endsWith("er") && w.length > 4) return "...者";
  if (w.endsWith("ive")) return "...的";
  return "?";
}

// ============================================================
// FREE TRANSLATE
// ============================================================
function freeTranslate() {
  const input = document.getElementById("freeInput").value.trim();
  if (!input) { showToast("请输入中文"); return; }
  const result = simpleTranslate(input);
  const words = result.split(/\s+/).filter(w => w.length > 0);
  const chips = words.map(w => {
    const c = w.toLowerCase().replace(/[^a-zA-Z']/g, "");
    const m = EN_DICT[c] || guessWordEN(c) || "?";
    return `<div class="breakdown-word" onclick="addFreeVocab('${c}','${m.replace(/'/g,"\\'")}')"><div class="bw-en">${w}</div><div class="bw-zh">${m}</div></div>`;
  }).join("");
  document.getElementById("freeResults").innerHTML =
    `<div class="result-card"><div class="label">\u{1F4D6} 中文</div><div class="zh-text">${input}</div></div>` +
    `<div class="result-card"><div class="label">\u{1F30D} English</div><div class="en-text">${result}</div>` +
    `<div style="display:flex;gap:6px;margin-top:10px"><button class="btn btn-secondary btn-sm" onclick="speakText('${result.replace(/'/g,"\\'")}')">\u{1F50A} 朗读</button><button class="btn btn-secondary btn-sm" onclick="copyText('${result.replace(/'/g,"\\'")}')">\u{1F4CB} 复制</button></div></div>` +
    `<div class="result-card"><div class="label">\u{1F524} 单词拆分（点击收藏）</div><div class="breakdown-grid" style="margin-top:6px">${chips}</div></div>`;
  const hist = JSON.parse(localStorage.getItem("en_history2") || "[]");
  hist.unshift({ zh: input, en: result, time: new Date().toISOString() });
  if (hist.length > 50) hist.length = 50;
  localStorage.setItem("en_history2", JSON.stringify(hist));
  S.history = hist;
  document.getElementById("freeResults").scrollIntoView({ behavior: "smooth", block: "start" });
}

function addFreeVocab(word, meaning) {
  if (S.vocabulary.some(v => v.word === word)) { showToast("已在生词本"); return; }
  S.vocabulary.push({ word, meaning: meaning || "", addedAt: new Date().toISOString() });
  localStorage.setItem("en_vocab2", JSON.stringify(S.vocabulary));
  document.getElementById("vocabCount").textContent = S.vocabulary.length;
  showToast("已加入生词本");
}

function copyText(text) { navigator.clipboard.writeText(text).then(() => showToast("已复制")); }

function simpleTranslate(t) {
  t = t.trim();
  const patterns = [
    [/我喜欢(.*)/, (m) => "I like " + sEN(m[1])], [/我爱(.*)/, (m) => "I love " + sEN(m[1])],
    [/我想要(.*)/, (m) => "I want " + sEN(m[1])], [/我需要(.*)/, (m) => "I need " + sEN(m[1])],
    [/我(?:可以|能)(.*)/, (m) => "I can " + sEN(m[1])], [/我会(.*)/, (m) => "I will " + sEN(m[1])],
    [/我是(.*)/, (m) => "I am " + sEN(m[1])], [/你是(.*)/, (m) => "You are " + sEN(m[1])],
    [/他是(.*)/, (m) => "He is " + sEN(m[1])], [/她是(.*)/, (m) => "She is " + sEN(m[1])],
    [/这是什么/, () => "What is this?"], [/那是什么/, () => "What is that?"],
    [/你在哪里/, () => "Where are you?"], [/你好吗/, () => "How are you?"],
    [/谢谢你/, () => "Thank you"], [/对不起/, () => "I am sorry"],
    [/这是一个(.*)/, (m) => "This is a " + sEN(m[1])], [/那是(.*)/, (m) => "That is " + sEN(m[1])],
    [/再见/, () => "Goodbye"], [/你好/, () => "Hello"],
  ];
  for (const [re, fn] of patterns) { const m = t.match(re); if (m) return fn(m); }
  const d = {"我":"I ","你":"you ","他":"he ","她":"she ","我们":"we ","他们":"they ","是":"is ","在":"in ","和":"and ","有":"have ","要":"want ","去":"go ","来":"come ","吃":"eat ","喝":"drink ","看":"see ","说":"say ","听":"listen ","知道":"know ","想":"want ","能":"can ","会":"will ","喜欢":"like ","爱":"love ","好":"good ","大":"big ","小":"small ","新":"new ","旧":"old ","今天":"today ","明天":"tomorrow ","早上":"morning ","下午":"afternoon ","晚上":"evening ","人":"person ","家":"home ","朋友":"friend ","书":"book ","学校":"school ","车":"car ","水":"water ","钱":"money ","时间":"time ","名字":"name ","什么":"what ","哪里":"where ","怎么":"how ","多少":"how many ","很":"very ","不":"not ","吗":" ","吧":" ","了":" ","的":" "};
  let r = t; for (const [zh, en] of Object.entries(d)) { r = r.split(zh).join(en); }
  return r.replace(/\s+/g, " ").trim();
}

function sEN(t) {
  const d = {"我":"I","你":"you","他":"he","她":"she","我们":"we","他们":"they","是":"is","在":"in","和":"and","有":"have","要":"want","去":"go","来":"come","吃":"eat","喝":"drink","看":"see","说":"say","听":"listen","知道":"know","想":"want","能":"can","会":"will","喜欢":"like","爱":"love","好":"good","大":"big","小":"small","新":"new","旧":"old","今天":"today","明天":"tomorrow","早上":"morning","晚上":"evening","人":"person","家":"home","朋友":"friend","书":"book","车":"car","水":"water","时间":"time","很":"very","不":"not","的":"","了":"","吗":"","吧":""};
  let r = t; for (const [zh, en] of Object.entries(d)) { r = r.split(zh).join(en); }
  return r.replace(/\s+/g, " ").trim();
}

// ============================================================
// VOCABULARY & HISTORY UI
// ============================================================
function renderVocab() {
  const list = document.getElementById("vocabList");
  if (!S.vocabulary.length) { list.innerHTML = '<div class="empty-state"><div class="empty-icon">\u{1F4DA}</div><p>生词本是空的</p></div>'; return; }
  list.innerHTML = S.vocabulary.map((v, i) => `<div class="vocab-item"><div><div class="vocab-word">${v.word}</div><div class="vocab-meaning">${v.meaning||""}</div></div><div style="display:flex;align-items:center;gap:8px"><span style="font-size:11px;color:var(--text3)">${fmtTime(v.addedAt)}</span><button class="vocab-remove" onclick="removeVocab(${i})">✕</button></div></div>`).join("");
}

function removeVocab(i) { S.vocabulary.splice(i,1); localStorage.setItem("en_vocab2", JSON.stringify(S.vocabulary)); document.getElementById("vocabCount").textContent = S.vocabulary.length; renderVocab(); showToast("已移除"); }

function renderHistory() {
  const list = document.getElementById("historyList");
  if (!S.history.length) { list.innerHTML = '<div class="empty-state"><div class="empty-icon">\u{1F4CB}</div><p>还没有历史记录</p></div>'; return; }
  list.innerHTML = S.history.map(h => `<div class="vocab-item" style="cursor:pointer" onclick="loadHistory('${h.zh.replace(/'/g,"\\'")}','${(h.en||"").replace(/'/g,"\\'")}')"><div><div class="vocab-word">${h.zh}</div><div class="vocab-meaning">${h.en||""}</div></div><span style="font-size:11px;color:var(--text3)">${fmtTime(h.time)}</span></div>`).join("");
}

function loadHistory(zh, en) {
  switchMode("free", document.querySelectorAll(".mode-btn")[1]);
  document.getElementById("freeInput").value = zh;
  document.getElementById("freeResults").innerHTML = `<div class="result-card"><div class="label">\u{1F4D6} 中文</div><div class="zh-text">${zh}</div></div><div class="result-card"><div class="label">\u{1F30D} English</div><div class="en-text">${en}</div><div style="display:flex;gap:6px;margin-top:10px"><button class="btn btn-secondary btn-sm" onclick="speakText('${en.replace(/'/g,"\\'")}')">\u{1F50A} 朗读</button><button class="btn btn-secondary btn-sm" onclick="copyText('${en.replace(/'/g,"\\'")}')">\u{1F4CB} 复制</button></div></div>`;
}

function fmtTime(iso) {
  try { const d = new Date(iso); const n = new Date(); const diff = n - d; if (diff < 60000) return "刚刚"; if (diff < 3600000) return Math.floor(diff/60000)+"分前"; if (diff < 86400000) return Math.floor(diff/3600000)+"小时前"; return d.toLocaleDateString("zh-CN",{month:"short",day:"numeric"}); } catch(e) { return ""; }
}

// ============================================================
// EBBINGHAUS REVIEW SYSTEM
// ============================================================
function saveLearned() {
  localStorage.setItem("en_learned", JSON.stringify(S.learned));
}

function markLearned(en) {
  if (!S.learned.some(l => l.en === en)) {
    const now = new Date().toISOString();
    S.learned.push({
      en, stage: 0,
      learnedAt: now,
      lastReview: now,
      nextReview: new Date(Date.now() + 86400000).toISOString(), // +1 day
    });
    saveLearned();
  }
}

function isLearned(en) { return S.learned.some(l => l.en === en); }

function getDueReviews() {
  const now = Date.now();
  return S.learned.filter(l => {
    if (l.stage >= EBBINGHAUS.length) return false; // mastered
    return new Date(l.nextReview).getTime() <= now;
  });
}

function getMasteredCount() {
  return S.learned.filter(l => l.stage >= EBBINGHAUS.length).length;
}

function getReviewingCount() {
  return S.learned.filter(l => l.stage < EBBINGHAUS.length).length;
}

function completeReview(en) {
  const l = S.learned.find(x => x.en === en);
  if (!l) return;
  l.stage++;
  l.lastReview = new Date().toISOString();
  if (l.stage < EBBINGHAUS.length) {
    // Schedule next review at Ebbinghaus interval
    l.nextReview = new Date(Date.now() + EBBINGHAUS[l.stage] * 86400000).toISOString();
  } else {
    // Mastered! No more reviews needed
    l.nextReview = "9999-12-31T00:00:00.000Z"; // never
  }
  saveLearned();
  updateReviewBadge();
}

function failReview(en) {
  const l = S.learned.find(x => x.en === en);
  if (!l) return;
  l.stage = 0;
  l.lastReview = new Date().toISOString();
  l.nextReview = new Date(Date.now() + 86400000).toISOString(); // reset to 1 day
  saveLearned();
  updateReviewBadge();
}

function getReviewSentence(en) {
  // Find the original sentence data from TOPICS
  for (const topic of Object.values(TOPICS)) {
    for (const s of topic.sentences) {
      if (s.en === en) return s;
    }
  }
  return null;
}

// ============================================================
// REVIEW MODE
// ============================================================
function startReview() {
  const due = getDueReviews();
  if (due.length === 0) {
    showToast("🎉 没有待复习的句子！");
    return;
  }

  // Shuffle due reviews
  for (let i = due.length - 1; i > 0; i--) {
    const j = Math.random() * (i + 1) | 0;
    [due[i], due[j]] = [due[j], due[i]];
  }

  S.reviewSentences = due.map(l => {
    const original = getReviewSentence(l.en);
    if (!original) return null;
    return {
      zh: original.zh, en: original.en,
      hints: original.hints,
      answered: false, correct: false,
      learnedEn: l.en,
    };
  }).filter(s => s !== null);

  S.reviewIdx = 0;
  S.reviewCorrect = 0;
  S.reviewTotal = S.reviewSentences.length;

  document.getElementById("reviewResult").style.display = "none";
  document.getElementById("reviewActive").style.display = "block";
  document.getElementById("reviewSummary").textContent =
    "复习 " + S.reviewTotal + " 句 · 阶段 " + (S.reviewSentences[0]?.stage ?? "-");

  showReviewSentence();
}

function showReviewSentence() {
  if (S.reviewIdx >= S.reviewSentences.length) { finishReview(); return; }
  const s = S.reviewSentences[S.reviewIdx];
  s.answered = false; s.correct = false;

  document.getElementById("reviewBreakdown").style.display = "none";
  document.getElementById("reviewHintChips").style.display = "none";
  document.getElementById("reviewChineseHint").textContent = "\u{1F4A1} 点击“提示”查看单词含义";
  document.getElementById("reviewChinesePrompt").textContent = s.zh;
  document.getElementById("reviewProgressFill").style.width = (S.reviewIdx / S.reviewTotal * 100) + "%";
  document.getElementById("reviewProgressText").textContent = S.reviewCorrect + "/" + S.reviewTotal;
  document.getElementById("reviewStatus").textContent = "";

  // Find stage info
  const l = S.learned.find(x => x.en === s.en);
  const stageStr = l ? "阶段 " + (l.stage + 1) + "/" + EBBINGHAUS.length : "";
  document.getElementById("reviewStageInfo").textContent = stageStr;

  const words = s.en.split(/\s+/);
  document.getElementById("reviewWordInputRow").innerHTML = words.map((w, i) => {
    const expected = w.replace(/[^a-zA-Z']/g, "");
    const clean = expected.toLowerCase();
    const zh = s.hints[clean] || s.hints[expected] || EN_DICT[clean] || guessWordEN(clean) || "";
    return `<div class="word-input-box"><input type="text" class="review-word-input word-input" data-expected="${expected}" data-idx="${i}" autocomplete="off" spellcheck="false" maxlength="${Math.max(w.length + 4, 12)}" style="width:${Math.max(65, w.length * 12 + 20)}px"><span class="word-index">${i + 1}</span><span class="word-hint" id="rhint_${i}" data-zh="${zh}" data-en="${expected}"></span><span class="word-bottom-row"><span class="hint-trigger" onclick="reviewToggleHint(${i})">\u{1F4A1}</span><span class="speak-trigger" onclick="speakWord('${expected}')">\u{1F50A}</span></span></div>`;
  }).join("");

  setTimeout(() => { const f = document.querySelector(".review-word-input"); if (f) f.focus(); }, 100);
}

function reviewToggleHint(idx) {
  const h = document.getElementById("rhint_" + idx);
  if (!h) return;
  document.querySelectorAll("#reviewActive .word-hint").forEach(el => { el.classList.remove("show", "show-en"); el.textContent = ""; });
  document.querySelectorAll("#reviewActive .hint-trigger").forEach(el => el.classList.remove("active"));
  const state = h.dataset.state || "0";
  if (state === "0") {
    h.classList.add("show"); h.textContent = h.dataset.zh || "?"; h.dataset.state = "1";
  } else if (state === "1") {
    h.classList.remove("show"); h.classList.add("show-en"); h.textContent = h.dataset.en || "?"; h.dataset.state = "2";
  } else { h.dataset.state = "0"; }
}

function reviewCheck() {
  const s = S.reviewSentences[S.reviewIdx];
  if (!s || (s.answered && s.correct)) { S.reviewIdx++; showReviewSentence(); return; }

  const inputs = document.querySelectorAll(".review-word-input");
  const expected = s.en.split(/\s+/);
  let allOk = true, wrong = 0;

  inputs.forEach((inp, i) => {
    inp.classList.remove("correct", "wrong");
    if (inp.value.trim().toLowerCase() === expected[i].replace(/[^\w']/g, "").toLowerCase()) { inp.classList.add("correct"); }
    else { inp.classList.add("wrong"); wrong++; allOk = false; }
  });

  if (allOk) {
    s.answered = true; s.correct = true; S.reviewCorrect++;
    completeReview(s.en);
    Object.keys(s.hints).forEach(w => saveVocabWord(w, s.hints[w]));
    document.getElementById("reviewStatus").innerHTML = '<span style="color:var(--success);font-weight:600;">\u{1F389} 记得！</span>';
    inputs.forEach(inp => inp.disabled = true);
    document.getElementById("reviewProgressText").textContent = S.reviewCorrect + "/" + S.reviewTotal;
    setTimeout(() => { S.reviewIdx++; showReviewSentence(); }, 1200);
  } else {
    document.getElementById("reviewStatus").innerHTML = '<span style="color:var(--error);">\u{1F4A1} ' + wrong + ' 个不对，再想想</span>';
    for (const inp of inputs) { if (inp.classList.contains("wrong")) { inp.focus(); break; } }
  }
}

function reviewShowHints() {
  const s = S.reviewSentences[S.reviewIdx]; if (!s) return;
  const chips = document.getElementById("reviewHintChips");
  const el = document.getElementById("reviewChineseHint");
  if (chips.style.display === "flex") { chips.style.display = "none"; el.textContent = "\u{1F4A1} 点击“提示”查看单词含义"; return; }
  chips.innerHTML = Object.entries(s.hints).map(([w, m]) => `<span class="hint-chip"><span class="chip-word">${w}</span><span class="chip-arrow">→</span><span class="chip-zh">${m}</span></span>`).join("");
  chips.style.display = "flex";
  el.textContent = "\u{1F4A1} 点击“提示”可收起";
}

function reviewReveal() {
  const s = S.reviewSentences[S.reviewIdx]; if (!s) return;
  const inputs = document.querySelectorAll(".review-word-input");
  const expected = s.en.split(/\s+/);
  inputs.forEach((inp, i) => { const ex = expected[i].replace(/[^\w']/g, ""); if (!inp.classList.contains("correct")) { inp.value = ex; inp.classList.remove("wrong"); inp.classList.add("correct"); } });
  if (!s.answered) { s.answered = true; failReview(s.en); }
  Object.keys(s.hints).forEach(w => saveVocabWord(w, s.hints[w]));
  document.getElementById("reviewStatus").innerHTML = '<span style="color:var(--text2);">\u{1F441} 已显示，重置阶段</span>';
  reviewShowBreakdown(s.en);
  setTimeout(() => { S.reviewIdx++; showReviewSentence(); }, 2200);
}

function reviewSkip() {
  const s = S.reviewSentences[S.reviewIdx];
  if (!s.answered) {
    failReview(s.en);
    s.answered = true; s.correct = false;
  }
  S.reviewIdx++; showReviewSentence();
}

function reviewShowBreakdown(en) {
  const sec = document.getElementById("reviewBreakdown");
  const grid = document.getElementById("reviewBreakdownGrid");
  sec.style.display = "block";
  grid.innerHTML = en.split(/\s+/).map(w => {
    const c = w.replace(/[^a-zA-Z']/g, "").toLowerCase();
    const m = EN_DICT[c] || guessWordEN(c) || "?";
    return `<div class="breakdown-word"><div class="bw-en">${w}</div><div class="bw-zh">${m}</div></div>`;
  }).join("");
}

function finishReview() {
  document.getElementById("reviewActive").style.display = "none";
  document.getElementById("reviewResult").style.display = "block";
  const pct = S.reviewTotal > 0 ? Math.round(S.reviewCorrect / S.reviewTotal * 100) : 0;
  document.getElementById("reviewFinalScore").textContent = pct + "%";
  document.getElementById("reviewFinalDetail").textContent = "答对 " + S.reviewCorrect + " / " + S.reviewTotal + " 题";
  document.getElementById("reviewFinalLabel").textContent =
    pct >= 100 ? "\u{1F3C6} 复习完成！" :
    pct >= 80 ? "\u{1F44F} 做得好！" : "\u{1F4AA} 继续加油！";
  document.getElementById("reviewProgressFill").style.width = "100%";
  updateReviewBadge();
}

// ============================================================
// DAILY STUDY
// ============================================================
function startDailyStudy() {
  const today = new Date().toISOString().slice(0, 10);

  // Check if we already have sentences for today
  if (S.dailyDate !== today || S.dailySentences.length === 0) {
    // Collect all unlearned sentences
    const all = [];
    for (const topic of Object.values(TOPICS)) {
      for (const s of topic.sentences) {
        if (!isLearned(s.en)) all.push(s);
      }
    }

    // If fewer than 50 unlearned, take what's available
    const count = Math.min(50, all.length);

    // Shuffle and pick
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0;
      [all[i], all[j]] = [all[j], all[i]];
    }

    S.dailySentences = all.slice(0, count).map(s => ({
      zh: s.zh, en: s.en, hints: s.hints, answered: false, correct: false,
      perfect: false,
    }));
    S.dailyDate = today;
    localStorage.setItem("en_daily_date", today);
  }

  S.dailyIdx = 0;
  S.dailyCorrect = 0;
  S.dailyTotal = S.dailySentences.length;

  document.getElementById("dailyResult").style.display = "none";
  document.getElementById("dailyActive").style.display = "block";

  const remaining = Object.values(TOPICS).reduce((a, t) => a + t.sentences.length, 0) - S.learned.length;
  document.getElementById("dailySummary").textContent =
    "今日 " + S.dailySentences.length + " 句 · 已学会 " + S.learned.length + " 句" +
    (remaining > 0 ? " · 剩余 " + remaining + " 句" : "") +
    " · 待复习 " + getDueReviews().length + " 句";

  showDailySentence();
}

function showDailySentence() {
  if (S.dailyIdx >= S.dailySentences.length) { finishDaily(); return; }
  const s = S.dailySentences[S.dailyIdx];
  s.answered = false; s.correct = false;

  document.getElementById("dailyBreakdown").style.display = "none";
  document.getElementById("dailyHintChips").style.display = "none";
  document.getElementById("dailyChineseHint").textContent = "\u{1F4A1} 点击“提示”查看单词含义";
  document.getElementById("dailyChinesePrompt").textContent = s.zh;
  document.getElementById("dailyProgressFill").style.width = (S.dailyIdx / S.dailyTotal * 100) + "%";
  document.getElementById("dailyProgressText").textContent = S.dailyCorrect + "/" + S.dailyTotal;
  document.getElementById("dailyStatus").textContent = "";

  const words = s.en.split(/\s+/);
  document.getElementById("dailyWordInputRow").innerHTML = words.map((w, i) => {
    const expected = w.replace(/[^a-zA-Z']/g, "");
    const clean = expected.toLowerCase();
    const zh = s.hints[clean] || s.hints[expected] || EN_DICT[clean] || guessWordEN(clean) || "";
    return `<div class="word-input-box"><input type="text" class="daily-word-input word-input" data-expected="${expected}" data-idx="${i}" autocomplete="off" spellcheck="false" maxlength="${Math.max(w.length + 4, 12)}" style="width:${Math.max(65, w.length * 12 + 20)}px"><span class="word-index">${i + 1}</span><span class="word-hint" id="dhint_${i}" data-zh="${zh}" data-en="${expected}"></span><span class="word-bottom-row"><span class="hint-trigger" onclick="dailyToggleHint(${i})">\u{1F4A1}</span><span class="speak-trigger" onclick="speakWord('${expected}')">\u{1F50A}</span></span></div>`;
  }).join("");

  setTimeout(() => { const f = document.querySelector(".daily-word-input"); if (f) f.focus(); }, 100);
}

function dailyToggleHint(idx) {
  const h = document.getElementById("dhint_" + idx);
  if (!h) return;
  document.querySelectorAll(".word-hint").forEach(el => { el.classList.remove("show", "show-en"); el.textContent = ""; });
  document.querySelectorAll(".hint-trigger").forEach(el => el.classList.remove("active"));
  const state = h.dataset.state || "0";
  if (state === "0") {
    h.classList.add("show"); h.textContent = h.dataset.zh || "?"; h.dataset.state = "1";
    document.getElementById("dhint_" + idx.replace("dhint",""))?.closest(".word-bottom-row")?.querySelector(".hint-trigger")?.classList.add("active");
  } else if (state === "1") {
    h.classList.remove("show"); h.classList.add("show-en"); h.textContent = h.dataset.en || "?"; h.dataset.state = "2";
  } else { h.dataset.state = "0"; }
}

function dailyCheckWords() {
  const s = S.dailySentences[S.dailyIdx];
  if (s.answered && s.correct) { S.dailyIdx++; showDailySentence(); return; }

  const inputs = document.querySelectorAll(".daily-word-input");
  const expected = s.en.split(/\s+/);
  let allOk = true, wrong = 0;
  const wasFirstTry = !s.answered;

  inputs.forEach((inp, i) => {
    inp.classList.remove("correct", "wrong");
    if (inp.value.trim().toLowerCase() === expected[i].replace(/[^\w']/g, "").toLowerCase()) { inp.classList.add("correct"); }
    else { inp.classList.add("wrong"); wrong++; allOk = false; }
  });

  const st = document.getElementById("dailyStatus");
  if (allOk) {
    s.answered = true; s.correct = true; S.dailyCorrect++;
    if (wasFirstTry) markLearned(s.en);
    Object.keys(s.hints).forEach(w => saveVocabWord(w, s.hints[w]));
    st.innerHTML = '<span style="color:var(--success);font-weight:600;">\u{1F389} 正确！</span>';
    inputs.forEach(inp => inp.disabled = true);
    showDailyBreakdown(s.en);
    document.getElementById("dailyProgressText").textContent = S.dailyCorrect + "/" + S.dailyTotal;
    setTimeout(() => { S.dailyIdx++; showDailySentence(); }, 1500);
  } else {
    st.innerHTML = `<span style="color:var(--error);">⚠️ 还有 ${wrong} 个不对</span>`;
    for (const inp of inputs) { if (inp.classList.contains("wrong")) { inp.focus(); break; } }
  }
}

function dailyShowHints() {
  const s = S.dailySentences[S.dailyIdx]; if (!s) return;
  const chips = document.getElementById("dailyHintChips");
  const el = document.getElementById("dailyChineseHint");
  if (chips.style.display === "flex") { chips.style.display = "none"; el.textContent = "\u{1F4A1} 点击“提示”查看单词含义"; return; }
  chips.innerHTML = Object.entries(s.hints).map(([w, m]) => `<span class="hint-chip"><span class="chip-word">${w}</span><span class="chip-arrow">→</span><span class="chip-zh">${m}</span></span>`).join("");
  chips.style.display = "flex";
  el.textContent = "\u{1F4A1} 点击“提示”可收起";
}

function dailyReveal() {
  const s = S.dailySentences[S.dailyIdx]; if (!s) return;
  const inputs = document.querySelectorAll(".daily-word-input");
  const expected = s.en.split(/\s+/);
  inputs.forEach((inp, i) => { const ex = expected[i].replace(/[^\w']/g, ""); if (!inp.classList.contains("correct")) { inp.value = ex; inp.classList.remove("wrong"); inp.classList.add("correct"); } });
  if (!s.answered) { s.answered = true; }
  Object.keys(s.hints).forEach(w => saveVocabWord(w, s.hints[w]));
  document.getElementById("dailyStatus").innerHTML = '<span style="color:var(--text2);">\u{1F441} 已显示答案</span>';
  showDailyBreakdown(s.en);
  setTimeout(() => { S.dailyIdx++; showDailySentence(); }, 2200);
}

function dailySkip() {
  const s = S.dailySentences[S.dailyIdx];
  if (!s.answered) {
    const inputs = document.querySelectorAll(".daily-word-input");
    const expected = s.en.split(/\s+/);
    inputs.forEach((inp, i) => { inp.value = expected[i].replace(/[^\w']/g, ""); inp.classList.remove("wrong"); });
    s.answered = true; s.correct = false;
  }
  S.dailyIdx++; showDailySentence();
}

function dailySpeak() { const s = S.dailySentences[S.dailyIdx]; if (s && s.en) speakText(s.en); }

function showDailyBreakdown(en) {
  const sec = document.getElementById("dailyBreakdown");
  const grid = document.getElementById("dailyBreakdownGrid");
  sec.style.display = "block";
  grid.innerHTML = en.split(/\s+/).map(w => {
    const c = w.replace(/[^a-zA-Z']/g, "").toLowerCase();
    const m = EN_DICT[c] || guessWordEN(c) || "?";
    return `<div class="breakdown-word" onclick="addFreeVocab('${c}','${(m||"?").replace(/'/g,"\\'")}')"><div class="bw-en">${w}</div><div class="bw-zh">${m}</div></div>`;
  }).join("");
}

function finishDaily() {
  document.getElementById("dailyActive").style.display = "none";
  document.getElementById("dailyResult").style.display = "block";
  const pct = S.dailyTotal > 0 ? Math.round(S.dailyCorrect / S.dailyTotal * 100) : 0;
  document.getElementById("dailyFinalScore").textContent = pct + "%";
  document.getElementById("dailyFinalDetail").textContent = "答对 " + S.dailyCorrect + " / " + S.dailyTotal + " 题";
  const labels = ["\u{1F4D6} 今日学习完成！", "\u{1F4AA} 不错！", "\u{1F44F} 很棒！", "\u{1F3C6} 完美！"];
  document.getElementById("dailyFinalLabel").textContent = labels[pct >= 100 ? 3 : pct >= 80 ? 2 : pct >= 60 ? 1 : 0];
  document.getElementById("dailyProgressFill").style.width = "100%";
}

// ============================================================
// SPEECH
// ============================================================
function speakText(text) { if (!text || !window.speechSynthesis) return; window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = "en-GB"; u.rate = 0.85; window.speechSynthesis.speak(u); }
function speakWord(word) { speakText(word); }
function speakCurrentEN() { const s = S.sentences[S.idx]; if (s && s.en) speakText(s.en); }

// ============================================================
// TOAST & KEYBOARD
// ============================================================
function showToast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._timer); t._timer = setTimeout(() => t.classList.remove("show"), 2000); }

document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { const free = document.getElementById("freeInput"); if (free === document.activeElement || document.activeElement.tagName !== "INPUT") { e.preventDefault(); freeTranslate(); } }
});

// ============================================================
// INIT
// ============================================================
initTopics();
document.getElementById("vocabCount").textContent = S.vocabulary.length;
document.getElementById("scoreCount").textContent = S.quizCorrect;
renderVocab(); renderHistory();
if (window.speechSynthesis) window.speechSynthesis.getVoices();
S.dailyDate = localStorage.getItem("en_daily_date") || "";
const learnedCount = S.learned.length;
const masteredCount = getMasteredCount();
updateReviewBadge();
console.log("OK " + Object.values(TOPICS).reduce((a,t) => a + t.sentences.length, 0) + " sentences, " + learnedCount + " learned, " + masteredCount + " mastered");
