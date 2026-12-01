'use strict';

const PRESETS = {
  classic: [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2],
  belady: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5],
  locality: [1, 2, 3, 1, 2, 4, 1, 2, 3, 4, 1, 2, 3, 4],
  sequential: [0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6]
};

const ALGORITHMS = [
  { id: 'fifo', name: 'FIFO', colorClass: 'fifo-fill' },
  { id: 'lru', name: 'LRU', colorClass: 'lru-fill' },
  { id: 'optimal', name: 'OPT', colorClass: 'optimal-fill' }
];

const elements = {
  frameCount: document.querySelector('#frame-count'),
  frameValue: document.querySelector('#frame-value'),
  frameDecrease: document.querySelector('#frame-decrease'),
  frameIncrease: document.querySelector('#frame-increase'),
  referenceInput: document.querySelector('#reference-input'),
  presetSelect: document.querySelector('#preset-select'),
  randomButton: document.querySelector('#random-button'),
  applyButton: document.querySelector('#apply-button'),
  sequencePreview: document.querySelector('#sequence-preview'),
  inputError: document.querySelector('#input-error'),
  stepNumber: document.querySelector('#step-number'),
  stepTotal: document.querySelector('#step-total'),
  stepBack: document.querySelector('#step-back'),
  stepNext: document.querySelector('#step-next'),
  runAll: document.querySelector('#run-all'),
  reset: document.querySelector('#reset-button'),
  speed: document.querySelector('#speed-select'),
  progressValue: document.querySelector('#progress-value'),
  progressBar: document.querySelector('#progress-bar'),
  referenceQueue: document.querySelector('#reference-queue'),
  winnerStrip: document.querySelector('#winner-strip')
};

let frameCount = 3;
let references = PRESETS.classic.slice();
let currentStep = 0;
let histories = {};
let playbackTimer = null;
let isPlaying = false;

function parseReferences(value) {
  const raw = value.trim();
  if (!raw) throw new Error('Enter at least one page reference.');
  const tokens = raw.split(/[\s,]+/).filter(Boolean);
  if (tokens.length > 80) throw new Error('Use 80 references or fewer for this simulator.');
  const parsed = tokens.map((token) => {
    if (!/^\d+$/.test(token)) throw new Error(`"${token}" is not a valid page number. Use non-negative integers.`);
    const number = Number(token);
    if (!Number.isSafeInteger(number) || number > 9999) throw new Error('Page numbers must be between 0 and 9999.');
    return number;
  });
  return parsed;
}

function createInitialState(count) {
  return {
    frames: Array(count).fill(null),
    hits: 0,
    faults: 0,
    fifoPointer: 0,
    lastUsed: {},
    lastResult: null,
    lastPage: null,
    lastAction: 'Waiting for first reference',
    changedFrame: -1
  };
}

function cloneState(state) {
  return {
    ...state,
    frames: state.frames.slice(),
    lastUsed: { ...state.lastUsed }
  };
}

function firstEmptyFrame(frames) {
  return frames.findIndex((page) => page === null);
}

function chooseVictim(algorithm, state, step, sequence) {
  if (algorithm === 'fifo') return state.fifoPointer;
  if (algorithm === 'lru') {
    let victim = 0;
    let oldestUse = Infinity;
    state.frames.forEach((page, index) => {
      const usedAt = state.lastUsed[page] ?? -1;
      if (usedAt < oldestUse) {
        oldestUse = usedAt;
        victim = index;
      }
    });
    return victim;
  }

  let victim = 0;
  let farthestNextUse = -1;
  state.frames.forEach((page, index) => {
    const nextUse = sequence.indexOf(page, step + 1);
    const distance = nextUse === -1 ? Infinity : nextUse;
    if (distance > farthestNextUse) {
      farthestNextUse = distance;
      victim = index;
    }
  });
  return victim;
}

function executeReference(algorithm, previousState, page, step, sequence) {
  const state = cloneState(previousState);
  state.lastPage = page;
  state.changedFrame = -1;
  const hitIndex = state.frames.indexOf(page);

  if (hitIndex !== -1) {
    state.hits += 1;
    state.lastResult = 'hit';
    state.lastAction = `Page ${page} is already in frame ${hitIndex + 1}.`;
    state.changedFrame = hitIndex;
  } else {
    state.faults += 1;
    state.lastResult = 'fault';
    let targetIndex = firstEmptyFrame(state.frames);
    if (targetIndex === -1) {
      targetIndex = chooseVictim(algorithm, state, step, sequence);
      const removedPage = state.frames[targetIndex];
      state.lastAction = `Page ${removedPage} replaced by page ${page}.`;
    } else {
      state.lastAction = `Page ${page} loaded into empty frame ${targetIndex + 1}.`;
    }
    state.frames[targetIndex] = page;
    state.changedFrame = targetIndex;
  }

  if (algorithm === 'fifo' && hitIndex === -1 && firstEmptyFrame(previousState.frames) === -1) {
    state.fifoPointer = (state.fifoPointer + 1) % state.frames.length;
  }
  if (algorithm === 'lru') state.lastUsed[page] = step;
  return state;
}

function buildHistory(sequence, count, algorithm) {
  const snapshots = [createInitialState(count)];
  sequence.forEach((page, step) => {
    const next = executeReference(algorithm, snapshots[step], page, step, sequence);
    snapshots.push(next);
  });
  return snapshots;
}

function buildAllHistories() {
  histories = {};
  ALGORITHMS.forEach(({ id }) => {
    histories[id] = buildHistory(references, frameCount, id);
  });
}

function getStats(state) {
  const processed = state.hits + state.faults;
  return {
    hits: state.hits,
    faults: state.faults,
    ratio: processed ? state.hits / processed : 0,
    processed
  };
}

function renderPreview() {
  elements.sequencePreview.innerHTML = references.map((page) => `<span class="preview-chip">${page}</span>`).join('');
}

function renderReferenceQueue() {
  elements.referenceQueue.innerHTML = references.map((page, index) => {
    const classNames = ['reference-token'];
    if (index < currentStep) classNames.push('processed');
    if (index === currentStep && currentStep < references.length) classNames.push('current');
    return `<span class="${classNames.join(' ')}" aria-label="Reference ${index + 1}: page ${page}">${page}</span>`;
  }).join('');
  const current = elements.referenceQueue.querySelector('.current');
  if (current) current.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

function renderFrames(algorithm, state) {
  const container = document.querySelector(`#${algorithm}-frames`);
  container.innerHTML = state.frames.map((page, index) => {
    const isFilled = page !== null;
    const isChanged = state.lastResult && state.changedFrame === index;
    const classes = ['memory-frame'];
    if (isFilled) classes.push('filled');
    if (isChanged && currentStep > 0) classes.push('changed');
    return `<div class="${classes.join(' ')}"><span class="frame-index">F${index + 1}</span>${isFilled ? `<strong class="frame-page">${page}</strong><span class="frame-state">LOADED</span>` : '<span class="empty-frame">EMPTY</span>'}</div>`;
  }).join('');
}

function renderAlgorithm(algorithm) {
  const state = histories[algorithm][currentStep];
  const stats = getStats(state);
  renderFrames(algorithm, state);
  document.querySelector(`#${algorithm}-hits`).textContent = stats.hits;
  document.querySelector(`#${algorithm}-faults`).textContent = stats.faults;
  document.querySelector(`#${algorithm}-ratio`).textContent = stats.processed ? `${(stats.ratio * 100).toFixed(1)}%` : '—';
  const result = document.querySelector(`#${algorithm}-result`);
  result.textContent = state.lastResult ? state.lastResult.toUpperCase() : 'WAITING';
  result.className = `state-result ${state.lastResult || ''}`;
  document.querySelector(`#${algorithm}-action`).textContent = state.lastAction;
  const history = document.querySelector(`#${algorithm}-history`);
  history.innerHTML = references.map((_, index) => {
    if (index >= currentStep) return '<span class="outcome-step future">·</span>';
    const resultAtStep = histories[algorithm][index + 1].lastResult;
    return `<span class="outcome-step ${resultAtStep}" title="Step ${index + 1}: ${resultAtStep}">${resultAtStep === 'hit' ? 'H' : 'F'}</span>`;
  }).join('');
}

function createMetricValues(target, values, format) {
  target.innerHTML = ALGORITHMS.map(({ id, name }) => {
    const value = values[id];
    return `<div class="metric-value">${format(value)}<small>${name}</small></div>`;
  }).join('');
}

function createMetricBars(target, values, maxValue, format) {
  target.innerHTML = ALGORITHMS.map(({ id, name, colorClass }) => {
    const value = values[id];
    const width = maxValue > 0 ? Math.max(0, Math.min(100, (value / maxValue) * 100)) : 0;
    return `<div class="metric-bar-row"><span>${name}</span><div class="bar-track"><div class="bar-fill ${colorClass}" style="width:${width}%"></div></div><span class="metric-bar-number">${format(value)}</span></div>`;
  }).join('');
}

function renderComparison() {
  const stats = {};
  ALGORITHMS.forEach(({ id }) => { stats[id] = getStats(histories[id][currentStep]); });
  const faults = Object.fromEntries(ALGORITHMS.map(({ id }) => [id, stats[id].faults]));
  const hits = Object.fromEntries(ALGORITHMS.map(({ id }) => [id, stats[id].hits]));
  const ratios = Object.fromEntries(ALGORITHMS.map(({ id }) => [id, stats[id].ratio * 100]));
  const maxFaults = Math.max(1, ...Object.values(faults));
  const maxHits = Math.max(1, ...Object.values(hits));
  createMetricValues(document.querySelector('#fault-values'), faults, (value) => value);
  createMetricValues(document.querySelector('#hit-values'), hits, (value) => value);
  createMetricValues(document.querySelector('#ratio-values'), ratios, (value) => `${value.toFixed(0)}%`);
  createMetricBars(document.querySelector('#fault-bars'), faults, maxFaults, (value) => value);
  createMetricBars(document.querySelector('#hit-bars'), hits, maxHits, (value) => value);
  createMetricBars(document.querySelector('#ratio-bars'), ratios, 100, (value) => `${value.toFixed(0)}%`);

  if (currentStep === 0) {
    elements.winnerStrip.innerHTML = '<span class="winner-icon">✦</span><span>Run the simulation to find the current leader.</span>';
    return;
  }
  const lowestFaults = Math.min(...Object.values(faults));
  const leaders = ALGORITHMS.filter(({ id }) => faults[id] === lowestFaults).map(({ name }) => name);
  const label = leaders.length === 1 ? `${leaders[0]} currently leads` : `${leaders.join(' and ')} are tied`;
  const suffix = currentStep === references.length ? 'Final result: ' : 'Current result: ';
  elements.winnerStrip.innerHTML = `<span class="winner-icon">✦</span><span>${suffix}<strong>${label}</strong> with ${lowestFaults} page fault${lowestFaults === 1 ? '' : 's'} after ${currentStep} reference${currentStep === 1 ? '' : 's'}.</span>`;
}

function renderControls() {
  const percent = references.length ? Math.round((currentStep / references.length) * 100) : 0;
  elements.stepNumber.textContent = `STEP ${currentStep}`;
  elements.stepTotal.textContent = `${references.length} REFERENCES`;
  elements.progressValue.textContent = `${percent}%`;
  elements.progressBar.style.width = `${percent}%`;
  elements.stepBack.disabled = currentStep === 0;
  elements.stepNext.disabled = currentStep >= references.length;
  elements.runAll.disabled = currentStep >= references.length || isPlaying;
  elements.runAll.innerHTML = isPlaying ? '<span aria-hidden="true">Ⅱ</span> Running…' : '<span aria-hidden="true">▶</span> Run all';
}

function renderAll() {
  renderReferenceQueue();
  ALGORITHMS.forEach(({ id }) => renderAlgorithm(id));
  renderComparison();
  renderControls();
}

function stopPlayback() {
  if (playbackTimer !== null) window.clearTimeout(playbackTimer);
  playbackTimer = null;
  isPlaying = false;
}

function stepForward() {
  if (currentStep >= references.length) return;
  currentStep += 1;
  renderAll();
}

function stepBackward() {
  stopPlayback();
  if (currentStep > 0) currentStep -= 1;
  renderAll();
}

function runAll() {
  if (isPlaying || currentStep >= references.length) return;
  isPlaying = true;
  renderControls();
  const advance = () => {
    if (currentStep >= references.length) {
      stopPlayback();
      renderControls();
      return;
    }
    stepForward();
    if (currentStep < references.length) {
      playbackTimer = window.setTimeout(advance, Number(elements.speed.value));
    } else {
      stopPlayback();
      renderControls();
    }
  };
  advance();
}

function resetSimulation() {
  stopPlayback();
  currentStep = 0;
  buildAllHistories();
  renderAll();
}

function applyConfiguration() {
  stopPlayback();
  try {
    const parsed = parseReferences(elements.referenceInput.value);
    references = parsed;
    frameCount = Number(elements.frameCount.value);
    currentStep = 0;
    elements.inputError.hidden = true;
    buildAllHistories();
    renderPreview();
    renderAll();
  } catch (error) {
    elements.inputError.textContent = error.message;
    elements.inputError.hidden = false;
  }
}

function updateFrameCount(value) {
  const count = Math.max(2, Math.min(6, Number(value)));
  elements.frameCount.value = count;
  elements.frameValue.value = count;
  elements.frameValue.textContent = count;
}

function generateRandomSequence() {
  const length = 14;
  const uniquePages = 6;
  references = Array.from({ length }, () => Math.floor(Math.random() * uniquePages));
  elements.referenceInput.value = references.join(', ');
  elements.presetSelect.value = '';
  renderPreview();
}

function loadPreset() {
  const preset = PRESETS[elements.presetSelect.value];
  if (!preset) return;
  elements.referenceInput.value = preset.join(', ');
  try {
    references = parseReferences(elements.referenceInput.value);
    renderPreview();
    elements.inputError.hidden = true;
  } catch (error) {
    elements.inputError.textContent = error.message;
    elements.inputError.hidden = false;
  }
}

function initialize() {
  updateFrameCount(elements.frameCount.value);
  renderPreview();
  buildAllHistories();
  renderAll();

  elements.frameCount.addEventListener('input', (event) => updateFrameCount(event.target.value));
  elements.frameDecrease.addEventListener('click', () => updateFrameCount(Number(elements.frameCount.value) - 1));
  elements.frameIncrease.addEventListener('click', () => updateFrameCount(Number(elements.frameCount.value) + 1));
  elements.randomButton.addEventListener('click', generateRandomSequence);
  elements.presetSelect.addEventListener('change', loadPreset);
  elements.applyButton.addEventListener('click', applyConfiguration);
  elements.stepBack.addEventListener('click', stepBackward);
  elements.stepNext.addEventListener('click', () => {
    stopPlayback();
    stepForward();
  });
  elements.runAll.addEventListener('click', runAll);
  elements.reset.addEventListener('click', resetSimulation);
  elements.speed.addEventListener('change', () => {
    if (isPlaying) {
      stopPlayback();
      runAll();
    }
  });
  elements.referenceInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') applyConfiguration();
  });
}

document.addEventListener('DOMContentLoaded', initialize);
