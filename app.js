// S24 Ultra Pro Workout & Weight Tracker - Core Application Logic
(function () {
  const STORAGE_KEY = 's24_workout_tracker_data_v2';
  const THEME_KEY = 's24_workout_theme_v1';
  const GOAL_WEIGHT_KEY = 's24_workout_goal_weight_v1';

  // State
  let appData = null;
  let selectedDate = '2026-10-16';
  let activeTab = 'log'; // 'log' | 'stats' | 'calendar' | 'settings'
  let activeCategory = 'all'; // 'all' | 'lower' | 'upper' | 'cardio' | 'done'
  let activeRoutineFilter = 'none'; // 'none' | 'regular' | routine.id
  let activeStatsSubTab = 'weight'; // 'weight' | 'cardio' | 'strength' | 'habit'
  let cardioFilter = 'all'; // 'all' | 'treadmill' | 'running'
  let weightRange = 'ALL'; // '1M' | '3M' | '6M' | '1Y' | 'ALL'
  let selectedExerciseId = 'chest_press';
  let calendarYear = 2026;
  let calendarMonth = 10; // 1-12
  let heatmapYear = 2026;
  let editingExerciseId = null;
  let modalState = null;
  let guideModalState = null; // { mode: 'exercise'|'equipNo'|'catalog', exId, equipNo, section, photoExpanded, fromCatalog }

  // Timer State
  let timerInterval = null;
  let timerSeconds = 0;
  let timerMode = 'rest'; // 'rest' | 'stopwatch'
  let timerRunning = false;
  let timerTarget = 60;

  // Goal weight
  let goalWeight = parseFloat(localStorage.getItem(GOAL_WEIGHT_KEY) || '80.0');

  // Initialize Data
  function loadData() {
    const savedV2 = localStorage.getItem(STORAGE_KEY);
    const savedV1 = localStorage.getItem('s24_workout_tracker_data_v1');
    const saved = savedV2 || savedV1;
    if (saved) {
      try {
        appData = JSON.parse(saved);
        // Also merge any dates recorded in V1 if both existed
        if (savedV2 && savedV1) {
          try {
            const v1Obj = JSON.parse(savedV1);
            if (v1Obj && v1Obj.days) {
              for (const [d, val] of Object.entries(v1Obj.days)) {
                if (!appData.days[d]) appData.days[d] = val;
              }
            }
          } catch (e) {}
        }
        // Always synchronize all 26 apartment gym machines + core exercises from seed
        if (window.INITIAL_WORKOUT_DATA) {
          appData.gymGuide = window.INITIAL_WORKOUT_DATA.gymGuide;
          const seedExercises = JSON.parse(JSON.stringify(window.INITIAL_WORKOUT_DATA.exercises));
          const seedIds = new Set(seedExercises.map((e) => e.id));
          // If user added a custom exercise for 레그프레스 / 다리로 밀기 / 뛰기 / 레그컬, migrate its logs
          const customLegPressIds = (appData.exercises || [])
            .filter((e) => !seedIds.has(e.id) && (e.name.includes('레그프레스') || e.name.includes('다리로 밀기')))
            .map((e) => e.id);
          const customRunningIds = (appData.exercises || [])
            .filter((e) => !seedIds.has(e.id) && (e.name.includes('뛰기') || e.name.includes('러닝')))
            .map((e) => e.id);
          const customLegCurlIds = (appData.exercises || [])
            .filter((e) => !seedIds.has(e.id) && (e.name.includes('레그 컬') || e.name.includes('레그컬') || e.name.includes('무릎 구부리기')))
            .map((e) => e.id);
          const customCalfIds = (appData.exercises || [])
            .filter((e) => !seedIds.has(e.id) && (e.id === 'standing_calf_raise' || e.name.includes('카프 레이즈') || e.name.includes('카프레이즈')))
            .map((e) => e.id);
          if ((customLegPressIds.length > 0 || customRunningIds.length > 0 || customLegCurlIds.length > 0 || customCalfIds.length > 0) && appData.days) {
            for (const dayVal of Object.values(appData.days)) {
              if (dayVal && dayVal.r) {
                for (const cid of customLegPressIds) {
                  if (dayVal.r[cid] && !dayVal.r['leg_press_machine']) {
                    dayVal.r['leg_press_machine'] = dayVal.r[cid];
                  }
                }
                for (const cid of customRunningIds) {
                  if (dayVal.r[cid] && !dayVal.r['running']) {
                    dayVal.r['running'] = dayVal.r[cid];
                  }
                }
                for (const cid of customLegCurlIds) {
                  if (dayVal.r[cid] && !dayVal.r['leg_curl']) {
                    dayVal.r['leg_curl'] = dayVal.r[cid];
                  }
                }
                for (const cid of customCalfIds) {
                  if (dayVal.r[cid] && !dayVal.r['reverse_v_squat']) {
                    dayVal.r['reverse_v_squat'] = dayVal.r[cid];
                  }
                  delete dayVal.r[cid];
                }
              }
            }
          }
          const customExercises = (appData.exercises || []).filter(
            (e) =>
              !seedIds.has(e.id) &&
              e.id !== 'standing_calf_raise' &&
              !customLegPressIds.includes(e.id) &&
              !customRunningIds.includes(e.id) &&
              !customLegCurlIds.includes(e.id) &&
              !customCalfIds.includes(e.id)
          );
          appData.exercises = [...seedExercises, ...customExercises];

          if (!appData.days) appData.days = {};
          const needLegPressTsvSync = !localStorage.getItem('s24_leg_press_tsv_applied_20261024c');
          for (const [d, val] of Object.entries(window.INITIAL_WORKOUT_DATA.days)) {
            if (!appData.days[d]) {
              appData.days[d] = JSON.parse(JSON.stringify(val));
            } else {
              if (!appData.days[d].r) appData.days[d].r = {};
              if (val.r) {
                for (const [exId, exRaw] of Object.entries(val.r)) {
                  if (!appData.days[d].r[exId]) {
                    appData.days[d].r[exId] = exRaw;
                  }
                }
              }
              if (needLegPressTsvSync) {
                if (val.r && val.r['leg_press_machine']) {
                  appData.days[d].r['leg_press_machine'] = val.r['leg_press_machine'];
                } else {
                  delete appData.days[d].r['leg_press_machine'];
                }
              }
              if (appData.days[d].w === null || appData.days[d].w === undefined) {
                appData.days[d].w = val.w;
              }
            }
          }
          if (needLegPressTsvSync) {
            localStorage.setItem('s24_leg_press_tsv_applied_20261024c', '1');
          }
        }
        saveData();
      } catch (e) {
        console.error('Failed to parse saved data, using seed', e);
        appData = JSON.parse(JSON.stringify(window.INITIAL_WORKOUT_DATA));
      }
    } else if (window.INITIAL_WORKOUT_DATA) {
      appData = JSON.parse(JSON.stringify(window.INITIAL_WORKOUT_DATA));
      saveData();
    } else {
      appData = { version: '1.0.0', defaultRepsPerSet: 10, exercises: [], days: {} };
    }

    // Determine initial date: today's local date if >= 2026-10-16, or latest recorded date
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;
    selectedDate = todayStr;
    calendarYear = yyyy;
    calendarMonth = now.getMonth() + 1;
    heatmapYear = yyyy;
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    } catch (e) {
      console.error('Failed to save data to localStorage', e);
    }
  }

  function vibrate(ms = 15) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (e) {}
    }
  }

  // Per-exercise reps per set (레그 익스텐션 = 세트당 5회, 나머지 웨이트 기본 10회)
  function getRepsPerSet(exId) {
    if (exId === 'leg_extension') return 5;
    const ex = appData?.exercises?.find((e) => e.id === exId);
    if (ex && ex.repsPerSet) return ex.repsPerSet;
    return appData?.defaultRepsPerSet || 10;
  }

  // Korean Weekends & Public Holidays (2024~2031 KASI-verified + Fixed Solar & Substitute Holidays)
  const OFFICE_REST_EX_IDS = new Set(['office_pushup', 'office_squat', 'office_stairs']);
  const KR_FIXED_SOLAR_HOLIDAYS = {
    '01-01': '신정',
    '03-01': '삼일절',
    '05-01': '근로자의 날',
    '05-05': '어린이날',
    '06-06': '현충일',
    '08-15': '광복절',
    '10-03': '개천절',
    '10-09': '한글날',
    '12-25': '성탄절'
  };
  const KR_SUB_ELIGIBLE_SOLAR = ['03-01', '05-05', '08-15', '10-03', '10-09', '12-25'];
  const KR_SPECIAL_HOLIDAYS = {
    // 2024
    '2024-02-09': '설날 연휴', '2024-02-10': '설날', '2024-02-11': '설날 연휴', '2024-02-12': '설날 대체공휴일',
    '2024-04-10': '국회의원 선거일', '2024-05-06': '어린이날 대체공휴일', '2024-05-15': '부처님오신날',
    '2024-09-16': '추석 연휴', '2024-09-17': '추석', '2024-09-18': '추석 연휴', '2024-10-01': '국군의 날 임시공휴일',
    // 2025
    '2025-01-27': '설날 임시공휴일', '2025-01-28': '설날 연휴', '2025-01-29': '설날', '2025-01-30': '설날 연휴',
    '2025-03-03': '삼일절 대체공휴일', '2025-05-05': '어린이날·부처님오신날', '2025-05-06': '대체공휴일',
    '2025-06-03': '대통령 선거일',
    '2025-10-05': '추석 연휴', '2025-10-06': '추석', '2025-10-07': '추석 연휴', '2025-10-08': '추석 대체공휴일',
    // 2026
    '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴',
    '2026-03-02': '삼일절 대체공휴일', '2026-05-24': '부처님오신날', '2026-05-25': '부처님오신날 대체공휴일',
    '2026-06-03': '지방선거일', '2026-08-17': '광복절 대체공휴일',
    '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴', '2026-10-05': '개천절 대체공휴일',
    // 2027
    '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '설날 대체공휴일',
    '2027-05-13': '부처님오신날', '2027-08-16': '광복절 대체공휴일',
    '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
    '2027-10-04': '개천절 대체공휴일', '2027-10-11': '한글날 대체공휴일', '2027-12-27': '성탄절 대체공휴일',
    // 2028
    '2028-01-26': '설날 연휴', '2028-01-27': '설날', '2028-01-28': '설날 연휴',
    '2028-04-12': '국회의원 선거일', '2028-05-02': '부처님오신날',
    '2028-10-02': '추석 연휴', '2028-10-03': '추석·개천절', '2028-10-04': '추석 연휴', '2028-10-05': '대체공휴일',
    // 2029
    '2029-02-12': '설날 연휴', '2029-02-13': '설날', '2029-02-14': '설날 연휴',
    '2029-05-07': '어린이날 대체공휴일', '2029-05-20': '부처님오신날', '2029-05-21': '부처님오신날 대체공휴일',
    '2029-09-21': '추석 연휴', '2029-09-22': '추석', '2029-09-23': '추석 연휴', '2029-09-24': '추석 대체공휴일',
    // 2030
    '2030-02-02': '설날 연휴', '2030-02-03': '설날', '2030-02-04': '설날 연휴', '2030-02-05': '설날 대체공휴일',
    '2030-05-06': '어린이날 대체공휴일', '2030-05-09': '부처님오신날', '2030-06-12': '지방선거일',
    '2030-09-11': '추석 연휴', '2030-09-12': '추석', '2030-09-13': '추석 연휴',
    // 2031
    '2031-01-22': '설날 연휴', '2031-01-23': '설날', '2031-01-24': '설날 연휴',
    '2031-03-03': '삼일절 대체공휴일', '2031-05-28': '부처님오신날',
    '2031-09-30': '추석 연휴', '2031-10-01': '추석', '2031-10-02': '추석 연휴'
  };

  function getKoreanHolidayInfo(dateStr) {
    if (!dateStr) return { isOffDay: false, isWeekend: false, isHoliday: false, label: '', dow: 1 };
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    const mmdd = dateStr.slice(5);

    let holidayName = KR_SPECIAL_HOLIDAYS[dateStr] || KR_FIXED_SOLAR_HOLIDAYS[mmdd] || '';

    // Generic solar substitute holiday fallback for Mondays (if a solar statutory holiday fell on Sat/Sun)
    if (!holidayName && dow === 1) {
      for (const delta of [-1, -2]) {
        const prevDt = new Date(y, m - 1, d + delta);
        if (prevDt.getFullYear() === y) {
          const pMmdd = `${String(prevDt.getMonth() + 1).padStart(2, '0')}-${String(prevDt.getDate()).padStart(2, '0')}`;
          if (KR_SUB_ELIGIBLE_SOLAR.includes(pMmdd)) {
            holidayName = `${KR_FIXED_SOLAR_HOLIDAYS[pMmdd]} 대체공휴일`;
            break;
          }
        }
      }
    }

    const isWeekend = dow === 0 || dow === 6;
    const isHoliday = Boolean(holidayName);
    const isOffDay = isWeekend || isHoliday;
    const label = holidayName || (dow === 0 ? '일요일' : (dow === 6 ? '토요일' : ''));
    return { isOffDay, isWeekend, isHoliday, label, dow };
  }

  // Cell Parser (matches Python validation 100%)
  function parseWorkoutCell(rawVal, exType, exId = '') {
    if (!rawVal) return null;
    const s = String(rawVal).trim();
    if (!s) return null;

    if (s === '단백질보충') {
      return { status: 'tag', tag: '단백질보충', raw: s, display: '단백질보충' };
    }

    const painKeywords = ['통증', '감기', '병원', '진료', '한의원', '검진'];
    if (painKeywords.some((k) => s.includes(k))) {
      if (s.startsWith('X(') && s.endsWith(')')) {
        return { status: 'skip', note: s.slice(2, -1), raw: s, display: `미실시 (${s.slice(2, -1)})` };
      }
      return { status: 'pain', note: s, raw: s, display: s };
    }

    if (s === 'X' || s === '장비고장' || s === '장비수리' || s.startsWith('X(')) {
      const note = s.startsWith('X(') ? s.slice(2, -1) : (s !== 'X' ? s : '');
      return { status: 'skip', note, raw: s, display: note ? `X (${note})` : '미실시 (X)' };
    }

    const restKeywords = ['휴식', '여행', '출장', '연휴', '설날'];
    if (restKeywords.some((k) => s.includes(k))) {
      return { status: 'rest', note: s, raw: s, display: s };
    }

    if (exType === 'check') {
      if (s === 'O') return { status: 'done', sets: 1, raw: s, display: '완료 (O)' };
      if (s === '4가지') return { status: 'done', sets: 4, raw: s, display: '4가지 완료' };
      return { status: 'done', sets: 1, raw: s, display: s };
    }

    if (exType === 'cardio_dist') {
      if (s === 'O') {
        return { status: 'done', minutes: 0, distanceKm: 0, speedKmh: 0, sets: 1, raw: s, display: '완료 (O)' };
      }
      const innerStr = (s.startsWith('O(') && s.endsWith(')')) ? s.slice(2, -1).trim() : s;
      let minutes = 0;
      let distanceKm = 0;

      const minMatch = innerStr.match(/(\d+(?:\.\d+)?)\s*분/);
      const secMatch = innerStr.match(/(\d+)\s*초/);
      const kmMatch = innerStr.match(/(\d+(?:\.\d+)?)\s*(?:km|킬로|k)/i);
      const mMatch = !kmMatch ? innerStr.match(/(\d+(?:\.\d+)?)\s*m\b/i) : null;

      if (minMatch || kmMatch || mMatch || secMatch) {
        if (minMatch) minutes += parseFloat(minMatch[1]);
        if (secMatch) minutes += Math.round((parseInt(secMatch[1], 10) / 60) * 10) / 10;
        if (kmMatch) distanceKm = parseFloat(kmMatch[1]);
        else if (mMatch) distanceKm = Math.round((parseFloat(mMatch[1]) / 1000) * 100) / 100;
      } else {
        const nums = (innerStr.match(/\d+(?:\.\d+)?/g) || []).map(Number);
        if (nums.length >= 2) {
          minutes = nums[0];
          distanceKm = nums[1];
        } else if (nums.length === 1) {
          if (innerStr.includes('.')) distanceKm = nums[0];
          else minutes = nums[0];
        }
      }

      minutes = Math.round(minutes * 10) / 10;
      distanceKm = Math.round(distanceKm * 100) / 100;
      const speedKmh = (minutes > 0 && distanceKm > 0)
        ? Math.round((distanceKm / (minutes / 60)) * 10) / 10
        : 0;

      const dispParts = [];
      if (minutes > 0) dispParts.push(`${minutes}분`);
      if (distanceKm > 0) dispParts.push(`${distanceKm}km`);
      const disp = dispParts.length > 0
        ? `${dispParts.join(' · ')}${speedKmh ? ` (${speedKmh}km/h)` : ''}`
        : innerStr;

      return {
        status: 'done',
        minutes,
        distanceKm,
        speedKmh,
        sets: 1,
        raw: s,
        display: disp
      };
    }

    if (exType === 'stairs') {
      if (s === 'O') return { status: 'done', count: 1, sets: 1, raw: s, display: '완료 (O)' };
      const c = parseFloat(s);
      if (!isNaN(c)) {
        if (c === 0) return { status: 'skip', count: 0, raw: s, display: '0회' };
        return { status: 'done', count: c, sets: 1, raw: s, display: `${c}회 등반` };
      }
      return { status: 'done', count: 1, sets: 1, raw: s, display: s };
    }

    const inner = (s.startsWith('O(') && s.endsWith(')')) ? s.slice(2, -1).trim() : s;

    if (exType === 'time') {
      if (inner.includes('/')) {
        const parts = inner.split('/').map((x) => parseInt(x.trim(), 10)).filter((n) => !isNaN(n));
        const totalSec = parts.reduce((a, b) => a + b, 0);
        const maxSec = parts.length ? Math.max(...parts) : 0;
        return {
          status: 'done',
          durations: parts,
          totalSec,
          maxSec,
          sets: parts.length,
          raw: s,
          display: `${parts.join('초 / ')}초 (총 ${totalSec}초)`
        };
      }
      const m = inner.match(/^(\d+)\s+(\d+)$/);
      if (m) {
        const sec = parseInt(m[1], 10);
        const cnt = parseInt(m[2], 10);
        const parts = Array(cnt).fill(sec);
        return {
          status: 'done',
          durations: parts,
          totalSec: sec * cnt,
          maxSec: sec,
          sets: cnt,
          raw: s,
          display: `${sec}초 × ${cnt}회 (총 ${sec * cnt}초)`
        };
      }
      const singleSec = parseInt(inner, 10);
      if (!isNaN(singleSec)) {
        return {
          status: 'done',
          durations: [singleSec],
          totalSec: singleSec,
          maxSec: singleSec,
          sets: 1,
          raw: s,
          display: `${singleSec}초 완료`
        };
      }
    }

    if (exType === 'multi_reps') {
      if (s === 'O') {
        return {
          status: 'done',
          repList: [50, 30, 50, 30, 30],
          sets: 5,
          totalReps: 190,
          raw: s,
          display: '완료 (O)'
        };
      }
      if (inner.includes('/') || inner.includes(',')) {
        const parts = inner.split(/[\/,]/).map((x) => parseInt(x.trim(), 10)).filter((n) => !isNaN(n) && n > 0);
        if (parts.length > 0) {
          const totalReps = parts.reduce((a, b) => a + b, 0);
          return {
            status: 'done',
            repList: parts,
            sets: parts.length,
            totalReps,
            raw: s,
            display: `${parts.join('/')}회 (총 ${totalReps}회)`
          };
        }
      }
      const m = inner.match(/^(\d+)\s+(\d+)$/);
      if (m) {
        const rCnt = parseInt(m[1], 10);
        const sCnt = parseInt(m[2], 10);
        const parts = Array(sCnt).fill(rCnt);
        return {
          status: 'done',
          repList: parts,
          sets: sCnt,
          totalReps: rCnt * sCnt,
          raw: s,
          display: `${rCnt}회 × ${sCnt}세트 (총 ${rCnt * sCnt}회)`
        };
      }
      const single = parseInt(inner, 10);
      if (!isNaN(single) && single > 0) {
        return {
          status: 'done',
          repList: [single],
          sets: 1,
          totalReps: single,
          raw: s,
          display: `${single}회 완료`
        };
      }
      return { status: 'done', repList: [50, 30, 50, 30, 30], sets: 5, totalReps: 190, raw: s, display: s };
    }

    if (exType === 'reps') {
      if (inner.includes(',')) {
        const parts = inner.split(',').map((x) => parseInt(x.trim(), 10)).filter((n) => !isNaN(n));
        const totalReps = parts.reduce((a, b) => a + b, 0);
        return {
          status: 'done',
          reps: parts.length ? Math.max(...parts) : 10,
          sets: parts.length,
          totalReps,
          raw: s,
          display: `${parts.join('/')}회 (총 ${totalReps}회)`
        };
      }
      const m = inner.match(/^(\d+)\s+(\d+)$/);
      if (m) {
        const rCnt = parseInt(m[1], 10);
        const sCnt = parseInt(m[2], 10);
        return {
          status: 'done',
          reps: rCnt,
          sets: sCnt,
          totalReps: rCnt * sCnt,
          raw: s,
          display: `${rCnt}회 × ${sCnt}세트`
        };
      }
    }

    // Weight Exercises
    const repsPerSet = getRepsPerSet(exId);
    if (s === 'O') {
      return { status: 'done', maxWeight: null, sets: 3, volume: 0, items: [], raw: s, display: '완료 (O)' };
    }

    if (inner.includes('무부하')) {
      const m = inner.match(/(\d+)/);
      const cnt = m ? parseInt(m[1], 10) : 5;
      return {
        status: 'done',
        maxWeight: 0,
        isBodyweight: true,
        sets: cnt,
        volume: 0,
        items: [{ w: 0, c: cnt, tag: '무부하' }],
        raw: s,
        display: `무부하(맨몸) ${cnt}회`
      };
    }

    if (inner.includes('Sets')) {
      const mw = inner.match(/(\d+)k/);
      const w = mw ? parseInt(mw[1], 10) : null;
      return {
        status: 'done',
        maxWeight: w,
        sets: 3,
        volume: w ? w * 3 * repsPerSet : 0,
        items: [{ w: w || 0, c: 3, tag: '' }],
        raw: s,
        display: w ? `${w}kg · 3회` : '3세트 완료'
      };
    }

    if (inner === 'R 25 2 20 2') {
      return {
        status: 'done',
        maxWeight: 25,
        sets: 4,
        volume: (25 * 2 + 20 * 2) * repsPerSet,
        items: [{ w: 25, c: 2, tag: 'R' }, { w: 20, c: 2, tag: 'R' }],
        raw: s,
        display: 'R 25kg 2회, 20kg 2회'
      };
    }

    const items = [];
    const parts = inner.split(',').map((p) => p.trim()).filter(Boolean);
    for (let p of parts) {
      let tag = '';
      if (p.startsWith('R ')) { tag = 'R'; p = p.slice(2).trim(); }
      else if (p.startsWith('왼팔')) { tag = '왼팔'; p = p.slice(2).trim(); }
      else if (p.startsWith('왼')) { tag = '왼'; p = p.slice(1).trim(); }
      else if (p.startsWith('뒤')) { tag = '뒤'; p = p.slice(1).trim(); }
      else if (p.startsWith('앞')) { tag = '앞'; p = p.slice(1).trim(); }

      if (p.includes('/')) {
        const nums = (p.match(/\d+/g) || []).map((n) => parseInt(n, 10));
        nums.forEach((wVal) => items.push({ w: wVal, c: 1, tag }));
      } else {
        const nums = (p.match(/\d+/g) || []).map((n) => parseInt(n, 10));
        if (nums.length === 1) {
          items.push({ w: nums[0], c: 3, tag });
        } else if (nums.length >= 2) {
          const wVal = nums[0];
          const cVal = nums[1];
          if ((exId === 'hip_abduction' || exId === 'leg_press_machine') && cVal >= 20) {
            items.push({ w: wVal, c: Math.round(cVal / repsPerSet), reps: cVal, tag });
          } else {
            items.push({ w: wVal, c: cVal, tag });
          }
        }
      }
    }

    if (items.length > 0) {
      const maxWeight = Math.max(...items.map((i) => i.w));
      const sets = items.reduce((acc, i) => acc + i.c, 0);
      const volume = items.reduce((acc, i) => acc + (i.reps ? i.w * i.reps : i.w * i.c * repsPerSet), 0);
      const disp = items.map((i) => {
        const prefix = i.tag ? `${i.tag} ` : '';
        if (i.reps) return `${prefix}${i.w}kg ${i.reps}회`;
        if (repsPerSet !== 10) return `${prefix}${i.w}kg ${i.c}세트(세트당 ${repsPerSet}회)`;
        return `${prefix}${i.w}kg ${i.c}회`;
      }).join(', ');
      return {
        status: 'done',
        maxWeight,
        sets,
        volume,
        items,
        raw: s,
        display: disp
      };
    }

    return { status: 'done', raw: s, display: s };
  }

  // Effective raw workout value: every active exercise defaults to '휴식' when unrecorded
  function getEffectiveWorkoutRaw(dayObj, ex) {
    const stored = dayObj?.r?.[ex.id];
    if (stored !== undefined && stored !== null && String(stored).trim() !== '') {
      return String(stored).trim();
    }
    return ex?.archived ? '' : '휴식';
  }

  function getDefaultFallbackPreset(ex) {
    if (!ex) return 'O';
    if (ex.defaultPreset) return ex.defaultPreset;
    if (ex.type === 'cardio_dist') return ex.id === 'running' ? 'O(20분 3.0km)' : 'O(30분 2.5km)';
    if (ex.type === 'multi_reps') return 'O(50/30/50/30/30)';
    if (ex.type === 'check') return 'O';
    if (ex.type === 'stairs') return '5';
    if (ex.type === 'time') return 'O(60)';
    if (ex.type === 'reps') return '10 3';
    return 'O(40 3)';
  }

  // Helper: Get latest completed record (with date & parsed details) for an exercise
  function getLatestDoneRecordForExercise(exId, beforeDate = '9999-12-31') {
    const ex = appData.exercises.find((e) => e.id === exId);
    if (!ex) return null;
    const sortedDates = Object.keys(appData.days).sort();

    const scan = (maxDate) => {
      let latest = null;
      let latestDetailed = null;
      for (let i = sortedDates.length - 1; i >= 0; i--) {
        const d = sortedDates[i];
        if (d > maxDate) continue;
        const raw = appData.days[d]?.r?.[exId];
        if (!raw) continue;
        const parsed = parseWorkoutCell(raw, ex.type, ex.id);
        if (parsed && parsed.status === 'done') {
          if (!latest) latest = { date: d, raw, parsed };
          let isDetailed = false;
          if (ex.type === 'weight') {
            isDetailed = Boolean(parsed.items && parsed.items.length > 0);
          } else if (ex.type === 'cardio_dist') {
            isDetailed = Boolean(parsed.minutes > 0 || parsed.distanceKm > 0);
          } else if (ex.type === 'time') {
            isDetailed = Boolean(parsed.durations && parsed.durations.length > 0);
          } else if (ex.type === 'multi_reps') {
            isDetailed = Boolean(parsed.repList && parsed.repList.length > 0 && raw !== 'O');
          } else if (ex.type === 'reps') {
            isDetailed = Boolean(parsed.reps && parsed.sets);
          } else if (ex.type === 'stairs') {
            isDetailed = Boolean(raw !== 'O' && parsed.count > 0);
          } else {
            isDetailed = true;
          }
          if (isDetailed) {
            latestDetailed = { date: d, raw, parsed };
            break;
          }
        }
      }
      return { latest, latestDetailed };
    };

    let res = scan(beforeDate);
    if (!res.latest && beforeDate !== '9999-12-31') {
      res = scan('9999-12-31');
    }
    return {
      latest: res.latest,
      latestDetailed: res.latestDetailed,
      fallbackPreset: getDefaultFallbackPreset(ex)
    };
  }

  // Helper: Get latest done record raw string for an exercise before or on date
  function getLatestPresetForExercise(exId, beforeDate = '9999-12-31') {
    const ex = appData.exercises.find((e) => e.id === exId);
    if (!ex) return 'O';
    const info = getLatestDoneRecordForExercise(exId, beforeDate);
    if (!info) return getDefaultFallbackPreset(ex);
    if (ex.type === 'cardio_dist') {
      if (info.latestDetailed) return info.latestDetailed.raw;
      return info.fallbackPreset;
    }
    if (info.latestDetailed) return info.latestDetailed.raw;
    if (info.latest) return info.latest.raw;
    return info.fallbackPreset;
  }

  function diffDateDays(fromDateStr, toDateStr) {
    if (!fromDateStr || !toDateStr) return null;
    const [y1, m1, d1] = fromDateStr.split('-').map(Number);
    const [y2, m2, d2] = toDateStr.split('-').map(Number);
    const t1 = Date.UTC(y1, m1 - 1, d1);
    const t2 = Date.UTC(y2, m2 - 1, d2);
    return Math.round((t2 - t1) / 86400000);
  }

  function buildModalStateFromParsed(ex, parsed, fallbackParsed) {
    if (ex.type === 'weight') {
      let items = [{ w: 40, c: 3, tag: '' }];
      if (parsed && parsed.status === 'done' && parsed.items && parsed.items.length > 0) {
        items = JSON.parse(JSON.stringify(parsed.items));
      } else if (fallbackParsed && fallbackParsed.items && fallbackParsed.items.length > 0) {
        items = JSON.parse(JSON.stringify(fallbackParsed.items));
      }
      return { type: 'weight', items };
    }
    if (ex.type === 'time') {
      let durations = [60];
      if (parsed && parsed.status === 'done' && parsed.durations && parsed.durations.length > 0) {
        durations = [...parsed.durations];
      } else if (fallbackParsed && fallbackParsed.durations && fallbackParsed.durations.length > 0) {
        durations = [...fallbackParsed.durations];
      }
      return { type: 'time', durations };
    }
    if (ex.type === 'multi_reps') {
      let repList = [50, 30, 50, 30, 30];
      if (parsed && parsed.status === 'done' && parsed.repList && parsed.repList.length > 0) {
        repList = [...parsed.repList];
      } else if (fallbackParsed && fallbackParsed.repList && fallbackParsed.repList.length > 0) {
        repList = [...fallbackParsed.repList];
      }
      return { type: 'multi_reps', repList };
    }
    if (ex.type === 'reps') {
      let reps = 10, sets = 3;
      if (parsed && parsed.status === 'done' && parsed.reps) {
        reps = parsed.reps;
        sets = parsed.sets || 3;
      } else if (fallbackParsed && fallbackParsed.reps) {
        reps = fallbackParsed.reps;
        sets = fallbackParsed.sets || 3;
      }
      return { type: 'reps', reps, sets };
    }
    if (ex.type === 'stairs') {
      let count = 5;
      if (parsed && parsed.status === 'done' && parsed.raw !== 'O' && parsed.count) {
        count = parsed.count;
      } else if (fallbackParsed && fallbackParsed.raw !== 'O' && fallbackParsed.count) {
        count = fallbackParsed.count;
      } else if (parsed && parsed.status === 'done' && parsed.count) {
        count = parsed.count;
      }
      return { type: 'stairs', count };
    }
    if (ex.type === 'cardio_dist') {
      let minutes = ex.id === 'running' ? 20 : 30;
      let distanceKm = ex.id === 'running' ? 3.0 : 2.5;
      if (parsed && parsed.status === 'done' && (parsed.minutes > 0 || parsed.distanceKm > 0)) {
        minutes = parsed.minutes;
        distanceKm = parsed.distanceKm;
      } else if (fallbackParsed && (fallbackParsed.minutes > 0 || fallbackParsed.distanceKm > 0)) {
        minutes = fallbackParsed.minutes;
        distanceKm = fallbackParsed.distanceKm;
      }
      return { type: 'cardio_dist', minutes, distanceKm };
    }
    return { type: 'check' };
  }

  // Get top frequent done values for quick chips in modal
  function getFrequentRecordsForExercise(exId, limit = 5) {
    const ex = appData.exercises.find((e) => e.id === exId);
    if (!ex) return [];
    const counts = {};
    const sortedDates = Object.keys(appData.days).sort();
    // Weight recent records higher
    sortedDates.slice(-180).forEach((d) => {
      const raw = appData.days[d]?.r?.[exId];
      if (!raw) return;
      const p = parseWorkoutCell(raw, ex.type, ex.id);
      if (p && p.status === 'done') {
        counts[raw] = (counts[raw] || 0) + 1;
      }
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map((x) => x[0]);
  }

  // Get all-time PR for exercise
  function getExercisePR(exId) {
    const ex = appData.exercises.find((e) => e.id === exId);
    if (!ex) return null;
    let maxW = 0;
    let maxSec = 0;
    let doneDays = 0;
    let hasBodyweightDip = false;
    let maxMinutes = 0;
    let maxDistKm = 0;
    let totalMinutes = 0;
    let totalDistKm = 0;
    let maxSpeedKmh = 0;
    let recordedDistDays = 0;
    let maxTotalReps = 0;
    let sumTotalReps = 0;
    for (const d of Object.keys(appData.days)) {
      const raw = appData.days[d]?.r?.[exId];
      if (!raw) continue;
      const p = parseWorkoutCell(raw, ex.type, ex.id);
      if (p && p.status === 'done') {
        doneDays++;
        if (ex.type === 'weight') {
          if (p.isBodyweight) hasBodyweightDip = true;
          if (p.maxWeight !== null && p.maxWeight > maxW) maxW = p.maxWeight;
        } else if (ex.type === 'time' && p.totalSec > maxSec) {
          maxSec = p.totalSec;
        } else if (ex.type === 'cardio_dist') {
          if (p.minutes > 0 || p.distanceKm > 0) recordedDistDays++;
          if (p.minutes > maxMinutes) maxMinutes = p.minutes;
          if (p.distanceKm > maxDistKm) maxDistKm = p.distanceKm;
          if (p.speedKmh > maxSpeedKmh) maxSpeedKmh = p.speedKmh;
          totalMinutes += p.minutes || 0;
          totalDistKm += p.distanceKm || 0;
        } else if (ex.type === 'multi_reps' || ex.type === 'reps') {
          const tr = p.totalReps || 0;
          if (tr > maxTotalReps) maxTotalReps = tr;
          sumTotalReps += tr;
        }
      }
    }
    totalMinutes = Math.round(totalMinutes * 10) / 10;
    totalDistKm = Math.round(totalDistKm * 100) / 100;
    return { maxW, maxSec, doneDays, hasBodyweightDip, maxMinutes, maxDistKm, totalMinutes, totalDistKm, maxSpeedKmh, recordedDistDays, maxTotalReps, sumTotalReps };
  }

  // Format Date Korean
  function formatKoreanDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    const dow = days[dt.getDay()];
    return { y, m, d, dow, full: `${y}. ${String(m).padStart(2, '0')}. ${String(d).padStart(2, '0')} (${dow})` };
  }

  function shiftDate(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + deltaDays);
    const ny = dt.getFullYear();
    const nm = String(dt.getMonth() + 1).padStart(2, '0');
    const nd = String(dt.getDate()).padStart(2, '0');
    return `${ny}-${nm}-${nd}`;
  }

  function ensureDayObject(dateStr) {
    if (!appData.days[dateStr]) {
      appData.days[dateStr] = { w: null, r: {}, t: [] };
    }
    if (!appData.days[dateStr].r) appData.days[dateStr].r = {};
    if (!appData.days[dateStr].t) appData.days[dateStr].t = [];
    return appData.days[dateStr];
  }

  // Weight helpers
  function getWeightContext(dateStr) {
    const sortedDates = Object.keys(appData.days)
      .filter((d) => appData.days[d]?.w !== null && appData.days[d]?.w !== undefined)
      .sort();

    const currentW = appData.days[dateStr]?.w ?? null;
    let prevW = null;
    let prevDate = null;
    for (let i = sortedDates.length - 1; i >= 0; i--) {
      if (sortedDates[i] < dateStr) {
        prevW = appData.days[sortedDates[i]].w;
        prevDate = sortedDates[i];
        break;
      }
    }

    // 7-day moving average up to dateStr
    const recent7 = sortedDates.filter((d) => d <= dateStr).slice(-7).map((d) => appData.days[d].w);
    const avg7 = recent7.length ? (recent7.reduce((a, b) => a + b, 0) / recent7.length) : null;

    // Last 14 weights for mini sparkline
    const recent14 = sortedDates.filter((d) => d <= dateStr).slice(-14).map((d) => ({
      date: d,
      w: appData.days[d].w
    }));

    const allWeights = sortedDates.map((d) => appData.days[d].w);
    const maxW = allWeights.length ? Math.max(...allWeights) : 90.5;
    const minW = allWeights.length ? Math.min(...allWeights) : 77.2;

    return { currentW, prevW, prevDate, avg7, recent14, maxW, minW };
  }

  // Expose actions to window for inline event handlers
  window.AppActions = {
    setTab(tab) {
      vibrate(10);
      activeTab = tab;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    setDate(newDate) {
      if (!newDate) return;
      vibrate(10);
      selectedDate = newDate;
      const [y, m] = newDate.split('-').map(Number);
      calendarYear = y;
      calendarMonth = m;
      renderApp();
    },
    shiftSelectedDate(delta) {
      vibrate(10);
      selectedDate = shiftDate(selectedDate, delta);
      renderApp();
    },
    goToday() {
      vibrate(15);
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      selectedDate = `${yyyy}-${mm}-${dd}`;
      renderApp();
    },
    adjustWeight(delta) {
      vibrate(12);
      const dayObj = ensureDayObject(selectedDate);
      const ctx = getWeightContext(selectedDate);
      const base = dayObj.w !== null && dayObj.w !== undefined ? dayObj.w : (ctx.prevW || 82.35);
      dayObj.w = Math.round((base + delta) * 100) / 100;
      saveData();
      renderApp();
    },
    saveWeightInput() {
      const inp = document.getElementById('direct-weight-input');
      if (!inp) return;
      const val = parseFloat(inp.value);
      const dayObj = ensureDayObject(selectedDate);
      if (isNaN(val) || val <= 20 || val >= 250) {
        dayObj.w = null;
      } else {
        dayObj.w = Math.round(val * 100) / 100;
      }
      vibrate(20);
      saveData();
      showToast(dayObj.w ? `${selectedDate} 몸무게 ${dayObj.w}kg 저장 완료!` : '몸무게 기록이 초기화되었습니다.');
      renderApp();
    },
    setCategory(cat) {
      vibrate(10);
      activeCategory = cat;
      if (cat !== 'all') activeRoutineFilter = 'none';
      renderApp();
    },
    setRoutineFilter(rId) {
      vibrate(12);
      if (activeRoutineFilter === rId) {
        activeRoutineFilter = 'none';
      } else {
        activeRoutineFilter = rId;
        activeCategory = 'all';
      }
      renderApp();
    },
    openExerciseGuide(exId, fromCatalog = false) {
      vibrate(15);
      const ex = appData.exercises.find((e) => e.id === exId);
      if (!ex) return;
      if (!ex.guide && !ex.equipNo) {
        window.AppActions.openExerciseModal(exId);
        return;
      }
      guideModalState = {
        mode: 'exercise',
        exId,
        equipNo: ex.equipNo || null,
        section: guideModalState?.section || 'all',
        photoExpanded: false,
        fromCatalog
      };
      renderGuideModal();
    },
    openEquipNoGuide(no, fromCatalog = true) {
      vibrate(15);
      const matchedEx = appData.exercises.find((e) => e.equipNo === no && !e.archived);
      guideModalState = {
        mode: 'equipNo',
        exId: matchedEx ? matchedEx.id : null,
        equipNo: no,
        section: guideModalState?.section || 'all',
        photoExpanded: false,
        fromCatalog
      };
      renderGuideModal();
    },
    openGymCatalog(section = 'all') {
      vibrate(15);
      guideModalState = {
        mode: 'catalog',
        section,
        photoExpanded: false
      };
      renderGuideModal();
    },
    setCatalogSection(sec) {
      vibrate(10);
      if (!guideModalState) guideModalState = { mode: 'catalog', section: sec };
      else {
        guideModalState.mode = 'catalog';
        guideModalState.section = sec;
      }
      renderGuideModal();
    },
    toggleGuidePhotoExpand() {
      if (!guideModalState) return;
      guideModalState.photoExpanded = !guideModalState.photoExpanded;
      renderGuideModal();
    },
    closeGuideModal() {
      guideModalState = null;
      const el = document.getElementById('guide-modal-container');
      if (el) el.innerHTML = '';
    },
    jumpFromGuideToRecord(exId) {
      window.AppActions.closeGuideModal();
      if (exId) {
        if (activeTab !== 'log') {
          activeTab = 'log';
          renderApp();
        }
        window.AppActions.openExerciseModal(exId);
      }
    },
    applyRoutineFromCatalog(rId) {
      vibrate(15);
      window.AppActions.closeGuideModal();
      activeTab = 'log';
      activeCategory = 'all';
      activeRoutineFilter = rId;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('선택한 추천 루틴 순서로 운동 목록이 정렬되었습니다!');
    },
    quickToggleDone(exId) {
      // Open input modal pre-filled with the last set info so user can confirm or adjust before saving
      window.AppActions.openExerciseModal(exId);
    },
    quickSetRest(exId) {
      vibrate(12);
      const ex = appData.exercises.find((e) => e.id === exId);
      const dayObj = ensureDayObject(selectedDate);
      const hasSeedEntry = Boolean(window.INITIAL_WORKOUT_DATA?.days?.[selectedDate]?.r?.[exId]);
      if (hasSeedEntry) {
        dayObj.r[exId] = '휴식';
      } else {
        delete dayObj.r[exId];
      }
      saveData();
      if (ex) showToast(`${ex.shortName}: 휴식(기본값)으로 변경됨`);
      renderApp();
    },
    applyDayTag(tag) {
      vibrate(15);
      const dayObj = ensureDayObject(selectedDate);
      const idx = dayObj.t.indexOf(tag);
      if (idx >= 0) {
        dayObj.t.splice(idx, 1);
      } else {
        dayObj.t.push(tag);
      }
      // If batch rest tag clicked, mark corresponding non-completed exercises with that tag
      if (tag === '휴식' || tag === '하체 휴식' || tag === '상체 휴식') {
        appData.exercises.forEach((ex) => {
          if (ex.archived) return;
          if (ex.category === 'cardio' && ex.id !== 'hanging') return;
          if (tag === '하체 휴식' && ex.category !== 'lower') return;
          if (tag === '상체 휴식' && ex.category !== 'upper') return;
          const curRaw = dayObj.r[ex.id];
          if (!curRaw || curRaw === '휴식') {
            dayObj.r[ex.id] = tag;
          }
        });
        showToast(`미완료 운동에 '${tag}' 일괄 적용 완료!`);
      }
      saveData();
      renderApp();
    },
    openExerciseModal(exId) {
      vibrate(15);
      editingExerciseId = exId;
      const ex = appData.exercises.find((e) => e.id === exId);
      if (!ex) return;
      const dayObj = ensureDayObject(selectedDate);
      const storedRaw = dayObj.r[exId] || '';
      const todayParsed = storedRaw ? parseWorkoutCell(storedRaw, ex.type, ex.id) : null;
      const lastInfo = getLatestDoneRecordForExercise(exId, shiftDate(selectedDate, -1));
      const fallbackParsed = parseWorkoutCell(lastInfo?.fallbackPreset || getDefaultFallbackPreset(ex), ex.type, ex.id);
      const lastPreferredParsed = lastInfo?.latestDetailed?.parsed || lastInfo?.latest?.parsed || null;

      if (todayParsed && todayParsed.status === 'done') {
        modalState = buildModalStateFromParsed(ex, todayParsed, lastPreferredParsed || fallbackParsed);
      } else {
        modalState = buildModalStateFromParsed(ex, lastPreferredParsed, fallbackParsed);
      }
      modalState.rawInput = storedRaw;
      renderModal();
    },
    modalApplyLastSet() {
      vibrate(12);
      if (!editingExerciseId) return;
      const ex = appData.exercises.find((e) => e.id === editingExerciseId);
      if (!ex) return;
      const lastInfo = getLatestDoneRecordForExercise(editingExerciseId, shiftDate(selectedDate, -1));
      const fallbackParsed = parseWorkoutCell(lastInfo?.fallbackPreset || getDefaultFallbackPreset(ex), ex.type, ex.id);
      const lastPreferredParsed = lastInfo?.latestDetailed?.parsed || lastInfo?.latest?.parsed || null;
      const prevRawInput = modalState?.rawInput || '';
      modalState = buildModalStateFromParsed(ex, lastPreferredParsed, fallbackParsed);
      modalState.rawInput = prevRawInput;
      showToast('마지막 세트 정보를 불러왔습니다.');
      renderModal();
    },
    closeModal() {
      editingExerciseId = null;
      modalState = null;
      const el = document.getElementById('modal-container');
      if (el) el.innerHTML = '';
    },
    modalAdjustWeight(idx, delta) {
      vibrate(10);
      if (!modalState || !modalState.items[idx]) return;
      modalState.items[idx].w = Math.max(0, (modalState.items[idx].w || 0) + delta);
      if (modalState.items[idx].w > 0 && modalState.items[idx].tag === '무부하') {
        modalState.items[idx].tag = '';
      }
      renderModal();
    },
    modalAdjustSets(idx, delta) {
      vibrate(10);
      if (!modalState || !modalState.items[idx]) return;
      modalState.items[idx].c = Math.max(1, (modalState.items[idx].c || 1) + delta);
      renderModal();
    },
    modalToggleTag(idx, tagVal) {
      vibrate(10);
      if (!modalState || !modalState.items[idx]) return;
      if (modalState.items[idx].tag === tagVal) {
        modalState.items[idx].tag = '';
      } else {
        modalState.items[idx].tag = tagVal;
        if (tagVal === '무부하') modalState.items[idx].w = 0;
      }
      renderModal();
    },
    modalAddSetGroup() {
      vibrate(12);
      if (!modalState || !modalState.items) return;
      const last = modalState.items[modalState.items.length - 1] || { w: 40, c: 2, tag: '' };
      modalState.items.push({ w: last.w + 5, c: last.c, tag: last.tag });
      renderModal();
    },
    modalRemoveSetGroup(idx) {
      vibrate(12);
      if (!modalState || !modalState.items || modalState.items.length <= 1) return;
      modalState.items.splice(idx, 1);
      renderModal();
    },
    modalAdjustDuration(idx, delta) {
      vibrate(10);
      if (!modalState || !modalState.durations) return;
      modalState.durations[idx] = Math.max(5, modalState.durations[idx] + delta);
      renderModal();
    },
    modalAddDuration() {
      vibrate(12);
      if (!modalState || !modalState.durations) return;
      modalState.durations.push(20);
      renderModal();
    },
    modalRemoveDuration(idx) {
      vibrate(12);
      if (!modalState || !modalState.durations || modalState.durations.length <= 1) return;
      modalState.durations.splice(idx, 1);
      renderModal();
    },
    modalAdjustReps(field, delta) {
      vibrate(10);
      if (!modalState) return;
      modalState[field] = Math.max(1, (modalState[field] || 1) + delta);
      renderModal();
    },
    modalAdjustMultiRep(idx, delta) {
      vibrate(10);
      if (!modalState || !modalState.repList) return;
      modalState.repList[idx] = Math.max(5, (modalState.repList[idx] || 30) + delta);
      renderModal();
    },
    modalAddMultiRep(val = 30) {
      vibrate(12);
      if (!modalState || !modalState.repList) return;
      modalState.repList.push(val);
      renderModal();
    },
    modalRemoveMultiRep(idx) {
      vibrate(12);
      if (!modalState || !modalState.repList || modalState.repList.length <= 1) return;
      modalState.repList.splice(idx, 1);
      renderModal();
    },
    modalResetMultiRepPreset(arr) {
      vibrate(12);
      if (!modalState) return;
      modalState.repList = [...arr];
      renderModal();
    },
    modalAdjustCardioTime(delta) {
      vibrate(10);
      if (!modalState) return;
      const minInput = document.getElementById('modal-cardio-min-input');
      const distInput = document.getElementById('modal-cardio-dist-input');
      if (minInput) modalState.minutes = parseFloat(minInput.value) || 0;
      if (distInput) modalState.distanceKm = parseFloat(distInput.value) || 0;
      modalState.minutes = Math.max(0, Math.round((modalState.minutes + delta) * 10) / 10);
      renderModal();
    },
    modalSetCardioTime(val) {
      vibrate(10);
      if (!modalState) return;
      const distInput = document.getElementById('modal-cardio-dist-input');
      if (distInput) modalState.distanceKm = parseFloat(distInput.value) || 0;
      modalState.minutes = Math.max(0, parseFloat(val) || 0);
      renderModal();
    },
    modalAdjustCardioDist(delta) {
      vibrate(10);
      if (!modalState) return;
      const minInput = document.getElementById('modal-cardio-min-input');
      const distInput = document.getElementById('modal-cardio-dist-input');
      if (minInput) modalState.minutes = parseFloat(minInput.value) || 0;
      if (distInput) modalState.distanceKm = parseFloat(distInput.value) || 0;
      modalState.distanceKm = Math.max(0, Math.round((modalState.distanceKm + delta) * 100) / 100);
      renderModal();
    },
    modalSetCardioDist(val) {
      vibrate(10);
      if (!modalState) return;
      const minInput = document.getElementById('modal-cardio-min-input');
      if (minInput) modalState.minutes = parseFloat(minInput.value) || 0;
      modalState.distanceKm = Math.max(0, parseFloat(val) || 0);
      renderModal();
    },
    setCardioFilter(flt) {
      vibrate(10);
      cardioFilter = flt;
      renderApp();
    },
    modalSaveStructured() {
      vibrate(20);
      if (!editingExerciseId || !modalState) return;
      const ex = appData.exercises.find((e) => e.id === editingExerciseId);
      const dayObj = ensureDayObject(selectedDate);
      let rawStr = 'O';

      if (modalState.type === 'weight') {
        const parts = modalState.items.map((it) => {
          if (it.tag === '무부하' || (ex.id === 'dipping' && it.w === 0)) {
            return `무부하 ${it.c}`;
          }
          const pfx = it.tag ? `${it.tag} ` : '';
          return `${pfx}${it.w} ${it.c}`;
        });
        rawStr = `O(${parts.join(', ')})`;
      } else if (modalState.type === 'time') {
        rawStr = `O(${modalState.durations.join('/')})`;
      } else if (modalState.type === 'multi_reps') {
        rawStr = `O(${modalState.repList.join('/')})`;
      } else if (modalState.type === 'reps') {
        rawStr = `${modalState.reps} ${modalState.sets}`;
      } else if (modalState.type === 'stairs') {
        rawStr = String(modalState.count);
      } else if (modalState.type === 'cardio_dist') {
        const minInput = document.getElementById('modal-cardio-min-input');
        const distInput = document.getElementById('modal-cardio-dist-input');
        const mVal = minInput ? Math.max(0, Math.round((parseFloat(minInput.value) || 0) * 10) / 10) : modalState.minutes;
        const dVal = distInput ? Math.max(0, Math.round((parseFloat(distInput.value) || 0) * 100) / 100) : modalState.distanceKm;
        const parts = [];
        if (mVal > 0) parts.push(`${mVal}분`);
        if (dVal > 0) parts.push(`${dVal}km`);
        rawStr = parts.length > 0 ? `O(${parts.join(' ')})` : 'O';
      }

      dayObj.r[editingExerciseId] = rawStr;
      saveData();
      showToast(`${ex.shortName}: ${rawStr} 저장됨!`);
      window.AppActions.closeModal();
      renderApp();
    },
    modalSaveDirectString(rawStr) {
      vibrate(20);
      if (!editingExerciseId) return;
      const ex = appData.exercises.find((e) => e.id === editingExerciseId);
      const dayObj = ensureDayObject(selectedDate);
      if (!rawStr) {
        const hasSeedEntry = Boolean(window.INITIAL_WORKOUT_DATA?.days?.[selectedDate]?.r?.[editingExerciseId]);
        if (hasSeedEntry) {
          dayObj.r[editingExerciseId] = '휴식';
        } else {
          delete dayObj.r[editingExerciseId];
        }
        showToast(`${ex.shortName}: 휴식(기본값)으로 초기화됨`);
      } else {
        dayObj.r[editingExerciseId] = rawStr;
        showToast(`${ex.shortName}: ${rawStr} 저장됨!`);
      }
      saveData();
      window.AppActions.closeModal();
      renderApp();
    },

    // Timer & Stopwatch Actions
    startRestTimer(sec) {
      vibrate(20);
      clearInterval(timerInterval);
      timerMode = 'rest';
      timerTarget = sec;
      timerSeconds = sec;
      timerRunning = true;
      updateTimerUI();
      timerInterval = setInterval(() => {
        timerSeconds--;
        if (timerSeconds <= 0) {
          timerSeconds = 0;
          timerRunning = false;
          clearInterval(timerInterval);
          vibrate([200, 100, 200, 100, 300]);
          showToast('⏰ 휴식 시간 종료! 다음 세트를 시작하세요 💪');
        }
        updateTimerUI();
      }, 1000);
    },
    toggleStopwatch() {
      vibrate(15);
      if (timerRunning && timerMode === 'stopwatch') {
        timerRunning = false;
        clearInterval(timerInterval);
        updateTimerUI();
      } else {
        clearInterval(timerInterval);
        if (timerMode !== 'stopwatch') timerSeconds = 0;
        timerMode = 'stopwatch';
        timerRunning = true;
        updateTimerUI();
        timerInterval = setInterval(() => {
          timerSeconds++;
          updateTimerUI();
        }, 1000);
      }
    },
    resetTimer() {
      vibrate(10);
      clearInterval(timerInterval);
      timerRunning = false;
      timerSeconds = 0;
      updateTimerUI();
    },
    saveStopwatchToHanging() {
      if (timerSeconds < 5) {
        showToast('최소 5초 이상 측정 후 기록해주세요.');
        return;
      }
      vibrate(25);
      const secRounded = Math.round(timerSeconds / 5) * 5 || timerSeconds;
      const dayObj = ensureDayObject(selectedDate);
      const cur = dayObj.r['hanging'];
      const p = cur ? parseWorkoutCell(cur, 'time', 'hanging') : null;
      let durations = [secRounded];
      if (p && p.status === 'done' && p.durations) {
        durations = [...p.durations, secRounded];
      }
      dayObj.r['hanging'] = `O(${durations.join('/')})`;
      saveData();
      window.AppActions.resetTimer();
      showToast(`🐒 매달리기 ${dayObj.r['hanging']} 자동 기록 완료!`);
      renderApp();
    },

    // Stats Actions
    setStatsSubTab(sub) {
      vibrate(10);
      activeStatsSubTab = sub;
      renderApp();
    },
    setWeightRange(rng) {
      vibrate(10);
      weightRange = rng;
      renderApp();
    },
    setSelectedExercise(exId) {
      vibrate(10);
      selectedExerciseId = exId;
      renderApp();
    },
    updateGoalWeight() {
      const inp = document.getElementById('goal-weight-input');
      if (!inp) return;
      const v = parseFloat(inp.value);
      if (!isNaN(v) && v >= 40 && v <= 150) {
        goalWeight = v;
        localStorage.setItem(GOAL_WEIGHT_KEY, String(v));
        showToast(`목표 체중 ${v}kg 설정 완료!`);
        renderApp();
      }
    },

    // Calendar Actions
    shiftCalendarMonth(delta) {
      vibrate(10);
      calendarMonth += delta;
      if (calendarMonth > 12) { calendarMonth = 1; calendarYear++; }
      if (calendarMonth < 1) { calendarMonth = 12; calendarYear--; }
      renderApp();
    },
    selectCalendarDay(dateStr) {
      vibrate(12);
      selectedDate = dateStr;
      renderApp();
    },
    setHeatmapYear(yr) {
      vibrate(10);
      heatmapYear = yr;
      renderApp();
    },

    // Settings / Data Management Actions
    addNewExercise() {
      const nameEl = document.getElementById('new-ex-name');
      const partEl = document.getElementById('new-ex-part');
      const catEl = document.getElementById('new-ex-cat');
      const typeEl = document.getElementById('new-ex-type');
      const iconEl = document.getElementById('new-ex-icon');
      if (!nameEl || !nameEl.value.trim()) {
        showToast('운동 이름을 입력해주세요.');
        return;
      }
      const name = nameEl.value.trim();
      const id = 'custom_' + Date.now();
      appData.exercises.push({
        id,
        row: appData.exercises.length + 7,
        name,
        shortName: name,
        category: catEl ? catEl.value : 'upper',
        part: partEl && partEl.value.trim() ? partEl.value.trim() : '전신',
        type: typeEl ? typeEl.value : 'weight',
        icon: iconEl ? iconEl.value : '🏋️',
        unit: typeEl && typeEl.value === 'time' ? '초' : ((typeEl && (typeEl.value === 'reps' || typeEl.value === 'multi_reps')) ? '회' : 'kg')
      });
      saveData();
      showToast(`'${name}' 종목이 추가되었습니다!`);
      renderApp();
    },
    exportCSV() {
      vibrate(20);
      const dates = Object.keys(appData.days).sort();
      const headers = ['날짜', '요일', '몸무게(kg)', '메모/컨디션', ...appData.exercises.map((e) => e.name)];
      const rows = [headers.join(',')];
      const dowNames = ['일', '월', '화', '수', '목', '금', '토'];
      for (const d of dates) {
        const info = appData.days[d];
        const [yy, mm, dd] = d.split('-').map(Number);
        const dow = dowNames[new Date(yy, mm - 1, dd).getDay()];
        const w = info.w !== null && info.w !== undefined ? info.w : '';
        const tags = (info.t || []).join('/');
        const cols = [
          d,
          dow,
          w,
          `"${tags.replace(/"/g, '""')}"`,
          ...appData.exercises.map((e) => {
            const v = getEffectiveWorkoutRaw(info, e);
            return v.includes(',') ? `"${v}"` : v;
          })
        ];
        rows.push(cols.join(','));
      }
      const csvContent = '\uFEFF' + rows.join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `운동일지_몸무게_${selectedDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('엑셀(CSV) 파일 다운로드가 시작되었습니다!');
    },
    exportJSON() {
      vibrate(20);
      const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `S24_운동일지_백업_${selectedDate}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('전체 데이터 백업(JSON) 완료!');
    },
    importJSON(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const imported = JSON.parse(e.target.result);
          if (imported && imported.days) {
            appData = imported;
            saveData();
            showToast('백업 데이터가 성공적으로 복원되었습니다!');
            renderApp();
          } else {
            showToast('유효하지 않은 백업 파일입니다.');
          }
        } catch (err) {
          showToast('파일을 읽는 중 오류가 발생했습니다.');
        }
      };
      reader.readAsText(file);
    },
    resetToSeedData() {
      if (!confirm('초기 엑셀 데이터(2024.03~2026.10) 상태로 복구하시겠습니까?')) return;
      localStorage.removeItem(STORAGE_KEY);
      loadData();
      saveData();
      showToast('원본 엑셀 데이터로 초기화되었습니다.');
      renderApp();
    }
  };

  function showToast(msg) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.classList.add('fade-out');
      setTimeout(() => el.remove(), 300);
    }, 2200);
  }

  function updateTimerUI() {
    const bar = document.getElementById('timer-live-display');
    if (!bar) return;
    const mins = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
    const secs = String(timerSeconds % 60).padStart(2, '0');
    bar.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="timer-dot ${timerRunning ? 'active' : ''}"></span>
          <span class="font-bold text-xs text-emerald-400">${timerMode === 'rest' ? '휴식 타이머' : '매달리기 측정'}</span>
          <span class="font-mono text-lg font-extrabold tracking-wider text-white">${mins}:${secs}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="AppActions.startRestTimer(60)" class="timer-chip">60초</button>
          <button onclick="AppActions.startRestTimer(90)" class="timer-chip">90초</button>
          <button onclick="AppActions.toggleStopwatch()" class="timer-chip ${timerMode === 'stopwatch' && timerRunning ? 'active-sw' : ''}">
            ${timerMode === 'stopwatch' && timerRunning ? '⏸ 정지' : '🐒 측정'}
          </button>
          ${timerMode === 'stopwatch' && timerSeconds >= 5 ? `<button onclick="AppActions.saveStopwatchToHanging()" class="timer-chip save-sw">기록반영</button>` : ''}
          ${timerSeconds > 0 ? `<button onclick="AppActions.resetTimer()" class="timer-chip reset">✕</button>` : ''}
        </div>
      </div>
    `;
  }

  // Render Modal for Exercise Set Editing
  function renderModal() {
    const container = document.getElementById('modal-container');
    if (!container) return;
    if (!editingExerciseId || !modalState) {
      container.innerHTML = '';
      return;
    }
    const ex = appData.exercises.find((e) => e.id === editingExerciseId);
    const pr = getExercisePR(editingExerciseId);
    const freqList = getFrequentRecordsForExercise(editingExerciseId, 6);
    const currentRaw = appData.days[selectedDate]?.r?.[editingExerciseId] || '';
    const todayParsed = currentRaw ? parseWorkoutCell(currentRaw, ex.type, ex.id) : null;
    const isEditingDone = Boolean(todayParsed && todayParsed.status === 'done');

    const lastInfo = getLatestDoneRecordForExercise(editingExerciseId, shiftDate(selectedDate, -1));
    const lastRec = lastInfo?.latest || null;
    const lastDetailed = lastInfo?.latestDetailed || null;
    const fallbackPreset = lastInfo?.fallbackPreset || getDefaultFallbackPreset(ex);
    const fallbackParsed = parseWorkoutCell(fallbackPreset, ex.type, ex.id);

    let lastSetBannerHTML = '';
    if (lastRec) {
      const lastDtFmt = formatKoreanDate(lastRec.date).full;
      const dDiff = diffDateDays(lastRec.date, selectedDate);
      const diffLabel = dDiff === 1 ? '어제' : (dDiff > 1 ? `${dDiff}일 전` : (dDiff === 0 ? '오늘' : (dDiff < 0 ? `${Math.abs(dDiff)}일 후` : '')));
      const lastDisplayText = lastRec.parsed?.display || lastRec.raw;
      let lastSubNote = '';
      if (isEditingDone) {
        lastSubNote = '직전 수행 기록 (현재 오늘 기록 수정 중)';
      } else if (lastDetailed && lastDetailed.date !== lastRec.date) {
        lastSubNote = `최근 상세 세트 (${lastDetailed.date}): ${lastDetailed.parsed?.display || lastDetailed.raw} 자동 반영됨`;
      } else if (!lastDetailed && (ex.type === 'cardio_dist' || ex.type === 'weight' || ex.type === 'stairs')) {
        lastSubNote = `상세 세트 기록 없음 · 기본값(${fallbackParsed?.display || fallbackPreset}) 표시 중`;
      } else {
        lastSubNote = '입력창에 마지막 세트 정보가 자동 반영되었습니다';
      }
      const canApplyLast = modalState.type !== 'check' && Boolean(lastDetailed || lastRec);

      lastSetBannerHTML = `
        <div class="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/35 mb-3.5">
          <div class="flex items-center justify-between gap-2 mb-1">
            <span class="text-xs font-extrabold text-cyan-300">📌 마지막 세트 정보</span>
            <span class="text-[11px] font-bold text-slate-300">${lastDtFmt}${diffLabel ? ` · ${diffLabel}` : ''}</span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-black text-white break-keep">${lastDisplayText}</div>
              <div class="text-[11px] text-slate-400 mt-0.5 break-keep">${lastSubNote}</div>
            </div>
            ${canApplyLast ? `
              <button onclick="AppActions.modalApplyLastSet()" class="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-extrabold shrink-0">
                ↺ 불러오기
              </button>
            ` : ''}
          </div>
        </div>
      `;
    } else {
      lastSetBannerHTML = `
        <div class="p-3 rounded-2xl bg-slate-900/90 border border-slate-700/70 mb-3.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-slate-300">📌 마지막 세트 정보</span>
            <span class="text-[11px] text-slate-400">첫 기록</span>
          </div>
          <div class="text-xs text-slate-400 mt-1 break-keep">
            이전 완료 기록이 없어 기본 세트(<strong class="text-slate-200">${fallbackParsed?.display || fallbackPreset}</strong>)로 시작합니다.
          </div>
        </div>
      `;
    }

    let bodyHTML = '';
    if (modalState.type === 'weight') {
      bodyHTML = `
        <div class="space-y-3 mb-4">
          ${modalState.items.map((it, idx) => `
            <div class="modal-set-box">
              <div class="flex items-center justify-between mb-2">
                <span class="text-xs font-bold text-emerald-400">세트 그룹 #${idx + 1}</span>
                <div class="flex items-center gap-1">
                  ${ex.id === 'dipping' ? `
                    <button onclick="AppActions.modalToggleTag(${idx}, '무부하')" class="tag-chip ${it.tag === '무부하' ? 'selected' : ''}">무부하(맨몸)</button>
                  ` : ''}
                  ${(ex.id === 'front_fly' || ex.id === 'lat_pulldown') ? `
                    <button onclick="AppActions.modalToggleTag(${idx}, 'R')" class="tag-chip ${it.tag === 'R' ? 'selected' : ''}">R (리버스)</button>
                  ` : ''}
                  <button onclick="AppActions.modalToggleTag(${idx}, '왼팔')" class="tag-chip ${it.tag === '왼팔' ? 'selected' : ''}">왼팔</button>
                  ${modalState.items.length > 1 ? `
                    <button onclick="AppActions.modalRemoveSetGroup(${idx})" class="text-xs text-rose-400 px-2 py-0.5 rounded bg-rose-500/10">삭제</button>
                  ` : ''}
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <div class="stepper-card">
                  <div class="text-xs text-slate-400 mb-1">무게 (kg)</div>
                  <div class="flex items-center justify-between">
                    <button onclick="AppActions.modalAdjustWeight(${idx}, -5)" class="step-btn">-5</button>
                    <span class="text-xl font-black text-white">${it.tag === '무부하' ? '무부하' : `${it.w}<small class="text-xs font-normal text-slate-400">kg</small>`}</span>
                    <button onclick="AppActions.modalAdjustWeight(${idx}, 5)" class="step-btn">+5</button>
                  </div>
                </div>
                <div class="stepper-card">
                  <div class="text-xs text-slate-400 mb-1">세트 수 (세트당 ${getRepsPerSet(ex.id)}회)</div>
                  <div class="flex items-center justify-between">
                    <button onclick="AppActions.modalAdjustSets(${idx}, -1)" class="step-btn">-1</button>
                    <span class="text-xl font-black text-emerald-400">${it.c}<small class="text-xs font-normal text-slate-400">회</small></span>
                    <button onclick="AppActions.modalAdjustSets(${idx}, 1)" class="step-btn">+1</button>
                  </div>
                </div>
              </div>
            </div>
          `).join('')}
          <button onclick="AppActions.modalAddSetGroup()" class="w-full py-2.5 rounded-xl border border-dashed border-slate-600 text-slate-300 text-sm font-semibold hover:border-emerald-500">
            + 다른 무게 세트 추가 (예: 35kg 2회, 40kg 3회)
          </button>
        </div>
      `;
    } else if (modalState.type === 'time') {
      const totalSec = modalState.durations.reduce((a, b) => a + b, 0);
      bodyHTML = `
        <div class="space-y-2.5 mb-4">
          <div class="text-xs text-slate-400 flex justify-between">
            <span>세트별 매달리기 시간 (초)</span>
            <span class="text-emerald-400 font-bold">총 ${totalSec}초 (${modalState.durations.length}회)</span>
          </div>
          ${modalState.durations.map((sec, idx) => `
            <div class="stepper-card flex items-center justify-between">
              <span class="text-sm font-bold text-slate-300">${idx + 1}회차</span>
              <div class="flex items-center gap-3">
                <button onclick="AppActions.modalAdjustDuration(${idx}, -5)" class="step-btn">-5초</button>
                <span class="text-xl font-black text-emerald-400 w-16 text-center">${sec}초</span>
                <button onclick="AppActions.modalAdjustDuration(${idx}, 5)" class="step-btn">+5초</button>
                ${modalState.durations.length > 1 ? `<button onclick="AppActions.modalRemoveDuration(${idx})" class="text-rose-400 text-sm px-1">✕</button>` : ''}
              </div>
            </div>
          `).join('')}
          <button onclick="AppActions.modalAddDuration()" class="w-full py-2.5 rounded-xl border border-dashed border-slate-600 text-slate-300 text-sm font-semibold">
            + 추가 세트 시간 넣기 (예: 60 / 20 / 20)
          </button>
        </div>
      `;
    } else if (modalState.type === 'multi_reps') {
      const totalReps = modalState.repList.reduce((a, b) => a + b, 0);
      bodyHTML = `
        <div class="space-y-2.5 mb-4">
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-400 font-bold">세트별 반복 횟수 (기본 50/30/50/30/30)</span>
            <span class="text-emerald-400 font-extrabold">총 ${totalReps}회 (${modalState.repList.length}세트)</span>
          </div>
          <div class="flex flex-wrap gap-1.5 mb-1">
            <button onclick="AppActions.modalResetMultiRepPreset([50,30,50,30,30])" class="tag-chip ${modalState.repList.join('/') === '50/30/50/30/30' ? 'selected' : ''}">
              ⚡ 기본 50/30/50/30/30 (190회)
            </button>
            <button onclick="AppActions.modalResetMultiRepPreset([50,50,50,50])" class="tag-chip ${modalState.repList.join('/') === '50/50/50/50' ? 'selected' : ''}">
              50×4세트 (200회)
            </button>
            <button onclick="AppActions.modalResetMultiRepPreset([30,30,30,30,30])" class="tag-chip ${modalState.repList.join('/') === '30/30/30/30/30' ? 'selected' : ''}">
              30×5세트 (150회)
            </button>
          </div>
          ${modalState.repList.map((cnt, idx) => `
            <div class="stepper-card flex items-center justify-between">
              <span class="text-xs font-extrabold text-slate-300">${idx + 1}세트</span>
              <div class="flex items-center gap-1.5">
                <button onclick="AppActions.modalAdjustMultiRep(${idx}, -10)" class="step-btn">-10</button>
                <button onclick="AppActions.modalAdjustMultiRep(${idx}, -5)" class="step-btn">-5</button>
                <span class="text-lg font-black text-emerald-400 w-14 text-center">${cnt}회</span>
                <button onclick="AppActions.modalAdjustMultiRep(${idx}, 5)" class="step-btn">+5</button>
                <button onclick="AppActions.modalAdjustMultiRep(${idx}, 10)" class="step-btn">+10</button>
                ${modalState.repList.length > 1 ? `<button onclick="AppActions.modalRemoveMultiRep(${idx})" class="text-rose-400 text-sm px-1">✕</button>` : ''}
              </div>
            </div>
          `).join('')}
          <button onclick="AppActions.modalAddMultiRep(30)" class="w-full py-2.5 rounded-xl border border-dashed border-slate-600 text-slate-300 text-sm font-semibold">
            + 세트 추가 (+30회)
          </button>
        </div>
      `;
    } else if (modalState.type === 'reps') {
      bodyHTML = `
        <div class="grid grid-cols-2 gap-3 mb-4">
          <div class="stepper-card">
            <div class="text-xs text-slate-400 mb-1">세트당 반복 (회)</div>
            <div class="flex items-center justify-between">
              <button onclick="AppActions.modalAdjustReps('reps', -1)" class="step-btn">-1</button>
              <span class="text-xl font-black text-white">${modalState.reps}회</span>
              <button onclick="AppActions.modalAdjustReps('reps', 1)" class="step-btn">+1</button>
            </div>
          </div>
          <div class="stepper-card">
            <div class="text-xs text-slate-400 mb-1">세트 수</div>
            <div class="flex items-center justify-between">
              <button onclick="AppActions.modalAdjustReps('sets', -1)" class="step-btn">-1</button>
              <span class="text-xl font-black text-emerald-400">${modalState.sets}세트</span>
              <button onclick="AppActions.modalAdjustReps('sets', 1)" class="step-btn">+1</button>
            </div>
          </div>
        </div>
      `;
    } else if (modalState.type === 'stairs') {
      bodyHTML = `
        <div class="stepper-card mb-4">
          <div class="text-xs text-slate-400 mb-1">계단 오르기 횟수 (또는 O 완료)</div>
          <div class="flex items-center justify-between">
            <button onclick="AppActions.modalAdjustReps('count', -1)" class="step-btn">-1</button>
            <span class="text-2xl font-black text-emerald-400">${modalState.count}회</span>
            <button onclick="AppActions.modalAdjustReps('count', 1)" class="step-btn">+1</button>
          </div>
        </div>
      `;
    } else if (modalState.type === 'cardio_dist') {
      const mVal = modalState.minutes || 0;
      const dVal = modalState.distanceKm || 0;
      const spd = (mVal > 0 && dVal > 0) ? (dVal / (mVal / 60)).toFixed(1) : null;
      const paceMin = (mVal > 0 && dVal > 0) ? Math.floor(mVal / dVal) : null;
      const paceSec = (mVal > 0 && dVal > 0) ? Math.round(((mVal / dVal) - paceMin) * 60) : null;
      bodyHTML = `
        <div class="space-y-3 mb-4">
          <!-- Time (Minutes) Input -->
          <div class="modal-set-box">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-cyan-400">⏱️ 운동 시간 (분)</span>
              <span class="text-xs text-slate-400">버튼 조절 또는 숫자 직접 입력</span>
            </div>
            <div class="flex items-center justify-between gap-2 mb-2.5">
              <button onclick="AppActions.modalAdjustCardioTime(-5)" class="step-btn">-5분</button>
              <button onclick="AppActions.modalAdjustCardioTime(-1)" class="step-btn">-1분</button>
              <div class="flex items-baseline justify-center gap-1 flex-1">
                <input id="modal-cardio-min-input" type="number" step="1" min="0" value="${mVal}"
                  onchange="AppActions.modalSetCardioTime(this.value)"
                  class="w-20 text-center text-2xl font-black text-white bg-slate-900 border border-slate-700 rounded-xl py-1" />
                <span class="text-sm font-bold text-slate-300">분</span>
              </div>
              <button onclick="AppActions.modalAdjustCardioTime(1)" class="step-btn">+1분</button>
              <button onclick="AppActions.modalAdjustCardioTime(5)" class="step-btn">+5분</button>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${[10, 15, 20, 25, 30, 40, 50, 60].map((m) => `
                <button onclick="AppActions.modalSetCardioTime(${m})" class="tag-chip ${mVal === m ? 'selected' : ''}">${m}분</button>
              `).join('')}
            </div>
          </div>

          <!-- Distance (km) Input -->
          <div class="modal-set-box">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-bold text-emerald-400">📍 이동 거리 (km)</span>
              <span class="text-xs text-slate-400">소수점 입력 가능 (예: 2.5km)</span>
            </div>
            <div class="flex items-center justify-between gap-2 mb-2.5">
              <button onclick="AppActions.modalAdjustCardioDist(-0.5)" class="step-btn">-0.5</button>
              <button onclick="AppActions.modalAdjustCardioDist(-0.1)" class="step-btn">-0.1</button>
              <div class="flex items-baseline justify-center gap-1 flex-1">
                <input id="modal-cardio-dist-input" type="number" step="0.1" min="0" value="${dVal}"
                  onchange="AppActions.modalSetCardioDist(this.value)"
                  class="w-24 text-center text-2xl font-black text-emerald-400 bg-slate-900 border border-slate-700 rounded-xl py-1" />
                <span class="text-sm font-bold text-slate-300">km</span>
              </div>
              <button onclick="AppActions.modalAdjustCardioDist(0.1)" class="step-btn">+0.1</button>
              <button onclick="AppActions.modalAdjustCardioDist(0.5)" class="step-btn">+0.5</button>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${[1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 7.0, 10.0].map((km) => `
                <button onclick="AppActions.modalSetCardioDist(${km})" class="tag-chip ${dVal === km ? 'selected' : ''}">${km.toFixed(1)}km</button>
              `).join('')}
            </div>
          </div>

          <!-- Auto Calculated Speed & Pace Banner -->
          <div class="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between text-xs">
            <span class="text-slate-400">⚡ 자동 계산 속도 · 페이스</span>
            ${spd ? `
              <span class="font-extrabold text-cyan-300">평균 ${spd} km/h · 페이스 ${paceMin}'${String(paceSec).padStart(2, '0')}"/km</span>
            ` : `
              <span class="text-slate-500">시간과 거리를 입력하면 자동 계산됩니다</span>
            `}
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="modal-backdrop" onclick="if(event.target===this) AppActions.closeModal()">
        <div class="modal-sheet">
          <div class="w-12 h-1.5 bg-slate-600 rounded-full mx-auto mb-3"></div>
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="flex items-start gap-3 flex-1 min-w-0">
              <div class="ex-icon-box shrink-0">${ex.icon}</div>
              <div class="min-w-0">
                <h3 class="text-base font-extrabold text-white leading-snug break-keep">${ex.name}</h3>
                <p class="text-xs text-slate-400 mt-0.5">${ex.part} · 누적 ${pr.doneDays}일 수행 ${pr.maxW ? `· 최고 PR ${pr.maxW}kg` : (pr.maxDistKm ? `· 최고 ${pr.maxDistKm}km` : (pr.maxTotalReps ? `· 최고 ${pr.maxTotalReps}회` : ''))}</p>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${(ex.guide || ex.equipNo) ? `
                <button onclick="AppActions.openExerciseGuide('${ex.id}')" class="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-xs font-extrabold">
                  📖 사용법·팁
                </button>
              ` : ''}
              <button onclick="AppActions.closeModal()" class="w-8 h-8 rounded-full bg-slate-800 text-slate-300 font-bold">✕</button>
            </div>
          </div>

          ${lastSetBannerHTML}

          ${bodyHTML}

          <button onclick="AppActions.modalSaveStructured()" class="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-base shadow-lg shadow-emerald-500/25 mb-4">
            ✓ ${modalState.type === 'cardio_dist' ? '위 시간·거리로 운동 완료 저장' : '위 세트로 운동 완료 저장'}
          </button>

          ${freqList.length > 0 ? `
            <div class="mb-4">
              <div class="text-xs font-bold text-slate-400 mb-2">⚡ 내가 자주 기록한 세트 원탭 선택</div>
              <div class="flex flex-wrap gap-1.5">
                ${freqList.map((f) => `
                  <button onclick="AppActions.modalSaveDirectString('${f.replace(/'/g, "\\'")}')" class="freq-pill ${currentRaw === f ? 'active' : ''}">
                    ${f}
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="mb-3">
            <div class="text-xs font-bold text-slate-400 mb-2">상태 빠르게 변경</div>
            <div class="grid grid-cols-4 gap-1.5">
              <button onclick="AppActions.modalSaveDirectString('O')" class="status-quick-btn done">O (단순완료)</button>
              <button onclick="AppActions.modalSaveDirectString('휴식')" class="status-quick-btn rest">휴식</button>
              <button onclick="AppActions.modalSaveDirectString('X')" class="status-quick-btn skip">X (미실시)</button>
              <button onclick="AppActions.modalSaveDirectString('무릎통증')" class="status-quick-btn pain">통증/주의</button>
            </div>
          </div>

          ${currentRaw && currentRaw !== '휴식' ? `
            <button onclick="AppActions.modalSaveDirectString('')" class="w-full py-2 text-xs text-rose-400 font-semibold">
              이 날의 ${ex.name} 기록 초기화 (휴식으로 변경)
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Render Equipment Usage Guide & 26-Machine Gym Catalog Modal
  function renderGuideModal() {
    const container = document.getElementById('guide-modal-container');
    if (!container) return;
    if (!guideModalState) {
      container.innerHTML = '';
      return;
    }

    const gymGuide = appData.gymGuide || window.INITIAL_WORKOUT_DATA?.gymGuide || {};
    const equipmentsMap = gymGuide.equipments || {};

    if (guideModalState.mode === 'exercise' || guideModalState.mode === 'equipNo') {
      const ex = guideModalState.exId ? appData.exercises.find((e) => e.id === guideModalState.exId) : null;
      const eqObj = guideModalState.equipNo ? (equipmentsMap[guideModalState.equipNo] || equipmentsMap[String(guideModalState.equipNo)]) : null;
      const guide = eqObj || ex?.guide;
      if (!guide) {
        container.innerHTML = '';
        return;
      }
      const isKneeTip = (guide.tipLabel || '').includes('무릎');

      container.innerHTML = `
        <div class="guide-modal-backdrop" onclick="if(event.target===this) AppActions.closeGuideModal()">
          <div class="modal-sheet" style="max-height: 92vh;">
            <div class="w-12 h-1.5 bg-slate-600 rounded-full mx-auto mb-3"></div>
            <div class="flex items-start justify-between gap-2 mb-3">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap mb-1">
                  ${guideModalState.fromCatalog ? `
                    <button onclick="AppActions.openGymCatalog('${guideModalState.section || 'all'}')" class="px-2 py-0.5 rounded-lg bg-slate-800 text-cyan-300 text-xs font-extrabold border border-slate-700">
                      ‹ 26종 도감으로
                    </button>
                  ` : ''}
                  ${guide.no ? `<span class="equip-no-badge">기구 #${guide.no}</span>` : ''}
                  <span class="text-xs font-bold text-slate-400">${guide.section || ''}</span>
                </div>
                <h3 class="text-lg font-black text-white leading-snug break-keep">${ex ? ex.name : guide.koName}</h3>
                ${guide.enName ? `<p class="text-xs text-slate-400 font-semibold">${guide.enName}</p>` : ''}
              </div>
              <button onclick="AppActions.closeGuideModal()" class="w-8 h-8 rounded-full bg-slate-800 text-slate-300 font-bold shrink-0">✕</button>
            </div>

            ${guide.image ? `
              <div class="mb-3.5">
                <img src="${guide.image}" alt="${guide.koName}"
                  onclick="AppActions.toggleGuidePhotoExpand()"
                  class="guide-photo-frame ${guideModalState.photoExpanded ? 'expanded' : ''} cursor-pointer" />
                <div class="text-[11px] text-slate-400 text-center mt-1">
                  📸 우리 아파트 헬스장 실물 기구 (사진 터치 시 ${guideModalState.photoExpanded ? '기본 크기로 축소' : '원본 전체 비율로 확대'})
                </div>
              </div>
            ` : ''}

            <div class="space-y-2.5 mb-4">
              <div class="p-3 rounded-2xl bg-slate-900/95 border border-slate-800">
                <div class="text-xs font-extrabold text-rose-400 mb-0.5">🎯 타겟 근육</div>
                <div class="text-sm font-extrabold text-white leading-snug break-keep">${guide.target}</div>
              </div>

              <div class="p-3 rounded-2xl bg-slate-900/95 border border-slate-800">
                <div class="text-xs font-extrabold text-cyan-400 mb-1">⚙️ 기구 세팅법</div>
                <div class="text-sm text-slate-200 leading-relaxed break-keep whitespace-pre-line">${guide.setting}</div>
              </div>

              <div class="p-3 rounded-2xl bg-slate-900/95 border border-slate-800">
                <div class="text-xs font-extrabold text-emerald-400 mb-1">🏋️ 정확한 동작</div>
                <div class="text-sm text-slate-200 leading-relaxed break-keep whitespace-pre-line">${guide.action}</div>
              </div>

              <div class="p-3.5 rounded-2xl ${isKneeTip ? 'bg-emerald-500/15 border border-emerald-500/45' : 'bg-amber-500/15 border border-amber-500/45'}">
                <div class="text-xs font-black ${isKneeTip ? 'text-emerald-300' : 'text-amber-300'} mb-1">
                  ${isKneeTip ? '🛡️' : '💡'} ${guide.tipLabel || '핵심 팁'}
                </div>
                <div class="text-sm text-white font-bold leading-relaxed break-keep">${guide.tip}</div>
              </div>
            </div>

            <div class="flex gap-2">
              <button onclick="AppActions.openGymCatalog('${guideModalState.section || 'all'}')" class="px-3.5 py-3.5 rounded-2xl bg-slate-800 text-cyan-300 font-extrabold text-xs border border-slate-700 shrink-0">
                📸 26종 도감
              </button>
              ${ex && !ex.archived ? `
                <button onclick="AppActions.jumpFromGuideToRecord('${ex.id}')" class="flex-1 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/25">
                  ✍️ 바로 운동 세트 기록하기
                </button>
              ` : `
                <button onclick="AppActions.closeGuideModal()" class="flex-1 py-3.5 rounded-2xl bg-slate-700 text-white font-black text-sm">
                  닫기
                </button>
              `}
            </div>
          </div>
        </div>
      `;
      return;
    }

    // Catalog & Routine Guide Mode
    const sec = guideModalState.section || 'all';
    const allEqList = Object.values(equipmentsMap).sort((a, b) => a.no - b.no);
    const filteredEqList = allEqList.filter((eq) => {
      if (sec === 'all' || sec === 'routines') return true;
      return (eq.section || '').startsWith(sec + '.');
    });

    let catalogBody = '';
    if (sec === 'routines') {
      const routines = gymGuide.routines || [];
      const safetyList = gymGuide.cardioSafety || [];
      catalogBody = `
        <div class="space-y-3 pb-2">
          <div class="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/40">
            <div class="text-xs font-black text-emerald-300 mb-1">🛡️ 무릎 보호 핵심 원칙</div>
            <p class="text-xs text-slate-100 leading-relaxed break-keep">${gymGuide.kneePrinciple || ''}</p>
          </div>

          ${routines.map((rt) => `
            <div class="p-3.5 rounded-2xl bg-slate-900/95 border border-slate-800">
              <div class="flex items-start justify-between gap-2 mb-2">
                <div>
                  <h4 class="text-sm font-black text-white break-keep">${rt.title}</h4>
                  <p class="text-xs text-cyan-300 font-semibold mt-0.5">${rt.target}</p>
                </div>
                <button onclick="AppActions.applyRoutineFromCatalog('${rt.id}')" class="px-2.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs shrink-0">
                  이 루틴 적용 ›
                </button>
              </div>
              <div class="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-2.5 py-1.5 mb-2 break-keep">
                💡 ${rt.tips}
              </div>
              <div class="space-y-1.5">
                ${rt.steps.map((st) => {
                  const stEx = appData.exercises.find((e) => e.id === st.exId);
                  return `
                    <div onclick="AppActions.openExerciseGuide('${st.exId}', true)" class="p-2 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center justify-between gap-2 cursor-pointer">
                      <span class="text-xs font-bold text-white break-keep">
                        <b class="text-emerald-400 mr-1">${st.order === 0 ? '웜업' : st.order + '.'}</b>
                        ${stEx ? stEx.name : st.exId}
                      </span>
                      <span class="text-[11px] text-slate-400 shrink-0">${st.guideSet}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}

          <div class="p-3.5 rounded-2xl bg-slate-900/95 border border-slate-800">
            <div class="text-xs font-black text-cyan-300 mb-2">🏃 유산소 연계 및 안전 수칙</div>
            <div class="space-y-1.5 text-xs text-slate-200 leading-relaxed">
              ${safetyList.map((item) => `<p class="break-keep">• ${item}</p>`).join('')}
            </div>
          </div>
        </div>
      `;
    } else {
      catalogBody = `
        <div class="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 mb-3">
          <div class="flex items-center justify-between mb-1">
            <span class="text-xs font-black text-emerald-300">🛡️ 무릎 보호 핵심 원칙</span>
            <button onclick="AppActions.setCatalogSection('routines')" class="text-[11px] font-extrabold text-cyan-300 underline">추천 루틴표 보기 ›</button>
          </div>
          <p class="text-xs text-slate-200 leading-relaxed break-keep">${gymGuide.kneePrinciple || ''}</p>
        </div>

        <div class="space-y-2.5 pb-2">
          ${filteredEqList.map((eq) => {
            const matchedEx = appData.exercises.find((e) => e.equipNo === eq.no && !e.archived);
            const pr = matchedEx ? getExercisePR(matchedEx.id) : null;
            return `
              <div onclick="AppActions.openEquipNoGuide(${eq.no}, true)" class="p-2.5 rounded-2xl bg-slate-900/95 border border-slate-800 hover:border-emerald-500/50 flex items-start gap-3 cursor-pointer">
                <img src="${eq.image}" alt="${eq.koName}" class="w-20 h-20 rounded-xl object-cover shrink-0 border border-slate-700 bg-slate-950" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="equip-no-badge">#${eq.no}</span>
                    <span class="text-sm font-black text-white leading-snug break-keep">${matchedEx ? matchedEx.name : eq.koName}</span>
                  </div>
                  <div class="text-xs text-rose-300 font-semibold mt-1 break-keep">🎯 ${eq.target}</div>
                  <div class="text-xs text-slate-400 mt-1 break-keep line-clamp-2">💡 ${eq.tip}</div>
                  ${pr && pr.doneDays > 0 ? `
                    <div class="text-[11px] text-emerald-400 font-bold mt-1">✓ 내 누적 기록 ${pr.doneDays}일 ${pr.maxW ? `· 최고 PR ${pr.maxW}kg` : ''}</div>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="guide-modal-backdrop" onclick="if(event.target===this) AppActions.closeGuideModal()">
        <div class="modal-sheet" style="max-height: 92vh;">
          <div class="w-12 h-1.5 bg-slate-600 rounded-full mx-auto mb-3"></div>
          <div class="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 class="text-lg font-black text-white">📸 우리 아파트 헬스장 기구 도감</h3>
              <p class="text-xs text-slate-400">보유 기구 26종 실물 사진 · 정확한 세팅법 · 무릎 보호 루틴</p>
            </div>
            <button onclick="AppActions.closeGuideModal()" class="w-8 h-8 rounded-full bg-slate-800 text-slate-300 font-bold shrink-0">✕</button>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-3 pb-1">
            ${[
              { id: 'all', label: '전체 26종' },
              { id: 'routines', label: '🛡️ 무릎원칙·루틴표' },
              { id: '1', label: '🦵 하체 (8)' },
              { id: '2', label: '🦅 등 (3)' },
              { id: '3', label: '💥 가슴 (5)' },
              { id: '4', label: '🔱 어깨·팔·복근 (5)' },
              { id: '5', label: '🏋️ 프리웨이트·케이블 (5)' }
            ].map((tab) => `
              <button onclick="AppActions.setCatalogSection('${tab.id}')" class="cat-tab ${sec === tab.id ? 'active' : ''}" style="padding: 6px 11px; font-size: 12px;">
                ${tab.label}
              </button>
            `).join('')}
          </div>

          ${catalogBody}
        </div>
      </div>
    `;
  }

  // Render Tab 1: Today's Log
  function renderLogTab() {
    const dtInfo = formatKoreanDate(selectedDate);
    const dayObj = ensureDayObject(selectedDate);
    const wCtx = getWeightContext(selectedDate);

    const diffPrev = (wCtx.currentW !== null && wCtx.prevW !== null)
      ? Math.round((wCtx.currentW - wCtx.prevW) * 100) / 100
      : null;

    // Count today's completed exercises (all active unrecorded exercises default to '휴식')
    let doneCount = 0;
    let restCount = 0;
    let todayVolume = 0;
    appData.exercises.forEach((ex) => {
      if (ex.archived && !dayObj.r[ex.id]) return;
      const raw = getEffectiveWorkoutRaw(dayObj, ex);
      if (!raw) return;
      const p = parseWorkoutCell(raw, ex.type, ex.id);
      if (p?.status === 'done') {
        doneCount++;
        if (p.volume) todayVolume += p.volume;
      } else if (p?.status === 'rest') {
        restCount++;
      }
    });

    // Visible exercises on this date (hide archived office_workout unless recorded on this historical date)
    const visibleExercises = appData.exercises.filter((ex) => !ex.archived || Boolean(dayObj.r[ex.id]));
    const gymGuide = appData.gymGuide || window.INITIAL_WORKOUT_DATA?.gymGuide || {};
    const routinesList = gymGuide.routines || [];
    const selectedRoutineObj = routinesList.find((r) => r.id === activeRoutineFilter) || null;
    const routineStepMap = {};
    if (selectedRoutineObj) {
      selectedRoutineObj.steps.forEach((st) => {
        routineStepMap[st.exId] = st;
      });
    }

    let filteredExercises = visibleExercises.filter((ex) => {
      if (selectedRoutineObj) {
        return Boolean(routineStepMap[ex.id]);
      }
      if (activeRoutineFilter === 'regular') {
        if (ex.id === 'office_pushup' || ex.id === 'office_squat' || ex.id === 'running') return true;
        const prInfo = getExercisePR(ex.id);
        return prInfo && prInfo.doneDays > 0;
      }
      if (activeCategory === 'all') return true;
      if (activeCategory === 'done') {
        const p = parseWorkoutCell(dayObj.r[ex.id], ex.type, ex.id);
        return p && p.status === 'done';
      }
      return ex.category === activeCategory;
    });

    if (selectedRoutineObj) {
      filteredExercises = [...filteredExercises].sort(
        (a, b) => (routineStepMap[a.id]?.order ?? 99) - (routineStepMap[b.id]?.order ?? 99)
      );
    }

    const quickTags = ['휴식', '하체 휴식', '상체 휴식', '단백질보충', '무릎통증', '허리통증', '감기', '출장', '여행'];

    // Sparkline SVG for last 14 weights
    let sparkSvg = '';
    if (wCtx.recent14.length >= 2) {
      const ws = wCtx.recent14.map((x) => x.w);
      const minS = Math.min(...ws) - 0.3;
      const maxS = Math.max(...ws) + 0.3;
      const pts = wCtx.recent14.map((pt, i) => {
        const x = 10 + (i / (wCtx.recent14.length - 1)) * 180;
        const y = 38 - ((pt.w - minS) / (maxS - minS || 1)) * 28;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      sparkSvg = `
        <svg viewBox="0 0 200 46" class="w-36 h-11 overflow-visible">
          <polyline fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
          ${wCtx.recent14.map((pt, i) => {
            if (i !== wCtx.recent14.length - 1 && i !== 0) return '';
            const x = 10 + (i / (wCtx.recent14.length - 1)) * 180;
            const y = 38 - ((pt.w - minS) / (maxS - minS || 1)) * 28;
            return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#34d399" />`;
          }).join('')}
        </svg>
      `;
    }

    const holInfo = getKoreanHolidayInfo(selectedDate);

    return `
      <!-- Date Selector Bar -->
      <div class="card-glass p-3.5 mb-3.5">
        <div class="flex items-center justify-between">
          <button onclick="AppActions.shiftSelectedDate(-1)" class="nav-arrow-btn" aria-label="이전 날짜">‹</button>
          <div class="text-center flex-1">
            <div class="flex items-center justify-center gap-1.5 flex-wrap">
              <input type="date" value="${selectedDate}" onchange="AppActions.setDate(this.value)" class="date-hidden-picker" id="date-picker-input" />
              <label for="date-picker-input" class="cursor-pointer flex items-center gap-1.5">
                <span class="text-lg font-black tracking-tight ${holInfo.isHoliday || holInfo.dow === 0 ? 'text-rose-300' : (holInfo.dow === 6 ? 'text-cyan-300' : 'text-white')}">${dtInfo.full}</span>
                <span class="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">📅 달력</span>
              </label>
              ${holInfo.isOffDay ? `
                <span class="text-[11px] px-2 py-0.5 rounded-full ${holInfo.isHoliday ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35' : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/35'} font-extrabold">
                  ${holInfo.label} · 회사운동 휴식
                </span>
              ` : ''}
            </div>
            <div class="text-xs text-slate-400 mt-0.5">
              오늘 완료 <strong class="text-emerald-400">${doneCount}개 종목</strong> · 총 볼륨 <strong class="text-cyan-400">${todayVolume.toLocaleString()}kg</strong>
            </div>
          </div>
          <button onclick="AppActions.shiftSelectedDate(1)" class="nav-arrow-btn" aria-label="다음 날짜">›</button>
        </div>
      </div>

      <!-- Weight Input Card -->
      <div class="card-glass weight-hero-card p-4 mb-3.5">
        <div class="flex items-start justify-between mb-3">
          <div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold uppercase tracking-wider text-emerald-400">⚖️ DAILY BODY WEIGHT</span>
              ${diffPrev !== null ? `
                <span class="text-xs font-bold px-2 py-0.5 rounded-full ${diffPrev <= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}">
                  직전 대비 ${diffPrev > 0 ? `+${diffPrev}` : diffPrev}kg
                </span>
              ` : ''}
            </div>
            <div class="flex items-baseline gap-2 mt-1">
              <input id="direct-weight-input" type="number" step="0.05"
                value="${wCtx.currentW !== null ? wCtx.currentW : (wCtx.prevW || 82.35)}"
                onchange="AppActions.saveWeightInput()"
                class="weight-big-input" />
              <span class="text-xl font-bold text-slate-400">kg</span>
              <button onclick="AppActions.saveWeightInput()" class="ml-1 px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-xs shadow">
                저장
              </button>
            </div>
            <div class="text-xs text-slate-400 mt-1">
              ${wCtx.currentW === null ? `<span class="text-amber-300">미입력 (직전 ${wCtx.prevW}kg 표시중)</span> · ` : `<span class="text-emerald-400 font-semibold">✓ 기록됨</span> · `}
              7일 평균 <strong class="text-slate-200">${wCtx.avg7 ? wCtx.avg7.toFixed(2) : '-'}kg</strong> · 최고 90.5 / 최저 77.2
            </div>
          </div>
          <div class="flex flex-col items-end">
            ${sparkSvg}
            <span class="text-xs text-slate-400">최근 14회 추이</span>
          </div>
        </div>

        <!-- Quick Weight Steppers -->
        <div class="grid grid-cols-6 gap-1.5">
          <button onclick="AppActions.adjustWeight(-0.5)" class="w-step-btn">-0.5</button>
          <button onclick="AppActions.adjustWeight(-0.1)" class="w-step-btn">-0.1</button>
          <button onclick="AppActions.adjustWeight(-0.05)" class="w-step-btn">-0.05</button>
          <button onclick="AppActions.adjustWeight(0.05)" class="w-step-btn plus">+0.05</button>
          <button onclick="AppActions.adjustWeight(0.1)" class="w-step-btn plus">+0.1</button>
          <button onclick="AppActions.adjustWeight(0.5)" class="w-step-btn plus">+0.5</button>
        </div>
      </div>

      <!-- Pro Timer & Hanging Stopwatch Bar -->
      <div id="timer-live-display" class="card-glass px-3.5 py-2.5 mb-3.5"></div>

      <!-- Daily Condition / Schedule Quick Chips -->
      <div class="mb-3.5">
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <span class="text-xs font-bold text-slate-400 shrink-0 mr-1">일정·컨디션:</span>
          ${quickTags.map((t) => {
            const active = dayObj.t && dayObj.t.includes(t);
            return `<button onclick="AppActions.applyDayTag('${t}')" class="cond-chip ${active ? 'active' : ''}">${t}</button>`;
          }).join('')}
        </div>
      </div>

      <!-- Recommended Routine & Gym Guide Bar -->
      <div class="mb-2.5">
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-xs font-extrabold text-indigo-300">🛡️ 추천 루틴 · 기구 가이드</span>
          <div class="flex items-center gap-1.5">
            <button onclick="AppActions.openGymCatalog('routines')" class="text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
              무릎보호 원칙·루틴표
            </button>
            <button onclick="AppActions.openGymCatalog('all')" class="text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
              📸 26종 기구도감
            </button>
          </div>
        </div>
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <button onclick="AppActions.setRoutineFilter('none')" class="routine-chip ${activeRoutineFilter === 'none' ? 'active' : ''}">
            전체 기구
          </button>
          <button onclick="AppActions.setRoutineFilter('regular')" class="routine-chip ${activeRoutineFilter === 'regular' ? 'active' : ''}">
            ⭐ 내 주력종목
          </button>
          ${routinesList.map((rt) => `
            <button onclick="AppActions.setRoutineFilter('${rt.id}')" class="routine-chip ${activeRoutineFilter === rt.id ? 'active' : ''}">
              ${rt.shortLabel}
            </button>
          `).join('')}
        </div>
      </div>

      ${selectedRoutineObj ? `
        <div class="card-glass p-3.5 mb-3 border border-indigo-500/45 bg-indigo-950/25">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="text-sm font-black text-white break-keep">${selectedRoutineObj.title}</div>
              <div class="text-xs text-cyan-300 font-semibold mt-0.5">${selectedRoutineObj.target}</div>
            </div>
            <button onclick="AppActions.setRoutineFilter('none')" class="text-xs text-slate-400 px-2 py-0.5 rounded bg-slate-800 shrink-0">해제 ✕</button>
          </div>
          <div class="text-xs text-emerald-300 font-semibold mt-2 pt-2 border-t border-slate-800/80 break-keep">
            🛡️ ${selectedRoutineObj.tips}
          </div>
        </div>
      ` : ''}

      <!-- Category Filter Tabs -->
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-3">
        ${[
          { id: 'all', label: `전체 (${visibleExercises.length})` },
          { id: 'lower', label: `🦵 하체 (${visibleExercises.filter((e) => e.category === 'lower').length})` },
          { id: 'upper', label: `💪 상체 (${visibleExercises.filter((e) => e.category === 'upper').length})` },
          { id: 'cardio', label: `🏃 유산소·회사 (${visibleExercises.filter((e) => e.category === 'cardio').length})` },
          { id: 'done', label: `✓ 완료 (${doneCount})` }
        ].map((c) => `
          <button onclick="AppActions.setCategory('${c.id}')" class="cat-tab ${activeRoutineFilter === 'none' && activeCategory === c.id ? 'active' : ''}">
            ${c.label}
          </button>
        `).join('')}
      </div>

      <div class="text-[11px] text-slate-400 mb-2 px-1 flex items-center justify-between">
        <span>💡 <b>장비명</b> 터치: 사진·세팅법 · <b>운동 입력</b> 터치: 마지막 세트 자동 표시</span>
        <span>표시 <b>${filteredExercises.length}</b>종</span>
      </div>

      <!-- Exercise Cards List (2-Row Full-Name Layout without Truncation) -->
      <div class="space-y-2.5 pb-6">
        ${filteredExercises.map((ex) => {
          const raw = getEffectiveWorkoutRaw(dayObj, ex);
          const parsed = raw ? parseWorkoutCell(raw, ex.type, ex.id) : null;
          const pr = getExercisePR(ex.id);
          const status = parsed ? parsed.status : 'rest';
          const hasGuide = Boolean(ex.guide || ex.equipNo);
          const routineStepInfo = routineStepMap[ex.id] || null;

          let statusBadge = '';
          if (status === 'done') {
            statusBadge = `<div class="ex-result-badge done">${parsed.display || raw}</div>`;
          } else if (status === 'pain') {
            statusBadge = `<div class="ex-result-badge pain">⚠️ ${parsed.display}</div>`;
          } else if (status === 'skip') {
            statusBadge = `<div class="ex-result-badge skip">✕ ${parsed.display}</div>`;
          } else {
            const isAutoOfficeRest = OFFICE_REST_EX_IDS.has(ex.id) && holInfo.isOffDay && raw === '휴식';
            statusBadge = `<div class="ex-result-badge rest">🌙 ${isAutoOfficeRest ? `휴식 (${holInfo.label})` : (parsed?.display || '휴식')}</div>`;
          }

          return `
            <div class="ex-card ${status}">
              <!-- Top Row: Full Equipment Name (Tap to view Usage Guide & Photo) -->
              <div class="flex items-start gap-2.5 w-full cursor-pointer" onclick="AppActions.openExerciseGuide('${ex.id}')">
                <div class="ex-icon-big ${status === 'done' ? 'done' : ''}">
                  <span>${ex.icon}</span>
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    ${ex.equipNo ? `<span class="equip-no-badge">#${ex.equipNo}</span>` : ''}
                    <span class="ex-full-title">${ex.name}</span>
                  </div>
                  <div class="flex items-center gap-1.5 flex-wrap mt-1">
                    <span class="part-badge ${ex.category}">${ex.part}</span>
                    ${getRepsPerSet(ex.id) !== 10 ? `<span class="guide-hint-pill" style="color:#6ee7b7; border-color:rgba(16,185,129,0.4);">세트당 ${getRepsPerSet(ex.id)}회</span>` : ''}
                    ${pr.maxW ? `<span class="pr-mini-badge">PR ${pr.maxW}kg</span>` : ''}
                    ${ex.type === 'cardio_dist' && (pr.maxDistKm > 0 || pr.maxMinutes > 0) ? `<span class="pr-mini-badge">최고 ${pr.maxDistKm}km·${pr.maxMinutes}분</span>` : ''}
                    ${(ex.type === 'multi_reps' || ex.type === 'reps') && pr.maxTotalReps > 0 ? `<span class="pr-mini-badge">최고 ${pr.maxTotalReps}회</span>` : ''}
                    ${hasGuide ? `<span class="guide-hint-pill">📖 사용법·팁</span>` : ''}
                  </div>
                </div>
              </div>

              ${routineStepInfo ? `
                <div class="routine-step-banner">
                  <span class="font-black text-cyan-300">${routineStepInfo.order === 0 ? '웜업' : `${routineStepInfo.order}순서`}</span>
                  <span class="text-slate-200 font-semibold">${routineStepInfo.guideSet}</span>
                </div>
              ` : ''}

              <!-- Bottom Row: Current Record Status (Tap to open Set Modal) + Action Buttons -->
              <div class="flex items-center justify-between gap-2 mt-2.5 pt-2.5 border-t border-slate-800/80">
                <div class="flex-1 min-w-0 cursor-pointer" onclick="AppActions.openExerciseModal('${ex.id}')">
                  ${statusBadge}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${status === 'done' ? `
                    <button onclick="AppActions.openExerciseModal('${ex.id}')" class="big-action-btn edit" title="세트 수정">
                      ✓ 완료·수정
                    </button>
                  ` : `
                    ${status !== 'rest' ? `
                      <button onclick="AppActions.quickSetRest('${ex.id}')" class="big-action-btn rest-btn" title="휴식으로 변경">
                        휴식
                      </button>
                    ` : ''}
                    <button onclick="AppActions.openExerciseModal('${ex.id}')" class="big-action-btn o-btn" title="${ex.type === 'cardio_dist' ? '마지막 기록 불러와 시간·거리 입력' : '마지막 세트 불러와 운동 입력'}">
                      ${ex.type === 'cardio_dist' ? '✍️ 시간·거리 입력' : '✍️ 운동 입력'}
                    </button>
                  `}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // Render Tab 2: Multi-Angle Statistics
  function renderStatsTab() {
    const allDates = Object.keys(appData.days).sort();
    const weightDates = allDates.filter((d) => appData.days[d]?.w !== null && appData.days[d]?.w !== undefined);
    const latestW = weightDates.length ? appData.days[weightDates[weightDates.length - 1]].w : 82.35;
    const startW = weightDates.length ? appData.days[weightDates[0]].w : 90.25;
    const allWVals = weightDates.map((d) => appData.days[d].w);
    const maxW = allWVals.length ? Math.max(...allWVals) : 90.5;
    const minW = allWVals.length ? Math.min(...allWVals) : 77.2;

    // Workout attendance count
    let workoutDaysCount = 0;
    let totalVolumeTons = 0;
    allDates.forEach((d) => {
      const r = appData.days[d]?.r || {};
      let anyDone = false;
      appData.exercises.forEach((ex) => {
        const p = parseWorkoutCell(r[ex.id], ex.type, ex.id);
        if (p && p.status === 'done') {
          anyDone = true;
          if (p.volume) totalVolumeTons += p.volume / 1000;
        }
      });
      if (anyDone) workoutDaysCount++;
    });

    let subContent = '';

    if (activeStatsSubTab === 'weight') {
      // Monthly weight summary table
      const monthlyMap = {};
      weightDates.forEach((d) => {
        const ym = d.slice(0, 7);
        if (!monthlyMap[ym]) monthlyMap[ym] = [];
        monthlyMap[ym].push(appData.days[d].w);
      });
      const monthsList = Object.keys(monthlyMap).sort().reverse();

      subContent = `
        <!-- Weight Range Filter -->
        <div class="card-glass p-4 mb-3.5">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="text-base font-extrabold text-white">📈 몸무게 & 7일 이동평균 추이</h3>
              <p class="text-xs text-slate-400">얇은 선: 일별 체중 · 굵은 초록선: 7일 이동평균 · 점선: 목표(${goalWeight}kg)</p>
            </div>
          </div>
          <div class="flex gap-1.5 mb-3">
            ${[
              { id: '1M', label: '1개월' },
              { id: '3M', label: '3개월' },
              { id: '6M', label: '6개월' },
              { id: '1Y', label: '1년' },
              { id: 'ALL', label: '전체(24.03~)' }
            ].map((r) => `
              <button onclick="AppActions.setWeightRange('${r.id}')" class="range-btn ${weightRange === r.id ? 'active' : ''}">${r.label}</button>
            `).join('')}
          </div>
          <div class="chart-box">
            <canvas id="weightChartCanvas" height="230"></canvas>
          </div>
          <div class="flex items-center justify-between mt-3 pt-3 border-t border-slate-800 text-xs">
            <div class="flex items-center gap-2">
              <span class="text-slate-400">🎯 목표 체중 설정:</span>
              <input id="goal-weight-input" type="number" step="0.5" value="${goalWeight}" class="w-16 px-2 py-1 rounded bg-slate-800 text-white font-bold text-center" />
              <span class="text-slate-400">kg</span>
            </div>
            <button onclick="AppActions.updateGoalWeight()" class="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold">적용</button>
          </div>
        </div>

        <!-- Monthly Weight Breakdown -->
        <div class="card-glass p-4 mb-6">
          <h3 class="text-base font-extrabold text-white mb-3">🗓️ 월별 평균·최저·최고 몸무게 리포트 (${monthsList.length}개월)</h3>
          <div class="space-y-2 max-h-96 overflow-y-auto pr-1">
            ${monthsList.map((ym) => {
              const arr = monthlyMap[ym];
              const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
              const mn = Math.min(...arr);
              const mx = Math.max(...arr);
              const leftPct = Math.max(0, Math.min(100, ((mn - 76) / (91 - 76)) * 100));
              const widthPct = Math.max(4, Math.min(100 - leftPct, ((mx - mn) / (91 - 76)) * 100));
              return `
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                  <div class="flex items-center justify-between text-xs mb-1.5">
                    <span class="font-extrabold text-slate-200">${ym} <small class="text-slate-400 font-normal">(${arr.length}일)</small></span>
                    <div class="flex items-center gap-3">
                      <span class="text-cyan-400">최저 <b>${mn.toFixed(2)}</b></span>
                      <span class="text-emerald-400 text-sm">평균 <b>${avg.toFixed(2)}kg</b></span>
                      <span class="text-amber-400">최고 <b>${mx.toFixed(2)}</b></span>
                    </div>
                  </div>
                  <div class="w-full h-2 rounded-full bg-slate-800 relative overflow-hidden">
                    <div class="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-400" style="margin-left:${leftPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else if (activeStatsSubTab === 'cardio') {
      const treadPR = getExercisePR('treadmill') || { doneDays: 0, totalMinutes: 0, totalDistKm: 0, maxMinutes: 0, maxDistKm: 0, maxSpeedKmh: 0, recordedDistDays: 0 };
      const runPR = getExercisePR('running') || { doneDays: 0, totalMinutes: 0, totalDistKm: 0, maxMinutes: 0, maxDistKm: 0, maxSpeedKmh: 0, recordedDistDays: 0 };
      const totalCardioMin = Math.round((treadPR.totalMinutes + runPR.totalMinutes) * 10) / 10;
      const totalCardioKm = Math.round((treadPR.totalDistKm + runPR.totalDistKm) * 100) / 100;

      // Gather detailed cardio sessions & monthly summary
      const cardioSessions = [];
      const monthlyCardio = {};
      allDates.forEach((d) => {
        const r = appData.days[d]?.r || {};
        ['treadmill', 'running'].forEach((cid) => {
          if (cardioFilter !== 'all' && cardioFilter !== cid) return;
          const raw = r[cid];
          if (!raw) return;
          const p = parseWorkoutCell(raw, 'cardio_dist', cid);
          if (p && p.status === 'done') {
            const ym = d.slice(0, 7);
            if (!monthlyCardio[ym]) {
              monthlyCardio[ym] = { days: 0, minutes: 0, distKm: 0, treadDays: 0, runDays: 0 };
            }
            monthlyCardio[ym].days++;
            monthlyCardio[ym].minutes = Math.round((monthlyCardio[ym].minutes + (p.minutes || 0)) * 10) / 10;
            monthlyCardio[ym].distKm = Math.round((monthlyCardio[ym].distKm + (p.distanceKm || 0)) * 100) / 100;
            if (cid === 'treadmill') monthlyCardio[ym].treadDays++;
            else monthlyCardio[ym].runDays++;

            if (p.minutes > 0 || p.distanceKm > 0) {
              cardioSessions.push({
                date: d,
                id: cid,
                name: cid === 'treadmill' ? '러닝머신 경사걷기' : '뛰기',
                icon: cid === 'treadmill' ? '🏃' : '👟',
                minutes: p.minutes,
                distanceKm: p.distanceKm,
                speedKmh: p.speedKmh,
                display: p.display
              });
            }
          }
        });
      });

      const cardioMonths = Object.keys(monthlyCardio).sort().reverse();
      const recentSessions = [...cardioSessions].reverse().slice(0, 20);

      subContent = `
        <!-- Cardio Comparison Cards: 러닝머신 경사걷기 vs 뛰기 -->
        <div class="grid grid-cols-2 gap-2.5 mb-3.5">
          <div class="card-glass p-3.5 border ${cardioFilter === 'treadmill' ? 'border-emerald-500/70' : 'border-slate-800'} cursor-pointer" onclick="AppActions.setCardioFilter(cardioFilter === 'treadmill' ? 'all' : 'treadmill')">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-xs font-extrabold text-emerald-400">🏃 러닝머신 경사걷기</span>
              <span class="text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">총 ${treadPR.doneDays}일</span>
            </div>
            <div class="text-lg font-black text-white">${treadPR.totalDistKm.toFixed(1)}<small class="text-xs font-normal text-slate-400"> km</small> · ${treadPR.totalMinutes}<small class="text-xs font-normal text-slate-400"> 분</small></div>
            <div class="text-xs text-slate-400 mt-1">
              최고 기록: <strong class="text-slate-200">${treadPR.maxDistKm || 0}km / ${treadPR.maxMinutes || 0}분</strong>
            </div>
          </div>

          <div class="card-glass p-3.5 border ${cardioFilter === 'running' ? 'border-cyan-500/70' : 'border-slate-800'} cursor-pointer" onclick="AppActions.setCardioFilter(cardioFilter === 'running' ? 'all' : 'running')">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-xs font-extrabold text-cyan-400">👟 뛰기 (러닝)</span>
              <span class="text-[11px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-bold">총 ${runPR.doneDays}일</span>
            </div>
            <div class="text-lg font-black text-white">${runPR.totalDistKm.toFixed(1)}<small class="text-xs font-normal text-slate-400"> km</small> · ${runPR.totalMinutes}<small class="text-xs font-normal text-slate-400"> 분</small></div>
            <div class="text-xs text-slate-400 mt-1">
              최고 기록: <strong class="text-slate-200">${runPR.maxDistKm || 0}km / ${runPR.maxMinutes || 0}분</strong>
            </div>
          </div>
        </div>

        <!-- Cardio Time & Distance Chart Card -->
        <div class="card-glass p-4 mb-3.5">
          <div class="flex items-center justify-between mb-2.5">
            <div>
              <h3 class="text-base font-extrabold text-white">🏃 유산소 시간(분) & 거리(km) 추이</h3>
              <p class="text-xs text-slate-400">막대(시안): 운동 시간(분) · 꺾은선(초록): 이동 거리(km)</p>
            </div>
            <div class="text-right text-xs">
              <span class="text-emerald-400 font-bold">합계 ${totalCardioKm.toFixed(1)}km</span>
              <span class="text-slate-500"> / </span>
              <span class="text-cyan-400 font-bold">${totalCardioMin}분</span>
            </div>
          </div>
          <div class="flex gap-1.5 mb-3">
            ${[
              { id: 'all', label: '전체 합산 (걷기+뛰기)' },
              { id: 'treadmill', label: '🏃 러닝머신 경사걷기' },
              { id: 'running', label: '👟 뛰기' }
            ].map((f) => `
              <button onclick="AppActions.setCardioFilter('${f.id}')" class="range-btn ${cardioFilter === f.id ? 'active' : ''}">${f.label}</button>
            `).join('')}
          </div>
          <div class="chart-box">
            <canvas id="cardioChartCanvas" height="220"></canvas>
          </div>
        </div>

        <!-- Recent Time & Distance Sessions List -->
        <div class="card-glass p-4 mb-3.5">
          <h3 class="text-base font-extrabold text-white mb-2.5">⏱️ 최근 시간·거리 상세 기록 (${cardioSessions.length}건)</h3>
          ${recentSessions.length > 0 ? `
            <div class="space-y-2 max-h-72 overflow-y-auto pr-1">
              ${recentSessions.map((s) => `
                <div class="p-2.5 rounded-xl bg-slate-900/75 border border-slate-800 flex items-center justify-between">
                  <div class="flex items-center gap-2.5">
                    <span class="text-lg">${s.icon}</span>
                    <div>
                      <div class="text-xs font-extrabold text-white">${s.date} · <span class="text-emerald-400">${s.name}</span></div>
                      <div class="text-xs text-slate-400">${s.display}</div>
                    </div>
                  </div>
                  <div class="text-right">
                    <div class="text-sm font-black text-emerald-400">${s.distanceKm}km · ${s.minutes}분</div>
                    ${s.speedKmh ? `<div class="text-[11px] text-cyan-400 font-bold">평균 ${s.speedKmh} km/h</div>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-400">
              오늘 기록 탭에서 <strong class="text-emerald-400">러닝머신 경사걷기</strong> 또는 <strong class="text-cyan-400">뛰기</strong>의 시간(분)과 거리(km)를 입력하시면 이곳에 상세 기록과 속도(km/h)가 표시됩니다.
            </div>
          `}
        </div>

        <!-- Monthly Cardio Breakdown -->
        <div class="card-glass p-4 mb-6">
          <h3 class="text-base font-extrabold text-white mb-3">🗓️ 월별 유산소 수행일 · 누적 시간 · 거리 리포트</h3>
          <div class="space-y-2 max-h-80 overflow-y-auto pr-1">
            ${cardioMonths.map((ym) => {
              const m = monthlyCardio[ym];
              return `
                <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between text-xs">
                  <div>
                    <span class="font-extrabold text-slate-200">${ym}</span>
                    <span class="text-slate-400 ml-1.5">(총 ${m.days}회 · 걷기 ${m.treadDays} / 뛰기 ${m.runDays})</span>
                  </div>
                  <div class="flex items-center gap-2.5">
                    <span class="text-cyan-400 font-bold">${m.minutes}분</span>
                    <span class="text-emerald-400 font-extrabold text-sm">${m.distKm.toFixed(1)}km</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else if (activeStatsSubTab === 'strength') {
      const selEx = appData.exercises.find((e) => e.id === selectedExerciseId) || appData.exercises[0];
      const pr = getExercisePR(selEx.id);
      const rps = getRepsPerSet(selEx.id);
      const est1RM = pr.maxW ? Math.round(pr.maxW * (1 + rps / 30)) : 0;

      subContent = `
        <!-- Exercise Selector Pills -->
        <div class="card-glass p-3.5 mb-3.5">
          <div class="text-xs font-bold text-slate-400 mb-2">운동 종목 선택 (클릭 시 상세 성장 그래프 표시)</div>
          <div class="flex flex-wrap gap-1.5">
            ${appData.exercises.map((ex) => `
              <button onclick="AppActions.setSelectedExercise('${ex.id}')" class="ex-select-pill ${selEx.id === ex.id ? 'active' : ''}" style="text-align:left;">
                <span>${ex.icon}</span>
                <span class="break-keep">${ex.name}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Selected Exercise Growth Chart -->
        <div class="card-glass p-4 mb-3.5">
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="flex items-start gap-2.5 flex-1 min-w-0">
              <div class="ex-icon-box shrink-0">${selEx.icon}</div>
              <div class="min-w-0">
                <h3 class="text-base font-extrabold text-white leading-snug break-keep">${selEx.name}</h3>
                <p class="text-xs text-slate-400 mt-0.5">${selEx.part} · 총 ${pr.doneDays}회(일) 수행 ${selEx.type === 'cardio_dist' ? `· 누적 ${pr.totalDistKm}km / ${pr.totalMinutes}분` : ((selEx.type === 'multi_reps' || selEx.type === 'reps') && pr.sumTotalReps ? `· 누적 ${pr.sumTotalReps.toLocaleString()}회` : '')}</p>
              </div>
            </div>
            <div class="text-right shrink-0">
              ${selEx.type === 'weight' ? `
                <div class="text-xs text-slate-400">최고 중량 / 추정 1RM</div>
                <div class="text-base font-black text-emerald-400">${selEx.id === 'dipping' && pr.hasBodyweightDip ? '무부하(맨몸) 성공!' : `${pr.maxW}kg`} <span class="text-xs text-cyan-400 font-bold">${est1RM ? `(1RM ~${est1RM}kg)` : ''}</span></div>
              ` : selEx.type === 'time' ? `
                <div class="text-xs text-slate-400">1일 최장 시간</div>
                <div class="text-base font-black text-emerald-400">총 ${pr.maxSec}초</div>
              ` : selEx.type === 'cardio_dist' ? `
                <div class="text-xs text-slate-400">최고 거리 / 최장 시간</div>
                <div class="text-base font-black text-emerald-400">${pr.maxDistKm || 0}km <span class="text-xs text-cyan-400 font-bold">/ ${pr.maxMinutes || 0}분</span></div>
              ` : (selEx.type === 'multi_reps' || selEx.type === 'reps') ? `
                <div class="text-xs text-slate-400">1일 최고 횟수</div>
                <div class="text-base font-black text-emerald-400">${pr.maxTotalReps || 0}회</div>
              ` : ''}
            </div>
          </div>
          <div class="chart-box">
            <canvas id="strengthChartCanvas" height="220"></canvas>
          </div>
        </div>

        <!-- All Exercises PR & Progression Table (No Truncation) -->
        <div class="card-glass p-4 mb-6">
          <h3 class="text-base font-extrabold text-white mb-3">🏆 전 종목 누적 수행일 & 최고 기록(PR) 요약</h3>
          <div class="space-y-2">
            ${appData.exercises.map((ex) => {
              const pInfo = getExercisePR(ex.id);
              const latestPreset = getLatestPresetForExercise(ex.id);
              return `
                <div onclick="AppActions.setSelectedExercise('${ex.id}')" class="p-2.5 rounded-xl bg-slate-900/75 border ${selEx.id === ex.id ? 'border-emerald-500/60' : 'border-slate-800'} flex items-start justify-between gap-2 cursor-pointer">
                  <div class="flex items-start gap-2.5 min-w-0 flex-1">
                    <span class="text-xl shrink-0">${ex.icon}</span>
                    <div class="min-w-0 flex-1">
                      <div class="text-sm font-bold text-white leading-snug break-keep">${ex.equipNo ? `<span class="text-cyan-400 mr-1">#${ex.equipNo}</span>` : ''}${ex.name}</div>
                      <div class="text-xs text-slate-400 mt-0.5 break-keep">${ex.part} · 최근 <b class="text-slate-200">${latestPreset}</b></div>
                    </div>
                  </div>
                  <div class="text-right shrink-0 ml-1">
                    <div class="text-sm font-extrabold text-emerald-400">
                      ${ex.id === 'dipping' && pInfo.hasBodyweightDip
                        ? '무부하 달성'
                        : (pInfo.maxW
                            ? `PR ${pInfo.maxW}kg`
                            : (ex.type === 'cardio_dist'
                                ? (pInfo.maxDistKm || pInfo.maxMinutes ? `최고 ${pInfo.maxDistKm}km · ${pInfo.maxMinutes}분` : `누적 ${pInfo.doneDays}일`)
                                : ((ex.type === 'multi_reps' || ex.type === 'reps') && pInfo.maxTotalReps
                                    ? `최고 ${pInfo.maxTotalReps}회`
                                    : (pInfo.maxSec ? `최고 ${pInfo.maxSec}초` : (pInfo.doneDays > 0 ? '꾸준함' : '신규')))))}
                    </div>
                    <div class="text-xs text-slate-400">총 ${pInfo.doneDays}일 수행${ex.type === 'cardio_dist' && pInfo.totalDistKm ? ` · ${pInfo.totalDistKm}km` : ((ex.type === 'multi_reps' || ex.type === 'reps') && pInfo.sumTotalReps ? ` · 총 ${pInfo.sumTotalReps.toLocaleString()}회` : '')}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      // Habit, Body Part Balance & Injury/Condition History
      let lowerCount = 0, upperCount = 0, cardioCount = 0;
      const dowCounts = [0, 0, 0, 0, 0, 0, 0];
      const dowTotals = [0, 0, 0, 0, 0, 0, 0];
      const condCounts = { '무릎통증': 0, '허리통증': 0, '감기': 0, '여행/출장': 0, '단백질보충': 0 };

      allDates.forEach((d) => {
        const [yy, mm, dd] = d.split('-').map(Number);
        const dow = new Date(yy, mm - 1, dd).getDay();
        dowTotals[dow]++;
        const r = appData.days[d]?.r || {};
        const t = appData.days[d]?.t || [];
        let activeDay = false;

        if (t.some((x) => x.includes('무릎통증')) || Object.values(r).some((v) => v.includes('무릎통증'))) condCounts['무릎통증']++;
        if (t.some((x) => x.includes('허리통증')) || Object.values(r).some((v) => v.includes('허리통증'))) condCounts['허리통증']++;
        if (t.some((x) => x.includes('감기')) || Object.values(r).some((v) => v.includes('감기'))) condCounts['감기']++;
        if (t.some((x) => x.includes('여행') || x.includes('출장')) || Object.values(r).some((v) => v.includes('여행') || v.includes('출장'))) condCounts['여행/출장']++;
        if (t.includes('단백질보충')) condCounts['단백질보충']++;

        appData.exercises.forEach((ex) => {
          const p = parseWorkoutCell(r[ex.id], ex.type, ex.id);
          if (p && p.status === 'done') {
            activeDay = true;
            if (ex.category === 'lower') lowerCount++;
            else if (ex.category === 'upper') upperCount++;
            else cardioCount++;
          }
        });
        if (activeDay) dowCounts[dow]++;
      });

      const totalExecs = lowerCount + upperCount + cardioCount || 1;
      const dowNames = ['일', '월', '화', '수', '목', '금', '토'];

      subContent = `
        <!-- Body Part Balance -->
        <div class="card-glass p-4 mb-3.5">
          <h3 class="text-base font-extrabold text-white mb-2">⚖️ 신체 부위별 운동 밸런스 (총 ${totalExecs.toLocaleString()}회 종목 수행)</h3>
          <div class="w-full h-4 rounded-full overflow-hidden flex mb-3">
            <div style="width:${((lowerCount / totalExecs) * 100).toFixed(1)}%" class="bg-emerald-500"></div>
            <div style="width:${((upperCount / totalExecs) * 100).toFixed(1)}%" class="bg-cyan-500"></div>
            <div style="width:${((cardioCount / totalExecs) * 100).toFixed(1)}%" class="bg-amber-500"></div>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div class="text-xs text-emerald-300 font-bold">🦵 하체 (${appData.exercises.filter((e) => !e.archived && e.category === 'lower').length}종)</div>
              <div class="text-lg font-black text-white">${((lowerCount / totalExecs) * 100).toFixed(1)}%</div>
              <div class="text-xs text-slate-400">${lowerCount.toLocaleString()}회</div>
            </div>
            <div class="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
              <div class="text-xs text-cyan-300 font-bold">💪 상체 (${appData.exercises.filter((e) => !e.archived && e.category === 'upper').length}종)</div>
              <div class="text-lg font-black text-white">${((upperCount / totalExecs) * 100).toFixed(1)}%</div>
              <div class="text-xs text-slate-400">${upperCount.toLocaleString()}회</div>
            </div>
            <div class="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
              <div class="text-xs text-amber-300 font-bold">🏃 유산소·회사</div>
              <div class="text-lg font-black text-white">${((cardioCount / totalExecs) * 100).toFixed(1)}%</div>
              <div class="text-xs text-slate-400">${cardioCount.toLocaleString()}회</div>
            </div>
          </div>
        </div>

        <!-- Day of Week Attendance Pattern -->
        <div class="card-glass p-4 mb-3.5">
          <h3 class="text-base font-extrabold text-white mb-3">📊 요일별 운동 출석 확률 패턴</h3>
          <div class="grid grid-cols-7 gap-1.5 text-center">
            ${[1, 2, 3, 4, 5, 6, 0].map((dIdx) => {
              const pct = dowTotals[dIdx] ? Math.round((dowCounts[dIdx] / dowTotals[dIdx]) * 100) : 0;
              return `
                <div class="p-2 rounded-xl bg-slate-900 border border-slate-800 flex flex-col items-center">
                  <span class="text-xs font-bold text-slate-300 mb-2">${dowNames[dIdx]}</span>
                  <div class="w-5 h-24 bg-slate-800 rounded-full flex items-end overflow-hidden p-0.5">
                    <div class="w-full rounded-full bg-gradient-to-t from-emerald-600 to-emerald-400" style="height:${pct}%"></div>
                  </div>
                  <span class="text-xs font-extrabold text-emerald-400 mt-1.5">${pct}%</span>
                  <span class="text-xs text-slate-400">${dowCounts[dIdx]}일</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Monthly Workout Attendance Chart -->
        <div class="card-glass p-4 mb-3.5">
          <h3 class="text-base font-extrabold text-white mb-2">🗓️ 월별 운동 수행 일수 추이 (24.03 ~ 현재)</h3>
          <div class="chart-box">
            <canvas id="monthlyHabitCanvas" height="190"></canvas>
          </div>
        </div>

        <!-- Health & Condition Summary -->
        <div class="card-glass p-4 mb-6">
          <h3 class="text-base font-extrabold text-white mb-2.5">🩺 컨디션 · 통증 · 일정 누적 기록 분석</h3>
          <div class="grid grid-cols-2 gap-2">
            <div class="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <div class="text-xs text-rose-300 font-bold">⚠️ 무릎통증 기록일</div>
              <div class="text-xl font-black text-white mt-0.5">${condCounts['무릎통증']}일</div>
              <div class="text-xs text-slate-400">레그컬 휴식 및 중량 조절 케어</div>
            </div>
            <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
              <div class="text-xs text-amber-300 font-bold">⚡ 허리통증 / 감기</div>
              <div class="text-xl font-black text-white mt-0.5">${condCounts['허리통증']}일 / ${condCounts['감기']}일</div>
              <div class="text-xs text-slate-400">컨디션 회복 후 루틴 복귀</div>
            </div>
            <div class="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
              <div class="text-xs text-cyan-300 font-bold">✈️ 여행 · 출장 일수</div>
              <div class="text-xl font-black text-white mt-0.5">${condCounts['여행/출장']}일</div>
              <div class="text-xs text-slate-400">유럽·일본·마카오·제주·출장</div>
            </div>
            <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div class="text-xs text-emerald-300 font-bold">💪 총 운동 출석률</div>
              <div class="text-xl font-black text-white mt-0.5">${Math.round((workoutDaysCount / allDates.length) * 100)}%</div>
              <div class="text-xs text-slate-400">${allDates.length}일 중 ${workoutDaysCount}일 운동 수행</div>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <!-- Top KPI Summary Cards -->
      <div class="grid grid-cols-3 gap-2 mb-3.5">
        <div class="card-glass p-3 text-center">
          <div class="text-xs text-slate-400">최고 대비 감량</div>
          <div class="text-lg font-black text-emerald-400">${(latestW - maxW).toFixed(2)}kg</div>
          <div class="text-xs text-slate-400">${maxW} → ${latestW}kg</div>
        </div>
        <div class="card-glass p-3 text-center">
          <div class="text-xs text-slate-400">총 운동 수행일</div>
          <div class="text-lg font-black text-cyan-400">${workoutDaysCount}일</div>
          <div class="text-xs text-slate-400">총 ${allDates.length}일 기록</div>
        </div>
        <div class="card-glass p-3 text-center">
          <div class="text-xs text-slate-400">누적 웨이트 볼륨</div>
          <div class="text-lg font-black text-amber-400">${Math.round(totalVolumeTons).toLocaleString()}톤</div>
          <div class="text-xs text-slate-400">세트당 10회(익스텐션 5회)</div>
        </div>
      </div>

      <!-- Sub-navigation for Stats -->
      <div class="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-900/90 border border-slate-800 mb-3.5">
        <button onclick="AppActions.setStatsSubTab('weight')" class="subtab-btn ${activeStatsSubTab === 'weight' ? 'active' : ''}">⚖️ 체중</button>
        <button onclick="AppActions.setStatsSubTab('cardio')" class="subtab-btn ${activeStatsSubTab === 'cardio' ? 'active' : ''}">🏃 유산소</button>
        <button onclick="AppActions.setStatsSubTab('strength')" class="subtab-btn ${activeStatsSubTab === 'strength' ? 'active' : ''}">🏋️ 종목별</button>
        <button onclick="AppActions.setStatsSubTab('habit')" class="subtab-btn ${activeStatsSubTab === 'habit' ? 'active' : ''}">📊 습관</button>
      </div>

      ${subContent}
    `;
  }

  // Render Tab 3: Calendar & Heatmap
  function renderCalendarTab() {
    const firstDay = new Date(calendarYear, calendarMonth - 1, 1).getDay();
    const daysInMonth = new Date(calendarYear, calendarMonth, 0).getDate();
    const ymPrefix = `${calendarYear}-${String(calendarMonth).padStart(2, '0')}`;

    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push('');
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${ymPrefix}-${String(d).padStart(2, '0')}`);
    }

    // Selected day detail
    const selInfo = appData.days[selectedDate] || { w: null, r: {}, t: [] };
    const dtFormatted = formatKoreanDate(selectedDate);
    const doneExercisesOnSelected = [];
    const otherExercisesOnSelected = [];

    appData.exercises.forEach((ex) => {
      const raw = selInfo.r?.[ex.id];
      if (!raw) return;
      const p = parseWorkoutCell(raw, ex.type, ex.id);
      if (p?.status === 'done') {
        doneExercisesOnSelected.push({ ex, raw, p });
      } else {
        otherExercisesOnSelected.push({ ex, raw, p });
      }
    });

    // Calculate monthly summary for current calendarMonth
    let mWorkoutDays = 0;
    const mWeights = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${ymPrefix}-${String(d).padStart(2, '0')}`;
      const inf = appData.days[ds];
      if (!inf) continue;
      if (inf.w) mWeights.push(inf.w);
      const hasDone = appData.exercises.some((ex) => {
        const p = parseWorkoutCell(inf.r?.[ex.id], ex.type, ex.id);
        return p && p.status === 'done';
      });
      if (hasDone) mWorkoutDays++;
    }
    const mAvgW = mWeights.length ? (mWeights.reduce((a, b) => a + b, 0) / mWeights.length).toFixed(2) : '-';

    return `
      <!-- Monthly Calendar Card -->
      <div class="card-glass p-4 mb-3.5">
        <div class="flex items-center justify-between mb-3">
          <button onclick="AppActions.shiftCalendarMonth(-1)" class="nav-arrow-btn">‹</button>
          <div class="text-center">
            <h3 class="text-lg font-black text-white">${calendarYear}년 ${calendarMonth}월</h3>
            <p class="text-xs text-slate-400">운동 <b class="text-emerald-400">${mWorkoutDays}일</b> · 월평균 체중 <b class="text-cyan-400">${mAvgW}kg</b></p>
          </div>
          <button onclick="AppActions.shiftCalendarMonth(1)" class="nav-arrow-btn">›</button>
        </div>

        <div class="grid grid-cols-7 gap-1 text-center text-xs font-bold text-slate-400 mb-1.5">
          <span class="text-rose-400">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span class="text-cyan-400">토</span>
        </div>

        <div class="grid grid-cols-7 gap-1">
          ${cells.map((dateStr) => {
            if (!dateStr) return `<div class="h-14"></div>`;
            const dayNum = parseInt(dateStr.slice(-2), 10);
            const info = appData.days[dateStr];
            const isSel = dateStr === selectedDate;
            let hasLower = false, hasUpper = false, hasCardio = false, hasPain = false;

            if (info?.r) {
              appData.exercises.forEach((ex) => {
                const p = parseWorkoutCell(info.r[ex.id], ex.type, ex.id);
                if (p?.status === 'done') {
                  if (ex.category === 'lower') hasLower = true;
                  else if (ex.category === 'upper') hasUpper = true;
                  else hasCardio = true;
                } else if (p?.status === 'pain') {
                  hasPain = true;
                }
              });
            }
            const hasWorkout = hasLower || hasUpper || hasCardio;
            const cHol = getKoreanHolidayInfo(dateStr);
            const dayColorClass = isSel
              ? 'text-emerald-300'
              : ((cHol.isHoliday || cHol.dow === 0) ? 'text-rose-400' : (cHol.dow === 6 ? 'text-cyan-300' : 'text-slate-200'));

            return `
              <button onclick="AppActions.selectCalendarDay('${dateStr}')"
                title="${cHol.label || dateStr}"
                class="cal-cell ${isSel ? 'selected' : ''} ${hasWorkout ? 'has-workout' : ''}">
                <span class="text-xs font-extrabold ${dayColorClass}">${dayNum}</span>
                ${info?.w ? `<span class="cal-weight">${info.w.toFixed(1)}</span>` : `<span class="cal-weight empty">-</span>`}
                <div class="flex items-center justify-center gap-0.5 mt-0.5">
                  ${hasLower ? `<span class="dot lower" title="하체"></span>` : ''}
                  ${hasUpper ? `<span class="dot upper" title="상체"></span>` : ''}
                  ${hasCardio ? `<span class="dot cardio" title="유산소"></span>` : ''}
                  ${hasPain ? `<span class="dot pain" title="통증"></span>` : ''}
                </div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="flex items-center justify-center gap-3 mt-3 pt-2.5 border-t border-slate-800 text-xs text-slate-400">
          <span class="flex items-center gap-1"><i class="dot lower"></i>하체</span>
          <span class="flex items-center gap-1"><i class="dot upper"></i>상체</span>
          <span class="flex items-center gap-1"><i class="dot cardio"></i>유산소·일상</span>
          <span class="flex items-center gap-1"><i class="dot pain"></i>통증·주의</span>
        </div>
      </div>

      <!-- Selected Date Details Card -->
      <div class="card-glass p-4 mb-3.5">
        <div class="flex items-center justify-between mb-3">
          <div>
            <h4 class="text-base font-extrabold text-white">${dtFormatted.full} 상세 기록</h4>
            <p class="text-xs text-slate-400">
              몸무게: <strong class="text-emerald-400">${selInfo.w ? `${selInfo.w}kg` : '미기록'}</strong>
              · 완료 운동: <strong class="text-cyan-400">${doneExercisesOnSelected.length}종목</strong>
            </p>
          </div>
          <button onclick="AppActions.setTab('log')" class="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-xs">
            이 날 기록 수정 ›
          </button>
        </div>

        ${doneExercisesOnSelected.length > 0 ? `
          <div class="space-y-1.5 mb-2">
            ${doneExercisesOnSelected.map(({ ex, p }) => `
              <div onclick="AppActions.openExerciseGuide('${ex.id}')" class="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 cursor-pointer">
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  <span class="text-lg shrink-0">${ex.icon}</span>
                  <span class="text-xs font-extrabold text-white leading-snug break-keep">${ex.name}</span>
                </div>
                <span class="text-xs text-emerald-300 font-extrabold shrink-0">${p.display}</span>
              </div>
            `).join('')}
          </div>
        ` : `<div class="text-xs text-slate-400 py-3 text-center">완료된 운동 기록이 없습니다. (${otherExercisesOnSelected[0]?.raw || '휴식'})</div>`}
      </div>

      <!-- Annual Grass Heatmap -->
      <div class="card-glass p-4 mb-6">
        <div class="flex items-center justify-between mb-3">
          <h4 class="text-sm font-extrabold text-white">🌱 연간 운동 잔디 히트맵 (${heatmapYear}년)</h4>
          <div class="flex gap-1">
            ${[2024, 2025, 2026].map((yr) => `
              <button onclick="AppActions.setHeatmapYear(${yr})" class="range-btn ${heatmapYear === yr ? 'active' : ''}">${yr}</button>
            `).join('')}
          </div>
        </div>
        <div class="grid grid-cols-12 gap-1.5">
          ${Array.from({ length: 12 }, (_, mIdx) => {
            const m = mIdx + 1;
            const dim = new Date(heatmapYear, m, 0).getDate();
            let activeDays = 0;
            for (let d = 1; d <= dim; d++) {
              const ds = `${heatmapYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
              const inf = appData.days[ds];
              if (inf?.r && appData.exercises.some((ex) => parseWorkoutCell(inf.r[ex.id], ex.type, ex.id)?.status === 'done')) {
                activeDays++;
              }
            }
            const ratio = activeDays / dim;
            const bgClass = activeDays === 0 ? 'bg-slate-800/70 text-slate-500'
              : ratio < 0.35 ? 'bg-emerald-900/70 text-emerald-200'
              : ratio < 0.65 ? 'bg-emerald-600/80 text-white'
              : 'bg-emerald-400 text-slate-950';
            return `
              <div onclick="calendarYear=${heatmapYear};calendarMonth=${m};renderApp();" class="p-2 rounded-xl ${bgClass} text-center cursor-pointer">
                <div class="text-xs font-bold">${m}월</div>
                <div class="text-xs font-black mt-0.5">${activeDays}일</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // Render Tab 4: Settings, Backup & S24 Ultra Installation Guide
  function renderSettingsTab() {
    return `
      <!-- Galaxy S24 Ultra Installation Guide -->
      <div class="card-glass p-4 mb-3.5 border border-emerald-500/40">
        <div class="flex items-center gap-2.5 mb-2.5">
          <span class="text-2xl">📱</span>
          <div>
            <h3 class="text-base font-extrabold text-white">Galaxy S24 Ultra 앱 설치 방법</h3>
            <p class="text-xs text-emerald-400">안드로이드 스튜디오 없이 10초 만에 정식 앱 아이콘으로 설치!</p>
          </div>
        </div>
        <div class="space-y-2.5 text-xs text-slate-300 leading-relaxed">
          <div class="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
            <div class="font-extrabold text-emerald-300 mb-1">방법 1. PC와 같은 Wi-Fi에서 정식 앱(PWA)으로 설치 (가장 추천 ⭐)</div>
            <p>1) PC의 <code class="text-cyan-300">d:\\ForVibe\\workout-tracker\\run_mobile_server.bat</code> 실행</p>
            <p>2) 갤럭시 S24 울트라 <b>삼성 인터넷</b> 또는 <b>Chrome</b>에서 안내된 주소 접속</p>
            <p>3) 주소창 옆 <b>[↓ 앱 설치]</b> 또는 메뉴(≡/⋮) → <b>[홈 화면에 추가]</b> 터치!</p>
            <p class="text-slate-400 mt-1">→ 바탕화면에 <b>'헬스일지 Pro'</b> 전용 아이콘이 생성되며 인터넷이 없어도 100% 오프라인 작동합니다.</p>
          </div>
          <div class="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
            <div class="font-extrabold text-cyan-300 mb-1">방법 2. PC/Wi-Fi 없이 헬스장에서도 쓰기 (단독 파일 다운로드)</div>
            <p class="mb-2">아래 버튼을 누르면 24년 3월~현재 데이터가 모두 포함된 <b>단독 실행 파일</b>이 휴대폰에 직접 저장됩니다.</p>
            <a href="./S24_Ultra_Workout_App_Standalone.html" download="헬스일지_Pro_단독실행.html"
               class="block w-full py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-black text-xs text-center shadow">
              📥 휴대폰에 오프라인 단독 실행 파일 다운로드
            </a>
          </div>
        </div>
      </div>

      <!-- Data Export & Backup -->
      <div class="card-glass p-4 mb-3.5">
        <h3 class="text-base font-extrabold text-white mb-2">💾 엑셀(CSV) 내보내기 & 데이터 백업/복원</h3>
        <p class="text-xs text-slate-400 mb-3">폰에서 입력한 모든 기록은 휴대폰 내부 저장소에 자동 저장되며, 언제든 엑셀 파일로 꺼낼 수 있습니다.</p>
        <div class="grid grid-cols-2 gap-2 mb-2.5">
          <button onclick="AppActions.exportCSV()" class="p-3 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5">
            📊 엑셀(CSV) 다운로드
          </button>
          <button onclick="AppActions.exportJSON()" class="p-3 rounded-xl bg-cyan-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5">
            📦 전체 백업(JSON) 저장
          </button>
        </div>
        <div class="flex items-center justify-between gap-2">
          <label class="flex-1 p-2.5 rounded-xl bg-slate-800 text-slate-200 font-bold text-xs text-center cursor-pointer border border-slate-700">
            📂 백업 파일(JSON) 불러오기
            <input type="file" accept=".json" onchange="AppActions.importJSON(event)" class="hidden" />
          </label>
          <button onclick="AppActions.resetToSeedData()" class="p-2.5 rounded-xl bg-rose-500/15 text-rose-300 font-bold text-xs border border-rose-500/30">
            원본 엑셀 데이터 복원
          </button>
        </div>
      </div>

      <!-- Add New Exercise -->
      <div class="card-glass p-4 mb-6">
        <h3 class="text-base font-extrabold text-white mb-2.5">➕ 새로운 운동 종목 추가</h3>
        <div class="space-y-2.5">
          <div class="grid grid-cols-2 gap-2">
            <input id="new-ex-name" type="text" placeholder="운동명 (예: 케이블 푸쉬다운)" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs" />
            <input id="new-ex-part" type="text" placeholder="자극 부위 (예: 삼두근)" class="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs" />
          </div>
          <div class="grid grid-cols-3 gap-2">
            <select id="new-ex-cat" class="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs">
              <option value="upper">💪 상체</option>
              <option value="lower">🦵 하체</option>
              <option value="cardio">🏃 유산소·일상</option>
            </select>
            <select id="new-ex-type" class="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs">
              <option value="weight">무게(kg) × 횟수</option>
              <option value="multi_reps">다중 세트 횟수 (예: 50/30/50)</option>
              <option value="cardio_dist">시간(분) · 거리(km)</option>
              <option value="reps">반복횟수 × 세트</option>
              <option value="time">시간(초) 기록</option>
              <option value="check">O/X 완료 체크</option>
            </select>
            <select id="new-ex-icon" class="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs">
              <option value="🏋️">🏋️ 바벨/머신</option>
              <option value="💪">💪 덤벨/팔</option>
              <option value="🦵">🦵 하체</option>
              <option value="🔥">🔥 코어/유산소</option>
            </select>
          </div>
          <button onclick="AppActions.addNewExercise()" class="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-extrabold text-xs border border-emerald-500/30">
            + 운동 목록에 추가하기
          </button>
        </div>
      </div>
    `;
  }

  // Draw Charts on Canvas (Weight Chart, Strength Chart, Monthly Habit Chart)
  function drawCharts() {
    if (activeTab !== 'stats') return;

    if (activeStatsSubTab === 'weight') {
      const canvas = document.getElementById('weightChartCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.parentElement.getBoundingClientRect();
      const width = rect.width || 340;
      const height = 220;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.scale(dpr, dpr);

      const allW = Object.keys(appData.days)
        .filter((d) => appData.days[d]?.w !== null && appData.days[d]?.w !== undefined)
        .sort()
        .map((d) => ({ d, w: appData.days[d].w }));

      let filtered = allW;
      const countMap = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365 };
      if (countMap[weightRange]) {
        filtered = allW.slice(-countMap[weightRange]);
      }
      if (filtered.length < 2) return;

      const ws = filtered.map((x) => x.w);
      const minVal = Math.min(...ws, goalWeight) - 0.8;
      const maxVal = Math.max(...ws) + 0.8;
      const padL = 36, padR = 12, padT = 16, padB = 26;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;

      // Grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      for (let i = 0; i <= 4; i++) {
        const val = minVal + ((maxVal - minVal) * (4 - i)) / 4;
        const y = padT + (plotH * i) / 4;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(width - padR, y);
        ctx.stroke();
        ctx.fillText(val.toFixed(1), 2, y + 3);
      }

      // Goal line
      if (goalWeight >= minVal && goalWeight <= maxVal) {
        const gy = padT + plotH - ((goalWeight - minVal) / (maxVal - minVal)) * plotH;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.beginPath();
        ctx.moveTo(padL, gy);
        ctx.lineTo(width - padR, gy);
        ctx.stroke();
        ctx.restore();
      }

      // Daily weight line (subtle)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      filtered.forEach((pt, idx) => {
        const x = padL + (idx / (filtered.length - 1)) * plotW;
        const y = padT + plotH - ((pt.w - minVal) / (maxVal - minVal)) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // 7-day moving average line (bold neon emerald)
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      filtered.forEach((pt, idx) => {
        const slice = filtered.slice(Math.max(0, idx - 6), idx + 1);
        const avg = slice.reduce((a, b) => a + b.w, 0) / slice.length;
        const x = padL + (idx / (filtered.length - 1)) * plotW;
        const y = padT + plotH - ((avg - minVal) / (maxVal - minVal)) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // X-axis date labels
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(filtered[0].d.slice(2), padL, height - 6);
      const mid = filtered[Math.floor(filtered.length / 2)];
      ctx.fillText(mid.d.slice(2), padL + plotW / 2 - 20, height - 6);
      ctx.fillText(filtered[filtered.length - 1].d.slice(2), width - padR - 46, height - 6);
    }

    if (activeStatsSubTab === 'cardio') {
      const canvas = document.getElementById('cardioChartCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.parentElement.getBoundingClientRect();
      const width = rect.width || 340;
      const height = 210;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.scale(dpr, dpr);

      const pts = [];
      Object.keys(appData.days).sort().forEach((d) => {
        const r = appData.days[d]?.r || {};
        let dayMin = 0;
        let dayKm = 0;
        ['treadmill', 'running'].forEach((cid) => {
          if (cardioFilter !== 'all' && cardioFilter !== cid) return;
          const raw = r[cid];
          if (!raw) return;
          const p = parseWorkoutCell(raw, 'cardio_dist', cid);
          if (p && p.status === 'done') {
            dayMin += p.minutes || 0;
            dayKm += p.distanceKm || 0;
          }
        });
        if (dayMin > 0 || dayKm > 0) {
          pts.push({ d, min: Math.round(dayMin * 10) / 10, km: Math.round(dayKm * 100) / 100 });
        }
      });

      const padL = 34, padR = 34, padT = 22, padB = 26;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;

      if (pts.length >= 1) {
        const maxMin = Math.max(30, ...pts.map((x) => x.min)) * 1.15;
        const maxKm = Math.max(3.0, ...pts.map((x) => x.km)) * 1.15;

        // Grid & dual axis labels (Left: 분, Right: km)
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.font = '10px sans-serif';
        for (let i = 0; i <= 4; i++) {
          const y = padT + (plotH * i) / 4;
          const vMin = Math.round((maxMin * (4 - i)) / 4);
          const vKm = ((maxKm * (4 - i)) / 4).toFixed(1);
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(width - padR, y);
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.fillText(`${vMin}분`, 2, y + 3);
          ctx.fillStyle = '#34d399';
          ctx.fillText(`${vKm}k`, width - padR + 4, y + 3);
        }

        // Bars for Minutes (Cyan)
        const barW = Math.min(24, Math.max(6, plotW / (pts.length * 1.8)));
        pts.forEach((pt, idx) => {
          const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
          const bh = (pt.min / maxMin) * plotH;
          const y = padT + plotH - bh;
          ctx.fillStyle = 'rgba(6, 182, 212, 0.38)';
          ctx.fillRect(x - barW / 2, y, barW, bh);
        });

        // Line & Dots for Distance km (Emerald)
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
          const y = padT + plotH - (pt.km / maxKm) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        pts.forEach((pt, idx) => {
          const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
          const y = padT + plotH - (pt.km / maxKm) * plotH;
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.fillStyle = '#94a3b8';
        ctx.fillText(pts[0].d.slice(2), padL, height - 6);
        if (pts.length > 1) {
          ctx.fillText(pts[pts.length - 1].d.slice(2), width - padR - 44, height - 6);
        }
      } else {
        // Fallback: show monthly cardio execution count + guide banner
        const mCounts = {};
        Object.keys(appData.days).sort().forEach((d) => {
          const ym = d.slice(0, 7);
          if (!mCounts[ym]) mCounts[ym] = 0;
          const r = appData.days[d]?.r || {};
          ['treadmill', 'running'].forEach((cid) => {
            if (cardioFilter !== 'all' && cardioFilter !== cid) return;
            if (parseWorkoutCell(r[cid], 'cardio_dist', cid)?.status === 'done') mCounts[ym]++;
          });
        });
        const keys = Object.keys(mCounts).sort();
        const barW = Math.max(4, plotW / (keys.length || 1) - 3);
        keys.forEach((ym, idx) => {
          const cnt = mCounts[ym];
          const x = padL + (idx / (keys.length || 1)) * plotW;
          const bh = (cnt / 31) * plotH;
          const y = padT + plotH - bh;
          ctx.fillStyle = 'rgba(16, 185, 129, 0.5)';
          ctx.fillRect(x, y, barW, bh);
        });
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('시간(분)·거리(km) 입력 시 일별 시간·거리 복합 그래프가 표시됩니다', padL, padT + 14);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px sans-serif';
        ctx.fillText('(현재 배경 막대: 기존 월별 러닝머신 수행 일수)', padL, padT + 30);
      }
    }

    if (activeStatsSubTab === 'strength') {
      const canvas = document.getElementById('strengthChartCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.parentElement.getBoundingClientRect();
      const width = rect.width || 340;
      const height = 210;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.scale(dpr, dpr);

      const ex = appData.exercises.find((e) => e.id === selectedExerciseId) || appData.exercises[0];
      if (ex.type === 'cardio_dist') {
        const cPts = [];
        Object.keys(appData.days).sort().forEach((d) => {
          const raw = appData.days[d]?.r?.[ex.id];
          if (!raw) return;
          const p = parseWorkoutCell(raw, ex.type, ex.id);
          if (p && p.status === 'done' && (p.minutes > 0 || p.distanceKm > 0)) {
            cPts.push({ d, min: p.minutes || 0, km: p.distanceKm || 0 });
          }
        });
        const padL = 34, padR = 34, padT = 20, padB = 26;
        const plotW = width - padL - padR;
        const plotH = height - padT - padB;
        if (cPts.length >= 1) {
          const maxMin = Math.max(30, ...cPts.map((x) => x.min)) * 1.15;
          const maxKm = Math.max(3.0, ...cPts.map((x) => x.km)) * 1.15;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.font = '10px sans-serif';
          for (let i = 0; i <= 4; i++) {
            const y = padT + (plotH * i) / 4;
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(width - padR, y);
            ctx.stroke();
            ctx.fillStyle = '#38bdf8';
            ctx.fillText(`${Math.round((maxMin * (4 - i)) / 4)}분`, 2, y + 3);
            ctx.fillStyle = '#34d399';
            ctx.fillText(`${((maxKm * (4 - i)) / 4).toFixed(1)}k`, width - padR + 4, y + 3);
          }
          const barW = Math.min(24, Math.max(6, plotW / (cPts.length * 1.8)));
          cPts.forEach((pt, idx) => {
            const x = cPts.length === 1 ? padL + plotW / 2 : padL + (idx / (cPts.length - 1)) * plotW;
            const bh = (pt.min / maxMin) * plotH;
            ctx.fillStyle = 'rgba(6, 182, 212, 0.38)';
            ctx.fillRect(x - barW / 2, padT + plotH - bh, barW, bh);
          });
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          cPts.forEach((pt, idx) => {
            const x = cPts.length === 1 ? padL + plotW / 2 : padL + (idx / (cPts.length - 1)) * plotW;
            const y = padT + plotH - (pt.km / maxKm) * plotH;
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
          cPts.forEach((pt, idx) => {
            const x = cPts.length === 1 ? padL + plotW / 2 : padL + (idx / (cPts.length - 1)) * plotW;
            const y = padT + plotH - (pt.km / maxKm) * plotH;
            ctx.fillStyle = '#34d399';
            ctx.beginPath();
            ctx.arc(x, y, 3.5, 0, Math.PI * 2);
            ctx.fill();
          });
          return;
        }
      }

      const pts = [];
      Object.keys(appData.days).sort().forEach((d) => {
        const raw = appData.days[d]?.r?.[ex.id];
        if (!raw) return;
        const p = parseWorkoutCell(raw, ex.type, ex.id);
        if (p && p.status === 'done') {
          let val = 1;
          if (ex.type === 'weight') {
            if (p.isBodyweight) val = 0;
            else if (p.maxWeight !== null) val = p.maxWeight;
            else return;
          } else if (ex.type === 'time') {
            val = p.totalSec || 0;
          } else if (ex.type === 'multi_reps') {
            val = p.totalReps || 190;
          } else if (ex.type === 'reps') {
            val = p.totalReps || 30;
          } else if (ex.type === 'stairs') {
            val = p.count || 1;
          }
          pts.push({ d, val, raw });
        }
      });

      if (pts.length < 2) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px sans-serif';
        ctx.fillText('데이터가 충분하지 않습니다.', 20, 100);
        return;
      }

      const vals = pts.map((x) => x.val);
      const minV = Math.max(0, Math.min(...vals) - 5);
      const maxV = Math.max(...vals) + 5;
      const padL = 36, padR = 12, padT = 16, padB = 26;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      for (let i = 0; i <= 4; i++) {
        const v = minV + ((maxV - minV) * (4 - i)) / 4;
        const y = padT + (plotH * i) / 4;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(width - padR, y);
        ctx.stroke();
        ctx.fillText(Math.round(v), 4, y + 3);
      }

      // Area fill under curve
      const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
      grad.addColorStop(0, 'rgba(16, 185, 129, 0.35)');
      grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const x = padL + (idx / (pts.length - 1)) * plotW;
        const y = padT + plotH - ((pt.val - minV) / (maxV - minV || 1)) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.lineTo(padL, padT + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Main line
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const x = padL + (idx / (pts.length - 1)) * plotW;
        const y = padT + plotH - ((pt.val - minV) / (maxV - minV || 1)) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.fillText(pts[0].d.slice(2), padL, height - 6);
      ctx.fillText(pts[pts.length - 1].d.slice(2), width - padR - 46, height - 6);
    }

    if (activeStatsSubTab === 'habit') {
      const canvas = document.getElementById('monthlyHabitCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.parentElement.getBoundingClientRect();
      const width = rect.width || 340;
      const height = 185;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.scale(dpr, dpr);

      const mCounts = {};
      Object.keys(appData.days).sort().forEach((d) => {
        const ym = d.slice(0, 7);
        if (!mCounts[ym]) mCounts[ym] = 0;
        const r = appData.days[d]?.r || {};
        const anyDone = appData.exercises.some((ex) => parseWorkoutCell(r[ex.id], ex.type, ex.id)?.status === 'done');
        if (anyDone) mCounts[ym]++;
      });

      const keys = Object.keys(mCounts).sort();
      const padL = 26, padR = 8, padT = 14, padB = 24;
      const plotW = width - padL - padR;
      const plotH = height - padT - padB;
      const barW = Math.max(4, plotW / keys.length - 3);

      keys.forEach((ym, idx) => {
        const cnt = mCounts[ym];
        const x = padL + (idx / keys.length) * plotW;
        const bh = (cnt / 31) * plotH;
        const y = padT + plotH - bh;
        ctx.fillStyle = ym.startsWith('2026') ? '#10b981' : (ym.startsWith('2025') ? '#06b6d4' : '#6366f1');
        ctx.fillRect(x, y, barW, bh);
      });

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px sans-serif';
      ctx.fillText('24.03', padL, height - 6);
      if (keys.length > 2) {
        const midYm = keys[Math.floor(keys.length / 2)].slice(2).replace('-', '.');
        ctx.fillText(midYm, padL + plotW * 0.46, height - 6);
      }
      const lastYm = keys.length ? keys[keys.length - 1].slice(2).replace('-', '.') : '26.12';
      ctx.fillText(lastYm, width - padR - 30, height - 6);
    }
  }

  // Main Render Function
  function renderApp() {
    const mainEl = document.getElementById('app-main-content');
    if (!mainEl) return;

    if (activeTab === 'log') mainEl.innerHTML = renderLogTab();
    else if (activeTab === 'stats') mainEl.innerHTML = renderStatsTab();
    else if (activeTab === 'calendar') mainEl.innerHTML = renderCalendarTab();
    else mainEl.innerHTML = renderSettingsTab();

    // Update Bottom Nav Active State
    document.querySelectorAll('.bottom-nav-item').forEach((btn) => {
      const t = btn.getAttribute('data-tab');
      if (t === activeTab) btn.classList.add('active');
      else btn.classList.remove('active');
    });

    if (activeTab === 'log') updateTimerUI();
    if (activeTab === 'stats') {
      requestAnimationFrame(() => drawCharts());
    }
  }

  window.renderApp = renderApp;

  window.addEventListener('DOMContentLoaded', () => {
    loadData();
    renderApp();
    if (!localStorage.getItem('s24_update_20261223a')) {
      localStorage.setItem('s24_update_20261223a', '1');
      setTimeout(() => {
        showToast('✓ 운동 기본값 휴식 적용 · 입력 시 마지막 세트 자동 표시 완료!');
      }, 350);
    }
    window.addEventListener('resize', () => {
      if (activeTab === 'stats') drawCharts();
    });
  });
})();
