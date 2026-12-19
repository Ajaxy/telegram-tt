import { requestMeasure, requestMutation } from '../fasterdom/fasterdom';
import {
  clearScan, getScanDroppedSamples, getScanFrames, getScanReport, getScanSamples, type ScanSample,
  setScanHighlighting, setScanRecording, takeScanHighlights,
} from './teactScan';

const PERIODS = [5000, 30000, 60000];
const REFRESH_INTERVAL = 1000;
const HIGHLIGHT_DURATION = 500;
const MAX_VISIBLE_ROWS = 100;
const MAX_TREE_NODES = 150;
const MAX_TREE_DEPTH = 8;
const PANEL_MARGIN = 12;

export function mountTeactScanPanel() {
  const host = document.createElement('div');
  host.id = 'teact-scan';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    button, select { font: inherit; color: inherit; background: #30343c; border: 1px solid #494e58;
      border-radius: 6px; padding: 5px 9px; cursor: pointer; }
    button:hover { background: #414753; }
    .launcher, .panel { position: fixed; z-index: 2147483647; color: #eef0f4; background: #20232a;
      font: 12px/1.5 system-ui, sans-serif; box-shadow: 0 4px 20px #0005; }
    .launcher { right: 12px; bottom: 12px; }
    .panel { right: 12px; bottom: 48px; width: min(660px, calc(100vw - 24px)); max-height: 75vh;
      overflow: auto; padding: 14px; border: 1px solid #494e58; border-radius: 10px; }
    .toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin-bottom: 10px; }
    .dragHandle { display: flex; align-items: center; min-height: 28px; margin-bottom: 8px;
      cursor: grab; user-select: none; touch-action: none; }
    .dragHandle:active { cursor: grabbing; }
    .title { font-size: 17px; font-weight: 650; }
    .scroll { max-height: 38vh; overflow: auto; }
    table { border-collapse: collapse; width: 100%; text-align: right; white-space: nowrap; }
    th, td { padding: 5px 6px; border-bottom: 1px solid #383d46; }
    th:first-child, td:first-child { text-align: left; }
    th { position: sticky; top: 0; background: #20232a; }
    td button { border: 0; background: transparent; padding: 0; text-align: left; }
    .detail { overflow-wrap: anywhere; color: #c4cbd7; margin-top: 10px; }
    .detail button { margin: 3px; }
    .detail details { margin-left: 12px; }
    .detail summary { cursor: pointer; }
    .frames { max-height: 38vh; overflow: auto; }
    .frames button { display: block; margin: 3px 0; }
    canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483646; }
    [hidden] { display: none !important; }
  `;
  shadow.append(style);
  const canvas = document.createElement('canvas');
  shadow.append(canvas);
  const context = canvas.getContext('2d')!;

  const launcher = document.createElement('button');
  launcher.className = 'launcher';
  launcher.textContent = 'Teact Scan';
  shadow.append(launcher);

  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.hidden = true;
  shadow.append(panel);
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  panel.append(toolbar);
  const status = document.createElement('div');
  panel.append(status);
  const title = document.createElement('strong');
  title.className = 'title';
  title.textContent = 'Operations profiler';
  const dragHandle = document.createElement('div');
  dragHandle.className = 'dragHandle';
  dragHandle.title = 'Drag to move';
  dragHandle.append(title);
  panel.prepend(dragHandle);
  const pause = document.createElement('button');
  const reset = document.createElement('button');
  reset.textContent = 'Clear';
  const highlight = document.createElement('button');
  const session = document.createElement('button');
  const download = document.createElement('button');
  download.textContent = 'Export trace';
  const view = document.createElement('button');
  view.textContent = 'Slow frames';
  const period = document.createElement('select');
  period.setAttribute('aria-label', 'Recording period');
  for (const value of PERIODS) {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = `${value / 1000} sec`;
    period.append(option);
  }
  period.value = String(PERIODS[1]);
  const sort = document.createElement('select');
  sort.setAttribute('aria-label', 'Sort operations');
  for (const value of ['total', 'self', 'average', 'p95', 'p99', 'max', 'calls']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    sort.append(option);
  }
  toolbar.append(pause, reset, session, download, highlight, period, sort, view);
  const scroll = document.createElement('div');
  scroll.className = 'scroll';
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const label of ['Operation', 'Calls', 'Total ms', 'Self ms', 'Avg ms', 'P50 ms', 'P95 ms', 'P99 ms', 'Max ms']) {
    const cell = document.createElement('th');
    cell.textContent = label;
    head.append(cell);
  }
  const body = table.createTBody();
  scroll.append(table);
  panel.append(scroll);
  const frames = document.createElement('div');
  frames.className = 'frames';
  frames.hidden = true;
  panel.append(frames);
  const detail = document.createElement('div');
  detail.className = 'detail';
  panel.append(detail);

  let isRecording = false;
  let isHighlighting = false;
  let highlightScheduled = false;
  let animationId = 0;
  let sessionState: 'recording' | 'saved' | undefined;
  let isFrameView = false;
  let selected: { sampleId: number } | { frameStart: number; duration: number } | undefined;
  let detailVersion = 0;
  let rectangles: { rect: DOMRect; time: number }[] = [];
  let position: { x: number; y: number } | undefined;
  let drag: { pointerId: number; offsetX: number; offsetY: number; width: number; height: number } | undefined;
  let positionScheduled = false;

  function setPanelPosition(x: number, y: number, width: number, height: number) {
    position = {
      x: Math.max(0, Math.min(x, Math.max(0, window.innerWidth - width - PANEL_MARGIN))),
      y: Math.max(0, Math.min(y, Math.max(0, window.innerHeight - height - PANEL_MARGIN))),
    };
    if (positionScheduled) return;
    positionScheduled = true;
    requestMutation(() => {
      positionScheduled = false;
      if (!position) return;
      panel.style.left = `${position.x}px`;
      panel.style.top = `${position.y}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    });
  }

  function constrainPanel() {
    if (!position || panel.hidden) return;
    requestMeasure(() => {
      if (!position || panel.hidden) return;
      const { width, height } = panel.getBoundingClientRect();
      setPanelPosition(position.x, position.y, width, height);
    });
  }

  dragHandle.onpointerdown = (event) => {
    if (event.button !== 0 || drag) return;
    const rect = panel.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top,
      width: rect.width, height: rect.height,
    };
    dragHandle.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  dragHandle.onpointermove = (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    setPanelPosition(event.clientX - drag.offsetX, event.clientY - drag.offsetY, drag.width, drag.height);
  };
  dragHandle.onlostpointercapture = () => {
    drag = undefined;
  };
  dragHandle.onpointerup = (event) => {
    if (drag?.pointerId === event.pointerId) dragHandle.releasePointerCapture(event.pointerId);
  };
  dragHandle.onpointercancel = (event) => {
    if (drag?.pointerId === event.pointerId) dragHandle.releasePointerCapture(event.pointerId);
  };
  new ResizeObserver(constrainPanel).observe(panel);
  window.addEventListener('resize', constrainPanel);

  function drawHighlights() {
    const now = performance.now();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    rectangles = rectangles.filter(({ time }) => now - time < HIGHLIGHT_DURATION);
    for (const { rect, time } of rectangles) {
      context.strokeStyle = `rgba(0, 180, 255, ${1 - (now - time) / HIGHLIGHT_DURATION})`;
      context.lineWidth = 2;
      context.strokeRect(rect.x, rect.y, rect.width, rect.height);
    }
    animationId = rectangles.length ? requestAnimationFrame(drawHighlights) : 0;
  }

  function scheduleHighlights() {
    if (highlightScheduled) return;
    highlightScheduled = true;
    requestMeasure(() => {
      highlightScheduled = false;
      const getters = takeScanHighlights();
      if (!isHighlighting || !isRecording) return;
      const time = performance.now();
      const bounds = getters.flatMap((getElements) => getElements())
        .filter((element) => element.isConnected)
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width && rect.height);
      requestMutation(() => {
        if (!isHighlighting || !isRecording) return;
        rectangles.push(...bounds.map((rect) => ({ rect, time })));
        if (!animationId) animationId = requestAnimationFrame(drawHighlights);
      });
    });
  }

  function getPeriod() {
    return sessionState ? Infinity : Number(period.value);
  }

  function updateControls() {
    pause.textContent = isRecording ? 'Pause' : 'Resume';
    session.textContent = sessionState === 'recording' ? 'Stop session' : 'Record session';
    download.disabled = !sessionState || sessionState === 'recording';
    period.disabled = Boolean(sessionState);
    highlight.textContent = isHighlighting ? 'Highlight on' : 'Highlight off';
    view.textContent = isFrameView ? 'Operations' : 'Slow frames';
    scroll.hidden = isFrameView;
    frames.hidden = !isFrameView;
    sort.hidden = isFrameView;
    setScanRecording(isRecording);
    setScanHighlighting(isHighlighting, scheduleHighlights);
    if (!isRecording || !isHighlighting) {
      cancelAnimationFrame(animationId);
      animationId = 0;
      rectangles = [];
      context.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function addDetailButton(label: string, callback: VoidFunction) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = callback;
    detail.append(button);
    return button;
  }

  function showTree(roots: ScanSample[], samples: ScanSample[]) {
    const children = new Map<number, ScanSample[]>();
    for (const sample of samples) {
      if (sample.parentId === undefined) continue;
      const list = children.get(sample.parentId) || [];
      list.push(sample);
      children.set(sample.parentId, list);
    }
    let count = 0;
    function addNode(sample: ScanSample, parent: HTMLElement, depth: number) {
      if (count++ >= MAX_TREE_NODES || depth >= MAX_TREE_DEPTH) return;
      const node = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = `${sample.category} · ${sample.name} · ${sample.duration.toFixed(2)} ms`
        + ` (self ${sample.self.toFixed(2)})`;
      node.append(summary);
      parent.append(node);
      for (const child of children.get(sample.id) || []) addNode(child, node, depth + 1);
    }
    for (const root of roots) addNode(root, detail, 0);
    if (count >= MAX_TREE_NODES) detail.append('Tree limited to 150 operations.');
  }

  async function showSources(sample: ScanSample) {
    const version = detailVersion;
    try {
      const query = new URLSearchParams({ category: sample.category, name: sample.name });
      const response = await fetch(`/__teact-scan/sources?${query}`);
      if (!response.ok) throw new Error('Source lookup failed');
      const locations: { file: string; line: number }[] = await response.json();
      if (version !== detailVersion) return;
      if (!locations.length) {
        detail.append(' Source location unavailable.');
        return;
      }
      for (const { file, line } of locations.slice(0, MAX_VISIBLE_ROWS)) {
        addDetailButton(`${file}:${line}`, () => {
          void fetch(`/__open-in-editor?${new URLSearchParams({ file: `${file}:${line}` })}`);
        });
      }
    } catch {
      if (version === detailVersion) detail.append(' Source lookup failed.');
    }
  }

  function showDetail() {
    detailVersion++;
    detail.replaceChildren();
    if (!selected) {
      detail.textContent = 'Select an operation or slow frame to inspect its call tree.';
      return;
    }
    const samples = getScanSamples(getPeriod());
    if ('frameStart' in selected) {
      const { frameStart, duration } = selected;
      const overlapping = samples.filter((sample) => (
        sample.start < frameStart + duration && sample.start + sample.duration > frameStart
      ));
      const ids = new Set(overlapping.map(({ id }) => id));
      detail.append(`Frame gap · ${duration.toFixed(1)} ms · ${overlapping.length} operations`);
      showTree(overlapping.filter(({ parentId }) => parentId === undefined || !ids.has(parentId)), overlapping);
      return;
    }
    const { sampleId } = selected;
    const sample = samples.find(({ id }) => id === sampleId);
    if (!sample) {
      detail.textContent = 'Sample expired. Select an operation again.';
      return;
    }
    detail.append(`${sample.category} · ${sample.name} · ${sample.duration.toFixed(2)} ms`);
    if (sample.instanceId) detail.append(` · Instance #${sample.instanceId}`);
    if (sample.reason?.length) detail.append(` · ${sample.reason.join(' · ')}`);
    addDetailButton('Find source', () => {
      void showSources(sample);
    });
    for (const id of sample.actionIds || []) {
      const action = samples.find((item) => item.id === id);
      if (action) {
        addDetailButton(`Action · ${action.name}`, () => {
          selected = { sampleId: id };
          showDetail();
        });
      }
    }
    showTree([sample], samples);
  }

  function refresh() {
    if (panel.hidden) return;
    const dropped = getScanDroppedSamples();
    status.textContent = dropped ? `Buffer full · ${dropped} older operations discarded` : '';
    if (isFrameView) {
      const fragment = document.createDocumentFragment();
      for (const frame of getScanFrames(getPeriod()).slice().reverse()) {
        const button = document.createElement('button');
        button.textContent = `Frame gap · ${frame.duration.toFixed(1)} ms · ${frame.start.toFixed(1)} ms`;
        button.onclick = () => {
          selected = { frameStart: frame.start, duration: frame.duration };
          showDetail();
        };
        fragment.append(button);
      }
      if (!fragment.childNodes.length) fragment.append('No frame gaps above 16.7 ms in this period.');
      frames.replaceChildren(fragment);
      return;
    }
    const report = getScanReport(getPeriod());
    const sortKey = sort.value as 'total' | 'self' | 'average' | 'p95' | 'p99' | 'max' | 'calls';
    report.sort((a, b) => b[sortKey] - a[sortKey]);
    const samples = getScanSamples(getPeriod());
    const slowest = new Map<string, ScanSample>();
    for (const sample of samples) {
      const key = `${sample.category}:${sample.name}`;
      const previous = slowest.get(key);
      if (!previous || sample.duration > previous.duration) slowest.set(key, sample);
    }
    const fragment = document.createDocumentFragment();
    for (const operation of report.slice(0, MAX_VISIBLE_ROWS)) {
      const row = document.createElement('tr');
      const name = document.createElement('button');
      name.textContent = `${operation.category} · ${operation.name}`;
      name.onclick = () => {
        const sample = slowest.get(`${operation.category}:${operation.name}`);
        if (sample) selected = { sampleId: sample.id };
        showDetail();
      };
      row.insertCell().append(name);
      for (const value of [
        operation.calls, operation.total.toFixed(1), operation.self.toFixed(1),
        operation.average.toFixed(2), operation.p50.toFixed(2), operation.p95.toFixed(2),
        operation.p99.toFixed(2), operation.max.toFixed(2),
      ]) {
        row.insertCell().textContent = String(value);
      }
      fragment.append(row);
    }
    body.replaceChildren(fragment);
  }

  function stopSession() {
    sessionState = 'saved';
    isRecording = false;
    updateControls();
    refresh();
  }

  launcher.onclick = () => {
    panel.hidden = !panel.hidden;
    constrainPanel();
    if (panel.hidden && sessionState === 'recording') {
      stopSession();
      return;
    }
    isRecording = !panel.hidden && sessionState !== 'saved';
    updateControls();
    refresh();
    showDetail();
  };
  pause.onclick = () => {
    if (sessionState === 'recording') {
      stopSession();
      return;
    }
    if (sessionState === 'saved') {
      sessionState = undefined;
      clearScan();
      selected = undefined;
    }
    isRecording = !isRecording;
    updateControls();
    refresh();
    showDetail();
  };
  reset.onclick = () => {
    clearScan();
    selected = undefined;
    if (sessionState === 'saved') sessionState = undefined;
    updateControls();
    refresh();
    showDetail();
  };
  session.onclick = () => {
    if (sessionState === 'recording') {
      stopSession();
      return;
    }
    clearScan();
    selected = undefined;
    sessionState = 'recording';
    isRecording = true;
    updateControls();
    refresh();
    showDetail();
  };
  download.onclick = () => {
    const events = getScanSamples(Infinity).map((sample) => ({
      name: sample.name, cat: sample.category, ph: 'X', pid: 1, tid: 1,
      ts: sample.start * 1000, dur: sample.duration * 1000,
      args: { selfMs: sample.self, instanceId: sample.instanceId, reason: sample.reason, actionIds: sample.actionIds },
    }));
    const blob = new Blob([JSON.stringify({ traceEvents: events })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'teact-scan-trace.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), REFRESH_INTERVAL);
  };
  highlight.onclick = () => {
    isHighlighting = !isHighlighting;
    updateControls();
  };
  view.onclick = () => {
    isFrameView = !isFrameView;
    selected = undefined;
    updateControls();
    refresh();
    showDetail();
  };
  period.onchange = refresh;
  sort.onchange = refresh;
  showDetail();
  updateControls();
  document.body.append(host);
  window.setInterval(() => {
    if (isRecording) refresh();
  }, REFRESH_INTERVAL);
}
