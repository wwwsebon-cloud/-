/* 화면 전환, 참가자 등록, 코스 설정, 결과, 설정/도움말 창 */
(function (MR) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => MR.escapeHTML(s);
  const MAX_PLAYERS = 200;

  const DEFAULT_SETTINGS = { sound: true, volume: 0.6, slowmo: true, labels: 'auto', speed: 1 };

  const State = {
    settings: Object.assign({}, DEFAULT_SETTINGS, MR.LS.get('mr.settings', {})),
    config: Object.assign({ seed: MR.randomSeed(), length: 'normal', mode: 'race', winners: 1 }, MR.LS.get('mr.config', {})),
    participants: [],
    pendingAvatar: { type: 'gen', seed: MR.Avatar.randomAvatarSeed() },
    lastEntries: null,     // 마지막 경기 참가자 (빠른 시작 포함)
    lastConfig: null,
  };

  const UI = {
    State,

    async boot() {
      MR.Sound.enabled = State.settings.sound;
      MR.Sound.setVolume(State.settings.volume);
      await this.loadParticipants();
      MR.Game.init(State.settings);
      MR.Game.onEnd = (race) => this.showResults(race);
      MR.Game.onAttract = (seed) => { $('title-seed').textContent = `배경 코스 시드 ${seed}`; };
      this.bindTitle();
      this.bindSetup();
      this.bindResults();
      document.addEventListener('pointerdown', () => MR.Sound.unlock(), { once: false, passive: true });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeModal(); });
      window.addEventListener('resize', () => { if (this.current === 'setup') this.renderPreview(); MR.Game._applyBoardMode(); });
      this.show('title');
    },

    current: null,
    show(name) {
      document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
      $('screen-' + name).classList.add('active');
      this.current = name;
      if (name === 'title') MR.Game.startAttract();
      if (name === 'setup') { MR.Game.stopAll(); this.renderSetup(); }
    },

    saveSettings() { MR.LS.set('mr.settings', State.settings); },
    saveConfig() { MR.LS.set('mr.config', State.config); },

    // ---------- 참가자 저장/불러오기 ----------
    async loadParticipants() {
      const saved = MR.LS.get('mr.participants', []);
      const list = [];
      for (const p of Array.isArray(saved) ? saved : []) {
        if (!p || !p.id || !p.avatar) continue;
        const av = Object.assign({}, p.avatar);
        if (av.type === 'image') {
          const src = await MR.ImageStore.get(av.key);
          if (src) av.src = src;
          else { av.type = 'gen'; av.seed = MR.Avatar.randomAvatarSeed(); }
        }
        list.push({ id: p.id, name: String(p.name || '').slice(0, 16) || MR.Avatar.randomName(), avatar: av });
      }
      State.participants = list;
    },
    saveParticipants() {
      const data = State.participants.map(p => ({
        id: p.id, name: p.name,
        avatar: p.avatar.type === 'gen' ? { type: 'gen', seed: p.avatar.seed } : { type: 'image', gif: p.avatar.gif, key: p.avatar.key },
      }));
      MR.LS.set('mr.participants', data);
    },
    newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },

    addParticipant(name, avatar) {
      if (State.participants.length >= MAX_PLAYERS) { this.toast(`참가자는 최대 ${MAX_PLAYERS}명이에요`); return false; }
      const p = { id: this.newId(), name: (name || '').trim().slice(0, 16) || MR.Avatar.randomName(), avatar: avatar || { type: 'gen', seed: MR.Avatar.randomAvatarSeed() } };
      if (p.avatar.type === 'image') MR.ImageStore.put(p.avatar.key, p.avatar.src);
      State.participants.push(p);
      return true;
    },

    // ---------- 타이틀 ----------
    bindTitle() {
      $('btn-start').addEventListener('click', () => { MR.Sound.click(); this.show('setup'); });
      $('btn-quick').addEventListener('click', () => this.quickStart());
      $('btn-settings').addEventListener('click', () => this.openSettings());
      $('btn-help').addEventListener('click', () => this.openHelp());
    },

    async quickStart() {
      const people = [];
      const used = new Set();
      while (people.length < 8) {
        const n = MR.Avatar.randomName();
        if (used.has(n)) continue;
        used.add(n);
        people.push({ id: 'q' + people.length, name: n, avatar: { type: 'gen', seed: MR.Avatar.randomAvatarSeed() } });
      }
      const config = { seed: MR.randomSeed(), length: 'short', mode: 'race', winners: 1 };
      await this.launch(people, config);
    },

    // ---------- 준비 화면 ----------
    bindSetup() {
      $('setup-back').addEventListener('click', () => this.show('title'));
      $('setup-go').addEventListener('click', () => this.launch(State.participants, State.config));

      $('add-avatar').addEventListener('click', () => {
        State.pendingAvatar = { type: 'gen', seed: MR.Avatar.randomAvatarSeed() };
        this.renderPending();
      });
      $('add-file').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        try {
          State.pendingAvatar = await MR.Avatar.fromFile(f);
          this.renderPending();
          this.toast(State.pendingAvatar.gif ? 'GIF를 올렸어요. 이름을 넣고 추가하세요' : '이미지를 올렸어요. 이름을 넣고 추가하세요');
          $('add-name').focus();
        } catch (err) { this.toast(err.message); }
      });
      $('add-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = $('add-name').value;
        if (this.addParticipant(name, State.pendingAvatar)) {
          $('add-name').value = '';
          State.pendingAvatar = { type: 'gen', seed: MR.Avatar.randomAvatarSeed() };
          this.saveParticipants();
          this.renderPending();
          this.renderList();
          $('add-name').focus();
        }
      });
      $('add-randname').addEventListener('click', () => { $('add-name').value = MR.Avatar.randomName(); $('add-name').focus(); });
      $('add-bulk-toggle').addEventListener('click', () => { $('bulk').hidden = !$('bulk').hidden; if (!$('bulk').hidden) $('bulk-text').focus(); });
      $('bulk-add').addEventListener('click', () => {
        const names = $('bulk-text').value.split(/[,\n\t;]+/).map(s => s.trim()).filter(Boolean);
        let added = 0;
        for (const n of names) { if (!this.addParticipant(n)) break; added++; }
        $('bulk-text').value = '';
        this.saveParticipants();
        this.renderList();
        this.toast(`${added}명을 추가했어요`);
      });
      $('p-bots').addEventListener('click', () => {
        for (let i = 0; i < 5; i++) if (!this.addParticipant('')) break;
        this.saveParticipants();
        this.renderList();
      });
      $('p-clear').addEventListener('click', () => {
        if (!State.participants.length) return;
        this.modal('전체 삭제', '<p>참가자 ' + State.participants.length + '명을 모두 지울까요?</p>', [
          { label: '취소' },
          { label: '모두 삭제', primary: true, run: () => {
            State.participants.forEach(p => { if (p.avatar.type === 'image') MR.ImageStore.remove(p.avatar.key); });
            State.participants = [];
            this.saveParticipants();
            this.renderList();
          } },
        ]);
      });

      // 코스 설정
      $('seed-input').addEventListener('input', () => {
        State.config.seed = $('seed-input').value.trim() || '0';
        this.saveConfig();
        clearTimeout(this._pvT);
        this._pvT = setTimeout(() => this.renderPreview(), 180);
      });
      $('seed-dice').addEventListener('click', () => {
        State.config.seed = MR.randomSeed();
        $('seed-input').value = State.config.seed;
        this.saveConfig();
        this.renderPreview();
      });
      this.bindSeg('len-seg', 'length', () => this.renderPreview());
      this.bindSeg('mode-seg', 'mode', () => this.renderWinners());
      $('win-minus').addEventListener('click', () => { State.config.winners = Math.max(1, State.config.winners - 1); this.renderWinners(); this.saveConfig(); });
      $('win-plus').addEventListener('click', () => { State.config.winners = Math.min(Math.max(1, State.participants.length - 1), 10, State.config.winners + 1); this.renderWinners(); this.saveConfig(); });
    },

    bindSeg(id, key, after) {
      $(id).addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-v]');
        if (!btn) return;
        State.config[key] = btn.dataset.v;
        this.saveConfig();
        this.renderSeg(id, key);
        if (after) after();
      });
    },
    renderSeg(id, key) {
      $(id).querySelectorAll('button[data-v]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === State.config[key])));
    },

    renderSetup() {
      $('seed-input').value = State.config.seed;
      this.renderSeg('len-seg', 'length');
      this.renderSeg('mode-seg', 'mode');
      this.renderPending();
      this.renderList();
      this.renderPreview();
    },

    async renderPending() {
      const spr = await MR.Avatar.buildSprites(State.pendingAvatar);
      $('add-avatar').querySelector('img').src = spr.thumb;
    },

    renderWinners() {
      const n = State.participants.length;
      State.config.winners = Math.max(1, Math.min(State.config.winners, Math.max(1, n - 1), 10));
      $('win-val').textContent = State.config.winners;
      $('win-label').textContent = State.config.mode === 'race' ? '우승 인원' : '당첨 인원';
    },

    renderList() {
      const ul = $('plist');
      const list = State.participants;
      $('p-count').textContent = list.length;
      $('p-empty').hidden = list.length > 0;
      $('setup-go').disabled = list.length < 2;
      $('setup-go').title = list.length < 2 ? '참가자가 2명 이상 필요해요' : '';
      ul.innerHTML = '';
      for (const p of list) {
        const li = document.createElement('li');
        li.className = 'pitem';
        li.innerHTML = `
          <button class="pav" title="${p.avatar.type === 'gen' ? '아바타 다시 뽑기' : '아바타 바꾸기'}" aria-label="${esc(p.name)} 아바타"><img alt=""></button>
          <button class="pname" title="이름 바꾸기">${esc(p.name)}</button>
          ${p.avatar.type === 'image' ? `<span class="tag">${p.avatar.gif ? 'GIF' : 'IMG'}</span>` : ''}
          <button class="pact" data-act="edit" title="편집" aria-label="${esc(p.name)} 편집"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>
          <button class="pact" data-act="del" title="삭제" aria-label="${esc(p.name)} 삭제"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>`;
        MR.Avatar.buildSprites(p.avatar).then(s => { li.querySelector('img').src = s.thumb; }).catch(() => {});
        li.querySelector('.pav').addEventListener('click', () => {
          if (p.avatar.type === 'gen') {
            p.avatar = { type: 'gen', seed: MR.Avatar.randomAvatarSeed() };
            this.saveParticipants();
            MR.Avatar.buildSprites(p.avatar).then(s => { li.querySelector('img').src = s.thumb; });
          } else this.editParticipant(p);
        });
        li.querySelector('.pname').addEventListener('click', () => this.editParticipant(p));
        li.querySelector('[data-act="edit"]').addEventListener('click', () => this.editParticipant(p));
        li.querySelector('[data-act="del"]').addEventListener('click', () => {
          State.participants = State.participants.filter(x => x !== p);
          if (p.avatar.type === 'image') MR.ImageStore.remove(p.avatar.key);
          this.saveParticipants();
          this.renderList();
        });
        ul.appendChild(li);
      }
      this.renderWinners();
    },

    editParticipant(p) {
      let draft = Object.assign({}, p.avatar);
      const body = `
        <div class="edit-row"><img id="ed-img" alt=""><input id="ed-name" maxlength="16" value="${esc(p.name)}" aria-label="이름"></div>
        <div class="edit-btns">
          <button class="btn" id="ed-roll" type="button">랜덤 아바타</button>
          <label class="btn">이미지·GIF 올리기<input type="file" id="ed-file" accept="image/*" hidden></label>
        </div>`;
      this.modal('참가자 편집', body, [
        { label: '취소' },
        { label: '저장', primary: true, run: () => {
          p.name = $('ed-name').value.trim().slice(0, 16) || p.name;
          if (p.avatar.type === 'image' && (draft.type !== 'image' || draft.key !== p.avatar.key)) MR.ImageStore.remove(p.avatar.key);
          if (draft.type === 'image') MR.ImageStore.put(draft.key, draft.src);
          p.avatar = draft;
          this.saveParticipants();
          this.renderList();
        } },
      ]);
      const paint = () => MR.Avatar.buildSprites(draft).then(s => { const im = $('ed-img'); if (im) im.src = s.thumb; });
      paint();
      $('ed-roll').addEventListener('click', () => { draft = { type: 'gen', seed: MR.Avatar.randomAvatarSeed() }; paint(); });
      $('ed-file').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try { draft = await MR.Avatar.fromFile(f); paint(); } catch (err) { this.toast(err.message); }
      });
      $('ed-name').focus();
    },

    renderPreview() {
      const box = $('preview-box');
      const map = MR.MapGen.generate(State.config.seed, { length: State.config.length });
      const width = Math.min(220, Math.max(140, box.clientWidth * 0.5 || 200));
      const thumb = MR.drawMapThumb(map, width, { startY: -30, dpr: Math.min(2, window.devicePixelRatio || 1), minLine: 1 });
      thumb.canvas.style.width = thumb.width + 'px';
      thumb.canvas.style.height = thumb.height + 'px';
      box.innerHTML = '';
      box.appendChild(thumb.canvas);
      $('preview-meta').textContent = `구간 ${map.biomes.length}개 · 높이 ${Math.round(map.finishY).toLocaleString()}`;
      $('biome-list').innerHTML = map.biomes.map(b => `<li>${esc(b.name)}</li>`).join('');
    },

    // ---------- 경기 시작 ----------
    async launch(people, config) {
      if (people.length < 2) { this.toast('참가자가 2명 이상 필요해요'); return; }
      MR.Sound.unlock();
      const entries = [];
      for (const p of people) {
        let sprites;
        try { sprites = await MR.Avatar.buildSprites(p.avatar); }
        catch (e) { sprites = await MR.Avatar.buildSprites({ type: 'gen', seed: p.id }); }
        entries.push({ id: p.id, name: p.name, sprites });
      }
      const cfg = Object.assign({}, config);
      cfg.winners = Math.max(1, Math.min(cfg.winners || 1, entries.length - 1));
      State.lastEntries = entries;
      State.lastConfig = cfg;
      this.startWith(entries, cfg);
    },

    startWith(entries, cfg) {
      const map = MR.MapGen.generate(cfg.seed, { length: cfg.length });
      this.show('race');
      MR.Game.startRace(map, entries, cfg);
    },

    confirmExit() {
      MR.Game.paused = true;
      this.modal('경기를 그만둘까요?', '<p>지금까지 결과는 저장되지 않아요.</p>', [
        { label: '계속하기', run: () => { MR.Game.paused = false; } },
        { label: '그만두기', primary: true, run: () => { MR.Game.paused = false; this.show('setup'); } },
      ], () => { MR.Game.paused = false; });
    },

    // ---------- 결과 ----------
    bindResults() {
      $('res-again').addEventListener('click', () => this.startWith(State.lastEntries, State.lastConfig));
      $('res-new').addEventListener('click', () => {
        const cfg = Object.assign({}, State.lastConfig, { seed: MR.randomSeed() });
        State.lastConfig = cfg;
        if (State.lastEntries.every(e => !String(e.id).startsWith('q'))) { State.config.seed = cfg.seed; this.saveConfig(); }
        this.startWith(State.lastEntries, cfg);
      });
      $('res-edit').addEventListener('click', () => this.show('setup'));
      $('res-title-btn').addEventListener('click', () => this.show('title'));
      $('res-copy').addEventListener('click', () => this.copyResults());
    },

    showResults(race) {
      const res = race.results();
      this._lastResults = { res, race, cfg: State.lastConfig };
      const isRace = race.mode === 'race';
      const winners = res.filter(r => r.winner);
      $('res-eyebrow').textContent = isRace ? 'RACE RESULT' : 'PICK RESULT';
      $('res-title').textContent = isRace
        ? (winners.length > 1 ? `우승 ${winners.length}명` : `${winners[0].entry.name} 우승`)
        : (winners.length > 1 ? `당첨 ${winners.length}명` : `${winners[0].entry.name} 당첨`);
      const wbox = $('res-winners');
      wbox.className = 'winners' + (winners.length > 2 ? ' many' : '');
      wbox.innerHTML = winners.map(w => `
        <div class="winner">
          <img src="${w.entry.sprites.thumb}" alt="">
          <div><div class="wn">${esc(w.entry.name)}</div>
          <div class="wt">${w.finished ? w.place + '위 · ' + MR.fmtTime(w.time) : w.place + '위 · 진행 ' + Math.round(w.progress * 100) + '%'}</div></div>
        </div>`).join('');
      $('res-list').innerHTML = res.map(r => `
        <li class="${r.winner ? 'win' + (isRace ? ' race-win' : '') : ''}">
          <span class="rk">${r.place}</span><img src="${r.entry.sprites.thumb}" alt="">
          <span class="nm">${esc(r.entry.name)}</span>
          <span class="tm">${r.finished ? MR.fmtTime(r.time) : (isRace ? Math.round(r.progress * 100) + '%' : '미도착')}</span>
        </li>`).join('');
      const cfg = State.lastConfig;
      const lenName = { short: '짧게', normal: '보통', long: '길게' }[cfg.length];
      $('res-seed').textContent = `시드 ${cfg.seed} · ${lenName} · ${isRace ? '레이스' : '꼴찌 뽑기'} · ${res.length}명`;
      $('toasts').innerHTML = '';
      this.show('results');
    },

    async copyResults() {
      const lr = this._lastResults;
      if (!lr) return;
      const isRace = lr.race.mode === 'race';
      const lines = [`구슬 레이스 결과 (시드 ${lr.cfg.seed} · ${isRace ? '레이스' : '꼴찌 뽑기'})`];
      for (const r of lr.res) {
        lines.push(`${r.place}. ${r.entry.name}  ${r.finished ? MR.fmtTime(r.time) : '-'}${r.winner ? (isRace ? '  [우승]' : '  [당첨]') : ''}`);
      }
      const text = lines.join('\n');
      try { await navigator.clipboard.writeText(text); this.toast('결과를 복사했어요'); }
      catch (e) {
        this.modal('결과 텍스트', `<textarea rows="10" style="width:100%" id="copy-ta" readonly>${esc(text)}</textarea>`, [{ label: '닫기', primary: true }]);
        const ta = $('copy-ta'); ta.focus(); ta.select();
      }
    },

    // ---------- 설정 / 도움말 ----------
    openSettings() {
      const s = State.settings;
      const body = `
        <div class="set-row"><label for="st-sound">효과음</label><input type="checkbox" class="switch" id="st-sound" ${s.sound ? 'checked' : ''}></div>
        <div class="set-row"><label for="st-vol">음량</label><input type="range" id="st-vol" min="0" max="1" step="0.05" value="${s.volume}"></div>
        <div class="set-row"><label for="st-slow">결승 슬로모션<small>선두가 결승선에 다가가면 느리게</small></label><input type="checkbox" class="switch" id="st-slow" ${s.slowmo ? 'checked' : ''}></div>
        <div class="set-row"><span><b>이름표</b><small>공 위에 이름을 보여 주는 방식</small></span>
          <div class="seg" id="st-labels" style="min-width:180px">
            <button data-v="auto">자동</button><button data-v="all">항상</button><button data-v="top">상위만</button>
          </div></div>
        <div class="set-row"><span><b>저장된 데이터</b><small>참가자와 업로드한 이미지를 지워요</small></span><button class="btn" id="st-reset" type="button">초기화</button></div>`;
      this.modal('설정', body, [{ label: '닫기', primary: true }]);
      const segLabels = () => $('st-labels').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === s.labels)));
      segLabels();
      $('st-sound').addEventListener('change', (e) => { s.sound = e.target.checked; MR.Sound.enabled = s.sound; MR.Sound.unlock(); this.saveSettings(); });
      $('st-vol').addEventListener('input', (e) => { s.volume = +e.target.value; MR.Sound.setVolume(s.volume); this.saveSettings(); });
      $('st-vol').addEventListener('change', () => { MR.Sound.unlock(); MR.Sound.click(); });
      $('st-slow').addEventListener('change', (e) => { s.slowmo = e.target.checked; this.saveSettings(); });
      $('st-labels').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; s.labels = b.dataset.v; segLabels(); this.saveSettings(); });
      $('st-reset').addEventListener('click', async () => {
        State.participants = [];
        this.saveParticipants();
        await MR.ImageStore.clear();
        this.toast('저장된 참가자를 지웠어요');
      });
    },

    openHelp() {
      this.modal('게임 방법', `
        <ol class="help-list">
          <li><b>시작하기</b>에서 공 이름을 넣고 추가하세요. 아바타를 누르면 새 얼굴을 뽑고, 카메라 버튼으로 사진이나 움직이는 GIF를 올릴 수 있어요.</li>
          <li><b>시드</b>가 코스를 정해요. 같은 시드와 길이를 넣으면 언제나 같은 코스가 나와서 친구에게 공유하기 좋아요.</li>
          <li><b>레이스</b>는 먼저 결승선을 지난 공이 우승, <b>꼴찌 뽑기</b>는 마지막까지 남은 공이 당첨이에요.</li>
          <li>경기 중에는 화면을 끌어서 둘러보고, 공이나 순위표를 누르면 그 공을 따라가요. Ctrl+휠이나 두 손가락으로 확대해요.</li>
          <li>스페이스바로 잠깐 멈출 수 있어요. 오래 끼어 있는 공은 자동으로 살짝 튕겨 줘요.</li>
        </ol>`, [{ label: '알겠어요', primary: true }]);
    },

    // ---------- 공용: 모달 / 토스트 ----------
    modal(title, bodyHTML, actions, onDismiss) {
      $('modal-title').textContent = title;
      $('modal-body').innerHTML = bodyHTML;
      const act = $('modal-actions');
      act.innerHTML = '';
      this._onDismiss = onDismiss || null;
      for (const a of actions) {
        const b = document.createElement('button');
        b.className = 'btn' + (a.primary ? ' btn-primary' : '');
        b.textContent = a.label;
        b.addEventListener('click', () => { this._onDismiss = null; this.closeModal(); if (a.run) a.run(); });
        act.appendChild(b);
      }
      $('modal').hidden = false;
      $('modal').onclick = (e) => { if (e.target.id === 'modal') this.closeModal(); };
    },
    closeModal() {
      if ($('modal').hidden) return;
      $('modal').hidden = true;
      if (this._onDismiss) { const f = this._onDismiss; this._onDismiss = null; f(); }
    },

    toast(text, img) {
      const box = $('toasts');
      const t = document.createElement('div');
      t.className = 'toast';
      t.innerHTML = (img ? `<img src="${img}" alt="">` : '') + `<span>${esc(text)}</span>`;
      box.appendChild(t);
      while (box.children.length > 4) box.removeChild(box.firstChild);
      setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2600);
    },
  };

  MR.UI = UI;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => UI.boot());
    else UI.boot();
  }
})(globalThis.MR = globalThis.MR || {});
