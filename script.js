/**
 * 수업용 두더지 게임 - script.js
 * 교실 현장에서 완벽하게 동작하는 바닐라 자바스크립트 학습용 게임 코어 엔진 및 UI 연동 인터페이스
 */

// -------------------------------------------------------------
// 1. 글로벌 게임 상태 상태 변수 선언
// -------------------------------------------------------------
let gameActive = false;
let isPaused = false;
let score = 0;
let combo = 0;
let maxCombo = 0;
let timeLeft = 45;
let totalTimeConfig = 45;

let gameTimerId = null;
let moleSpawnTimerId = null;
let activeMoles = new Set(); // 현재 화면에 올라와 있는 구멍 인덱스 집합

// 가중치 및 단어 세팅용
let wordsSafeList = [];
let wordsDangerList = [];
let usedSafeWords = new Set();
let usedDangerWords = new Set();

// 오답 현황과 정답 현황 복습 보드 등록용
let registeredHitsSafe = new Set();
let registeredHitsDanger = new Set();

// 타겟 세팅 매개변수
let difficulty = 'normal';
let spawnIntervalTime = 1000; // 두더지 출현 간격
let moleStayDuration = 1800;  // 두더지가 땅 위에서 대기하는 시간
let gridCount = 9;
let heartModeValue = 'infinite';
let currentHearts = 3;
let soundEnabled = true;

// -------------------------------------------------------------
// 2. 오디오 합성 엔진 (Web Audio API) - 외부 다운로드 없이 사운드 완벽 제작
// -------------------------------------------------------------
const AudioEngine = {
  ctx: null,

  init() {
    if (!this.ctx) {
      // 브라우저 정책에 최적화된 오디오 컨텍스트 지연 초기화
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  },

  play(type) {
    if (!soundEnabled) return;
    this.init();
    
    const now = this.ctx.currentTime;
    
    switch (type) {
      case 'start': // 게임 오프닝 소리 - 경쾌한 아르페지오
        const notes = [261.63, 329.63, 392.00, 523.25]; // C4, E4, G4, C5
        notes.forEach((freq, i) => {
          this.tone(freq, 0.15, now + i * 0.08, 'sine');
        });
        break;

      case 'pop': // 두더지가 뿅! 솟아오르는 소리
        this.slideTone(150, 400, 0.1, now, 'triangle');
        break;

      case 'hit-correct': // 정답 두더지를 잡았을 때 - 경쾌하고 은은한 레트로 블립
        this.tone(523.25, 0.05, now, 'sine');
        this.tone(659.25, 0.07, now + 0.04, 'sine');
        this.tone(783.99, 0.15, now + 0.08, 'sine');
        break;

      case 'hit-wrong': // 오답 두더지 - 낮은 사이렌/경고음
        const osc1 = this.ctx.createOscillator();
        const gainNode = this.ctx.createGain();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(160, now);
        osc1.frequency.linearRampToValueAtTime(80, now + 0.3);
        
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.linearRampToValueAtTime(0.01, now + 0.3);
        
        osc1.connect(gainNode);
        gainNode.connect(this.ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.3);
        break;

      case 'combo-milestone': // 대형 콤보 마일스톤 달성 - 강력한 금화음
        this.tone(587.33, 0.06, now, 'sine');
        this.tone(880.00, 0.18, now + 0.06, 'sine');
        break;

      case 'gameover-win': // 최종 성적 최고 등급 - 화려한 팬파레
        const highNotes = [523.25, 659.25, 783.99, 1046.50];
        highNotes.forEach((freq, i) => {
          this.tone(freq, 0.25, now + i * 0.12, 'sine');
        });
        break;

      case 'gameover-lose': // 아쉬운 결과 - 힘 빠지는 소리
        this.slideTone(300, 100, 0.5, now, 'sawtooth');
        break;

      case 'tick': // 카운트다운 타이머 소리
        this.tone(880, 0.03, now, 'sine');
        break;

      case 'finish-whistle': // 게임 종료 시 휘슬소리
        this.slideTone(900, 1100, 0.15, now, 'sine');
        this.slideTone(1100, 1300, 0.25, now + 0.12, 'sine');
        break;
    }
  },

  tone(freq, duration, time, waveType = 'sine') {
    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();
    
    osc.type = waveType;
    osc.frequency.setValueAtTime(freq, time);
    
    gainNode.gain.setValueAtTime(0.12, time);
    gainNode.gain.exponentialRampToValueAtTime(0.001, time + duration);
    
    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    
    osc.start(time);
    osc.stop(time + duration);
  },

  slideTone(freqStart, freqEnd, duration, time, waveType = 'sine') {
    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();
    
    osc.type = waveType;
    osc.frequency.setValueAtTime(freqStart, time);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, time + duration);
    
    gainNode.gain.setValueAtTime(0.15, time);
    gainNode.gain.linearRampToValueAtTime(0.001, time + duration);
    
    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    
    osc.start(time);
    osc.stop(time + duration);
  }
};

// -------------------------------------------------------------
// 3. 교사용 추천 템플릿 데이터 정의
// -------------------------------------------------------------
const templates = {
  grammar: {
    safe: "며칠, 로봇, 설맞이, 오뚝이, 오랫동안, 구레나룻, 넓적하다, 어물쩍, 삼가다, 설렘, 역할, 치켜세우다",
    danger: "몇일, 로보트, 설마지, 오뚜기, 오랜동안, 구렛나루, 넙적하다, 어물쩡, 삼가하다, 설레임, 역활, 추켜세우다"
  },
  english: {
    safe: "run, jump, study, smile, create, speak, dance, think, design, explore, launch, play",
    danger: "apple, school, teacher, laptop, energy, classroom, success, book, forest, desk, river, mountain"
  },
  math: {
    safe: "1, 3, 5, 9, 11, 15, 23, 27, 39, 45, 57, 63, 71, 85, 99",
    danger: "2, 4, 8, 12, 16, 20, 24, 32, 40, 56, 68, 74, 82, 90, 100"
  },
  history: {
    safe: "태조, 정종, 태종, 세종, 문종, 단종, 세조, 예종, 성종, 연산군, 중종, 인종, 명종, 선조, 광해군",
    danger: "태조 왕건, 고려 광종, 고려 성종, 현종, 경종, 목종, 공민왕, 고려 고종, 신돈, 최영, 기황후"
  },
  fruit: {
    safe: "사과, 수박, 복숭아, 딸기, 포도, 바나나, 망고, 오렌지, 키위, 레몬, 파인애플, 체리, 블루베리",
    danger: "브로콜리, 상추, 고추, 당근, 감자, 고구마, 양파, 마늘, 셀러리, 시금치, 피망, 오이, 양배추"
  }
};

// 템플릿 로드 기능 구현
window.loadTemplate = function(key) {
  const t = templates[key];
  if (!t) return;
  
  document.getElementById('words-safe').value = t.safe;
  document.getElementById('words-danger').value = t.danger;
  
  // 성공 피드백 카드로 보여주는 시각 연출
  AudioEngine.play('combo-milestone');
  
  // 선택한 카드 하이라이팅 효과 부여
  document.querySelectorAll('.template-card').forEach(card => {
    card.classList.remove('border-emerald-500/50', 'bg-emerald-600/10', 'text-white');
  });
  
  const selectedEventButton = event.currentTarget;
  if (selectedEventButton) {
    selectedEventButton.classList.add('border-emerald-500/50', 'bg-emerald-600/10', 'text-white');
  }
};

// -------------------------------------------------------------
// 4. 파티클 이펙트 데코레이션 엔진
// -------------------------------------------------------------
const ParticleEngine = {
  container: null,

  init() {
    this.container = document.getElementById('particle-container');
  },

  create(x, y, color = '#10b981', count = 12) {
    this.init();
    for (let i = 0; i < count; i++) {
      const particle = document.createElement('div');
      particle.className = 'game-particle';
      
      // 랜덤한 확산 위치 생성
      const angle = Math.random() * Math.PI * 2;
      const distance = 30 + Math.random() * 60;
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance;
      
      particle.style.setProperty('--dx', `${dx}px`);
      particle.style.setProperty('--dy', `${dy}px`);
      particle.style.left = `${x}px`;
      particle.style.top = `${y}px`;
      particle.style.backgroundColor = color;
      
      // 미세한 불규칙 크기 적용
      const size = 6 + Math.random() * 8;
      particle.style.width = `${size}px`;
      particle.style.height = `${size}px`;
      
      this.container.appendChild(particle);
      
      // 애니메이션 완료 후 마크업 클린업
      setTimeout(() => {
        particle.remove();
      }, 600);
    }
  },

  floatingText(x, y, text, colorClass = 'text-emerald-400') {
    const parent = document.getElementById('game-container');
    const floatEl = document.createElement('div');
    floatEl.className = `floating-point ${colorClass} text-outline select-none pointer-events-none drop-shadow-md`;
    floatEl.textContent = text;
    floatEl.style.left = `${x}px`;
    floatEl.style.top = `${y - 15}px`;
    
    parent.appendChild(floatEl);
    
    setTimeout(() => {
      floatEl.remove();
    }, 800);
  }
};

// -------------------------------------------------------------
// 5. 게임 코어 시나리오 핸들러
// -------------------------------------------------------------

// 로컬 스토리지에 저장된 상위 랭킹 불러오기
function loadLeaderboard() {
  const listData = JSON.parse(localStorage.getItem('whack_words_leaderboard')) || [];
  const table = document.getElementById('leaderboard-table');
  table.innerHTML = '';
  
  if (listData.length === 0) {
    table.innerHTML = `
      <div class="flex-grow flex flex-col items-center justify-center text-slate-500 py-10 selection:bg-transparent">
        <i data-lucide="award" class="w-8 h-8 opacity-40 mb-1"></i>
        <p class="text-xs">등록된 랭킹 기록이 없습니다.</p>
        <p class="text-[10px] mt-0.5">최초 기록에 도전해 보세요!</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }
  
  // 내림차순 정렬
  listData.sort((a, b) => b.score - a.score);
  
  // 상위 10위까지만 표출
  listData.slice(0, 10).forEach((entry, i) => {
    let rankBadge = `${i + 1}`;
    let highlightBg = 'bg-slate-900/40 border-slate-850';
    let textRankColor = 'text-slate-500';
    
    if (i === 0) {
      rankBadge = '🥇';
      highlightBg = 'bg-amber-950/40 border-amber-500/50 shadow-lg';
      textRankColor = 'text-amber-400 font-extrabold';
    } else if (i === 1) {
      rankBadge = '🥈';
      highlightBg = 'bg-slate-950/40 border-slate-700/50';
      textRankColor = 'text-slate-300 font-bold';
    } else if (i === 2) {
      rankBadge = '🥉';
      highlightBg = 'bg-amber-950/20 border-amber-800/30';
      textRankColor = 'text-amber-500 font-bold';
    }
    
    const row = document.createElement('div');
    row.className = `flex items-center justify-between p-3 rounded-xl border ${highlightBg} transition-all`;
    row.innerHTML = `
      <div class="flex items-center gap-2.5">
        <span class="w-6 text-center text-sm ${textRankColor}">${rankBadge}</span>
        <div class="flex flex-col">
          <span class="text-xs font-bold text-slate-200">${escapeHtml(entry.name)}</span>
          <span class="text-[10px] text-slate-500 font-mono">${entry.date || '학급 대회'}</span>
        </div>
      </div>
      <div class="text-right">
        <span class="text-xs font-black text-emerald-400 font-jua">${entry.score}점</span>
        <span class="block text-[8px] text-slate-500 font-mono">콤보: ${entry.combo}회</span>
      </div>
    `;
    table.appendChild(row);
  });
  
  lucide.createIcons();
}

// 시작 서브밋 제어
window.handleStartGame = function(e) {
  e.preventDefault();
  
  // 값 수집
  const rawSafe = document.getElementById('words-safe').value;
  const rawDanger = document.getElementById('words-danger').value;
  
  // 콤마나 쉼표를 기점으로 단어 배열 필터링 정제
  wordsSafeList = rawSafe.split(',').map(w => w.trim()).filter(w => w.length > 0);
  wordsDangerList = rawDanger.split(',').map(w => w.trim()).filter(w => w.length > 0);
  
  if (wordsSafeList.length === 0 || wordsDangerList.length === 0) {
    alert("올바른 단어와 피해야 할 단어를 최소 1개 이상씩 작성해 주세요!");
    return;
  }
  
  // 설정 정보 적용
  totalTimeConfig = parseInt(document.getElementById('setting-time').value, 10);
  timeLeft = totalTimeConfig;
  difficulty = document.getElementById('setting-speed').value;
  gridCount = parseInt(document.getElementById('setting-grid').value, 10);
  heartModeValue = document.getElementById('setting-hearts').value;
  soundEnabled = document.getElementById('setting-sound').value === 'on';
  
  // 난이도에 따른 두더지 반응 속도/출현 속도 격차 적용
  if (difficulty === 'easy') {
    spawnIntervalTime = 1350;
    moleStayDuration = 2200;
  } else if (difficulty === 'hard') {
    spawnIntervalTime = 750;
    moleStayDuration = 1250;
  } else {
    // normal
    spawnIntervalTime = 1000;
    moleStayDuration = 1700;
  }
  
  // 칠판 가이드 보딩 적용
  document.getElementById('guide-safewords').textContent = wordsSafeList.join(', ');
  document.getElementById('guide-dangerwords').textContent = wordsDangerList.join(', ');
  
  // 격자 구멍 판 렌더링
  buildHolesGrid();
  
  // 하트 모드 상태에 따른 초기화
  initHeartBar();

  // 화면 전환 (시작 세팅 가리고 게임판 오픈)
  document.getElementById('screen-setting').classList.add('hidden');
  document.getElementById('screen-game').classList.remove('hidden');
  
  // 카운트다운 시작
  startMatchCountdown();
};

// 격자 구멍 그리기
function buildHolesGrid() {
  const grid = document.getElementById('moles-grid');
  grid.innerHTML = '';
  activeMoles.clear();
  
  // 구멍 개수에 따라 컬럼 정의
  let colsClass = 'grid-cols-3'; // 기본 9개 3x3
  if (gridCount === 6) {
    colsClass = 'grid-cols-2 md:grid-cols-3';
  } else if (gridCount === 12) {
    colsClass = 'grid-cols-3 md:grid-cols-4';
  }
  
  grid.className = `grid w-full gap-4 md:gap-6 max-w-4xl mx-auto ${colsClass}`;
  
  for (let i = 0; i < gridCount; i++) {
    const holeCon = document.createElement('div');
    holeCon.className = 'hole-container w-full aspect-square md:aspect-auto select-none';
    holeCon.innerHTML = `
      <div class="mole-hole relative" id="hole-${i}">
        <!-- 두더지 바디 부분 -->
        <div class="mole" id="mole-${i}" onclick="whackMole(event, ${i})">
          <div class="mole-body">
            <!-- 복잡한 물리 눈 부분 -->
            <div class="mole-eyebrows"></div>
            <div class="mole-eye-left">
              <div class="mole-eye-sparkle"></div>
            </div>
            <div class="mole-eye-right">
              <div class="mole-eye-sparkle"></div>
            </div>
            <!-- 볼 터치 분홍색 -->
            <div class="mole-cheeks mole-cheek-left"></div>
            <div class="mole-cheeks mole-cheek-right"></div>
            <!-- 코와 입 -->
            <div class="mole-nose"></div>
            <div class="mole-mouth"></div>
            
            <!-- 단어가 표기될 말풍선/간판 -->
            <div class="mole-sign" id="mole-sign-${i}">단어</div>
          </div>
        </div>
        <!-- 홀 앞면 구멍 잔디 입체 그림자 -->
        <div class="grass-rim"></div>
      </div>
    `;
    grid.appendChild(holeCon);
  }
}

// 하트(목숨) 막대 구성하기
function initHeartBar() {
  const container = document.getElementById('heart-container');
  const iconsDiv = document.getElementById('heart-icons');
  iconsDiv.innerHTML = '';
  
  if (heartModeValue === 'infinite') {
    container.classList.add('hidden');
    return;
  }
  
  container.classList.remove('hidden');
  currentHearts = parseInt(heartModeValue, 10);
  
  for (let i = 0; i < currentHearts; i++) {
    const span = document.createElement('span');
    span.id = `heart-icon-${i}`;
    span.className = 'text-rose-500 animate-[pulse_2s_infinite]';
    span.innerHTML = `<i data-lucide="heart" class="w-5 h-5 fill-rose-500 text-rose-500"></i>`;
    iconsDiv.appendChild(span);
  }
  
  lucide.createIcons();
}

// 카운트다운 연출
function startMatchCountdown() {
  const overlay = document.getElementById('overlay-countdown');
  const txt = document.getElementById('countdown-text');
  overlay.className = "absolute inset-0 bg-slate-950/90 backdrop-blur-md rounded-3xl flex flex-col items-center justify-center z-50 transition-opacity duration-300";
  overlay.style.opacity = "1";
  overlay.style.display = "flex";
  
  let count = 3;
  txt.textContent = count;
  AudioEngine.play('tick');
  
  const timer = setInterval(() => {
    count--;
    if (count > 0) {
      txt.textContent = count;
      AudioEngine.play('tick');
    } else if (count === 0) {
      txt.textContent = "시작!";
      AudioEngine.play('finish-whistle');
    } else {
      clearInterval(timer);
      overlay.style.opacity = "0";
      setTimeout(() => {
        overlay.style.display = "none";
        // 본격적인 인게임 사이클 기동
        startGameLoop();
      }, 300);
    }
  }, 1000);
}

// -------------------------------------------------------------
// 6. 게임 런타임 루프 및 로직 처리
// -------------------------------------------------------------
function startGameLoop() {
  gameActive = true;
  isPaused = false;
  score = 0;
  combo = 0;
  maxCombo = 0;
  
  registeredHitsSafe.clear();
  registeredHitsDanger.clear();
  
  document.getElementById('game-score').textContent = score;
  updateComboBadge();
  
  // 시각화용 진행 게이지 갱신 초기화
  updateTimerUI();
  
  // 오디오 전송 시작
  AudioEngine.play('start');
  
  // 인게임 시계 가동
  gameTimerId = setInterval(() => {
    if (isPaused) return;
    
    timeLeft--;
    updateTimerUI();
    
    // 타임 아웃 시
    if (timeLeft <= 0) {
      endGame(true); // 시간 초과로 정상 엔드
    }
  }, 1000);
  
  // 두더지 소환 스케줄 가동
  runMoleSpawner();
}

function updateTimerUI() {
  const bar = document.getElementById('progress-time-bar');
  const label = document.getElementById('progress-time-label');
  const percent = (timeLeft / totalTimeConfig) * 100;
  
  bar.style.width = `${percent}%`;
  label.textContent = `${timeLeft}초`;
  
  // 중요성 색상 피드백
  if (percent < 20) {
    bar.className = "bg-gradient-to-r from-red-500 to-rose-600 h-full w-full transition-all duration-200";
    if (timeLeft <= 5) {
      AudioEngine.play('tick'); // 막바지 경고 비프
    }
  } else if (percent < 50) {
    bar.className = "bg-gradient-to-r from-yellow-400 to-amber-500 h-full w-full transition-all duration-200";
  } else {
    bar.className = "bg-gradient-to-r from-emerald-400 to-green-500 h-full w-full transition-all duration-200";
  }
}

// 두더지 소환 기획 코어
function runMoleSpawner() {
  const spawnFrequency = spawnIntervalTime;
  
  moleSpawnTimerId = setInterval(() => {
    if (isPaused || !gameActive) return;
    
    // 동시에 여러 마리가 튀어나올 가능성을 레벨에 따라 상향시킴
    let maxSimultaneous = 1;
    if (difficulty === 'normal') {
      maxSimultaneous = Math.random() > 0.65 ? 2 : 1;
    } else if (difficulty === 'hard') {
      const roll = Math.random();
      maxSimultaneous = roll > 0.8 ? 3 : (roll > 0.4 ? 2 : 1);
    }
    
    for (let sim = 0; sim < maxSimultaneous; sim++) {
      // 보드에 비어 있는 구멍 찾기
      const availableHoles = [];
      for (let i = 0; i < gridCount; i++) {
         if (!activeMoles.has(i)) {
           availableHoles.push(i);
         }
      }
      
      if (availableHoles.length === 0) break;
      
      // 랜덤하게 구멍 선점
      const targetHoleIdx = availableHoles[Math.floor(Math.random() * availableHoles.length)];
      spawnMole(targetHoleIdx);
    }
  }, spawnFrequency);
}

// 단일 두더지 생성
function spawnMole(holeIdx) {
  activeMoles.add(holeIdx);
  
  const moleEl = document.getElementById(`mole-${holeIdx}`);
  const signEl = document.getElementById(`mole-sign-${holeIdx}`);
  
  // 올바른 단어(정답) 조합할지, 오답을 조합할지 난수로 결정 (6:4 비율)
  const isSafeMole = Math.random() < 0.6;
  let word = '';
  
  if (isSafeMole) {
    word = wordsSafeList[Math.floor(Math.random() * wordsSafeList.length)];
    moleEl.dataset.type = 'safe';
    moleEl.parentElement.classList.remove('mole-dangerous');
  } else {
    word = wordsDangerList[Math.floor(Math.random() * wordsDangerList.length)];
    moleEl.dataset.type = 'danger';
    moleEl.parentElement.classList.add('mole-dangerous');
  }
  
  moleEl.dataset.word = word;
  moleEl.dataset.hit = 'false';
  signEl.textContent = word;
  
  // 두더지 올라가는 클래스 주입
  moleEl.classList.add('up');
  moleEl.classList.remove('hit');
  
  // 두더지 출토음 재생
  AudioEngine.play('pop');
  
  // 스스로 제시간에 내려가도록 타이머 수립
  setTimeout(() => {
    // 이미 맞았거나 게임이 끝났다면 패스
    if (!gameActive || isPaused || moleEl.dataset.hit === 'true') return;
    
    // 내려가기 전송
    retractMole(holeIdx);
  }, moleStayDuration);
}

// 두더지 내리기
function retractMole(holeIdx) {
  const moleEl = document.getElementById(`mole-${holeIdx}`);
  if (moleEl) {
    moleEl.classList.remove('up');
  }
  // 일정 딜레이 후 구멍에서 해제 처리
  setTimeout(() => {
    activeMoles.delete(holeIdx);
  }, 250);
}

// -------------------------------------------------------------
// 7. 타격 핸들링 (핵심 기능)
// -------------------------------------------------------------
window.whackMole = function(event, idx) {
  if (!gameActive || isPaused) return;
  
  const moleEl = document.getElementById(`mole-${idx}`);
  if (!moleEl || moleEl.dataset.hit === 'true' || !moleEl.classList.contains('up')) return;
  
  moleEl.dataset.hit = 'true';
  moleEl.classList.add('hit');
  
  const isSafe = moleEl.dataset.type === 'safe';
  const word = moleEl.dataset.word;
  
  // 스크린상의 터치/마우스 위치 구하기
  const rect = moleEl.getBoundingClientRect();
  const hitX = rect.left + rect.width / 2;
  const hitY = rect.top + rect.height / 3;
  
  if (isSafe) {
    // ------------------------------------
    // 정답 두더지 타격시 (+10점)
    // ------------------------------------
    score += 10;
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    
    registeredHitsSafe.add(word);
    
    // 사운드 및 파티클 연출
    AudioEngine.play('hit-correct');
    ParticleEngine.create(event.clientX || hitX, event.clientY || hitY, '#10b981', 14);
    
    let floatBonus = "+10";
    // 5 콤보마다 보너스 점수!
    if (combo % 5 === 0) {
      score += 5;
      floatBonus = `+15 보너스! 🔥`;
      AudioEngine.play('combo-milestone');
    }
    
    ParticleEngine.floatingText(event.clientX || hitX, event.clientY || hitY, floatBonus, 'text-emerald-400');
    
  } else {
    // ------------------------------------
    // 오답 두더지 타격시 (-10점)
    // ------------------------------------
    score = Math.max(0, score - 10); // 점수가 0 이하로 떨어지지 않도록 설정
    combo = 0; // 콤보 리셋
    
    registeredHitsDanger.add(word);
    
    // 사운드 및 이펙트
    AudioEngine.play('hit-wrong');
    ParticleEngine.create(event.clientX || hitX, event.clientY || hitY, '#f43f5e', 16);
    ParticleEngine.floatingText(event.clientX || hitX, event.clientY || hitY, "-10 앗!", 'text-rose-500');
    
    // 하트 차감 처리 적용
    if (heartModeValue !== 'infinite') {
      currentHearts--;
      updateHeartDisplay();
      
      if (currentHearts <= 0) {
        // 하트 소진으로 사망 게임 오버
        endGame(false);
      }
    }
  }
  
  // 점수판 전파
  document.getElementById('game-score').textContent = score;
  updateComboBadge();
  
  // 타격 후 두더지 즉시 회수
  setTimeout(() => {
    retractMole(idx);
  }, 100);
};

// 콤보 뱃지 표현식 제어
function updateComboBadge() {
  const badge = document.getElementById('combo-badge');
  const txt = document.getElementById('combo-text');
  
  if (combo >= 2) {
    badge.classList.remove('hidden');
    badge.classList.add('combo-active');
    txt.textContent = `${combo} COMBO! 🔥`;
    
    // 콤보 전진 흔들림 재적용 유도
    setTimeout(() => {
      badge.classList.remove('combo-active');
    }, 300);
  } else {
    badge.classList.add('hidden');
  }
}

// 하트 모드 상태 차감 렌더링
function updateHeartDisplay() {
  const max = parseInt(heartModeValue, 10);
  for (let i = 0; i < max; i++) {
    const icon = document.getElementById(`heart-icon-${i}`);
    if (icon) {
      if (i < currentHearts) {
         icon.innerHTML = `<i data-lucide="heart" class="w-5 h-5 fill-rose-500 text-rose-500"></i>`;
      } else {
         icon.innerHTML = `<i data-lucide="heart" class="w-5 h-5 text-stone-500 opacity-30"></i>`;
      }
    }
  }
  lucide.createIcons();
}

// -------------------------------------------------------------
// 8. 일시정지 및 포기 처리 모듈
// -------------------------------------------------------------
window.handlePauseGame = function() {
  if (!gameActive) return;
  
  isPaused = !isPaused;
  const overlay = document.getElementById('overlay-pause');
  const btnIcon = document.getElementById('pause-icon');
  
  if (isPaused) {
    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
    btnIcon.setAttribute('data-lucide', 'play');
  } else {
    overlay.classList.add('hidden');
    overlay.classList.remove('flex');
    btnIcon.setAttribute('data-lucide', 'pause');
  }
  
  lucide.createIcons();
  AudioEngine.play('tick');
};

window.handleQuitWarning = function() {
  AudioEngine.play('tick');
  if (confirm("정말 현재 퀴즈를 중단하고 설정 칠판으로 돌아갈까요?")) {
    handleQuitConfirm();
  }
};

window.handleQuitConfirm = function() {
  // 완전 청소 정리
  cleanupGameTimers();
  
  document.getElementById('screen-game').classList.add('hidden');
  document.getElementById('screen-setting').classList.remove('hidden');
  document.getElementById('overlay-pause').classList.add('hidden');
  document.getElementById('overlay-pause').classList.remove('flex');
  
  gameActive = false;
  isPaused = false;
};

function cleanupGameTimers() {
  if (gameTimerId) {
    clearInterval(gameTimerId);
    gameTimerId = null;
  }
  if (moleSpawnTimerId) {
    clearInterval(moleSpawnTimerId);
    moleSpawnTimerId = null;
  }
  
  // 두더지 흔적들 내리기
  for (let i = 0; i < gridCount; i++) {
    const mole = document.getElementById(`mole-${i}`);
    if (mole) {
       mole.classList.remove('up');
    }
  }
}

// -------------------------------------------------------------
// 9. 게임 종료 결과 창 출력 및 분석
// -------------------------------------------------------------
function endGame(completedNormally) {
  cleanupGameTimers();
  gameActive = false;
  
  AudioEngine.play('finish-whistle');
  
  // 성적표 전적 분석 및 평점 산정
  setTimeout(() => {
    displayResultPanel(completedNormally);
  }, 1000);
}

function displayResultPanel(completedNormally) {
  document.getElementById('screen-game').classList.add('hidden');
  document.getElementById('screen-result').classList.remove('hidden');
  
  // 점수에 기인한 평점 산출
  let grade = 'C';
  let motivation = '끝까지 참 잘했어요! 조금만 더 복습해 볼까요? 💪';
  
  if (score >= 150) {
    grade = 'A+';
    motivation = '완벽한 천재입니다! 모든 단어를 통찰하고 완벽히 응징했군요! 🎓👑';
    AudioEngine.play('gameover-win');
  } else if (score >= 100) {
    grade = 'A';
    motivation = '정말 모범적인 실력입니다! 오답을 분별하는 능력이 아주 훌륭해요! 🌟';
    AudioEngine.play('gameover-win');
  } else if (score >= 60) {
    grade = 'B';
    motivation = '좋은 단어 매칭 실력입니다. 조금 더 연습하면 완벽해질 수 있어요! 👍';
    AudioEngine.play('gameover-win');
  } else {
    grade = 'C';
    motivation = completedNormally 
      ? '조금 아쉬운 점수네요! 틀린 오답을 칠판에서 복습하고 다시 도전해 볼까요? 📚'
      : '아쉽게 하트가 바닥났습니다! 차근히 다시 복습하며 단어를 익혀보세요! 💖';
    AudioEngine.play('gameover-lose');
  }
  
  // 결과 패널에 전파
  document.getElementById('result-grade').textContent = grade;
  document.getElementById('result-motivation').textContent = motivation;
  
  document.getElementById('summary-score').textContent = score;
  document.getElementById('summary-combo').textContent = maxCombo;
  
  // 총 맞춘 개수 환산
  const totalCorrectCount = registeredHitsSafe.size;
  const totalIncorrectCount = registeredHitsDanger.size;
  document.getElementById('summary-moles').textContent = `${totalCorrectCount + totalIncorrectCount}마리`;
  
  // 복습 칩 생성
  renderWordChips('list-hit-safe', 'count-hit-safe', registeredHitsSafe, 'bg-emerald-950/80 text-emerald-400 border-emerald-800');
  renderWordChips('list-hit-danger', 'count-hit-danger', registeredHitsDanger, 'bg-rose-950/80 text-rose-300 border-rose-800');
  
  // 랭킹 목록 표출
  loadLeaderboard();
}

function renderWordChips(containerId, countId, wordSet, bgClass) {
  const container = document.getElementById(containerId);
  const counter = document.getElementById(countId);
  container.innerHTML = '';
  
  const arr = Array.from(wordSet);
  counter.textContent = `${arr.length}개`;
  
  if (arr.length === 0) {
    container.innerHTML = `<span class="text-[11px] text-slate-500 italic">없음</span>`;
    return;
  }
  
  arr.forEach(word => {
    const chip = document.createElement('span');
    chip.className = `px-2.5 py-1 text-xs rounded-full border ${bgClass} font-semibold transition-transform hover:scale-105`;
    chip.textContent = word;
    container.appendChild(chip);
  });
}

// 동일 셋팅 재시작
window.handleRestart = function() {
  document.getElementById('screen-result').classList.add('hidden');
  document.getElementById('screen-game').classList.remove('hidden');
  
  timeLeft = totalTimeConfig;
  buildHolesGrid();
  initHeartBar();
  startMatchCountdown();
};

// 재설정하러 처음으로 가기
window.handleReSetup = function() {
  document.getElementById('screen-result').classList.add('hidden');
  document.getElementById('screen-setting').classList.remove('hidden');
};

// -------------------------------------------------------------
// 10. 교실 랭킹 시스템 로직 (localStorage 연동)
// -------------------------------------------------------------
window.saveScoreToLeaderboard = function() {
  const nameInput = document.getElementById('player-name');
  const name = nameInput.value.trim();
  
  if (!name) {
    alert("도전자의 이름 또는 조 이름을 꼭 입력해 주세요!");
    return;
  }
  
  // 저장용 데이터 가열
  const record = {
    name: name,
    score: score,
    combo: maxCombo,
    date: getFormattedCurrentDate()
  };
  
  // 기존 리스트 호출
  const list = JSON.parse(localStorage.getItem('whack_words_leaderboard')) || [];
  
  // 다중 성적 누적 허용
  list.push(record);
  localStorage.setItem('whack_words_leaderboard', JSON.stringify(list));
  
  // 입력창 청소 및 연출 발령
  nameInput.value = '';
  AudioEngine.play('hit-correct');
  
  // 상단 축하 메시지로 전환
  document.getElementById('rank-input-area').innerHTML = `
    <div class="text-center py-2 text-emerald-400 font-bold text-xs animate-[pulse_1s_infinite]">
      🎉 성공적으로 랭킹이 등록되어 칠판에 반영되었습니다!
    </div>
  `;
  
  // 랭킹 리프레쉬
  loadLeaderboard();
};

window.clearLeaderboard = function() {
  if (confirm("정말로 모든 오늘의 학급 랭커 기록을 다 밀어버릴까요? 이 동작은 되돌릴 수 없습니다.")) {
    localStorage.removeItem('whack_words_leaderboard');
    loadLeaderboard();
    
    // 다시 환송용 기본 인풋 재생성
    const inputArea = document.getElementById('rank-input-area');
    inputArea.innerHTML = `
      <label class="block text-xs font-bold text-amber-400">
        🥇 내 기록을 우주 전광판에 등록하세요!
      </label>
      <div class="flex gap-2">
        <input type="text" id="player-name" maxlength="12"
          class="flex-1 px-3 py-2 text-sm border border-slate-800 bg-slate-900 text-slate-100 rounded-xl outline-none focus:ring-1 focus:ring-amber-500"
          placeholder="예: 홍길동, 3조 대표">
        <button onclick="saveScoreToLeaderboard()" class="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold font-jua rounded-xl text-sm transition-colors cursor-pointer flex items-center gap-1 select-none">
          <span>등록</span>
        </button>
      </div>
    `;
    lucide.createIcons();
  }
};

// -------------------------------------------------------------
// 11. 서브 헬퍼 함수들
// -------------------------------------------------------------
function getFormattedCurrentDate() {
  const d = new Date();
  const month = d.getMonth() + 1;
  const date = d.getDate();
  const hour = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${date} - ${hour}:${min}`;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// 최조 페이지 로드 시 랭킹 및 아이콘 활성화
window.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  loadLeaderboard();
});
