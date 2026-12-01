'use strict';

const icons = {
  access:'<circle cx="13.5" cy="5" r="2"/><path d="m12 8-.8 5h5l2 5h2M11 10a6 6 0 1 0 5 9"/>',
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
  warning:'<path d="M10.3 4.3 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0zM12 9v4m0 3h.01"/>',
  bookmark:'<path d="M6 4h12v17l-6-4-6 4z"/>', plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  pin:'<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  dot:'<circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  route:'<circle cx="6" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="M8 6h7a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h7"/>',
  swap:'<path d="M8 19V5m-4 4 4-4 4 4m4-4v14m-4-4 4 4 4-4"/>',
  slope:'<path d="M3 19h18V7L3 19zm5-9 5-3M10 7h3v3"/>', chevron:'<path d="m6 9 6 6 6-6"/>',
  qr:'<path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h-3zm6 0v2m0 4h-4m-4-9v2m-9-2h4m5-8v3m2 14h-3m8-9h-2"/>',
  settings:'<path d="M4 7h16M4 12h16M4 17h16"/><path d="M8 5v4m8 1v4m-6 1v4"/>',
  target:'<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  building:'<path d="M4 21h16M6 21V6l6-3 6 3v15M9 9h.01M15 9h.01M9 12h.01M15 12h.01M10 21v-5h4v5"/>',
  orbit:'<circle cx="12" cy="12" r="3"/><path d="M21 12a9 4 0 1 0-18 0 9 4 0 1 0 18 0z" transform="rotate(-25 12 12)"/>',
  play:'<path d="m8 5 12 7-12 7z"/>', pause:'<path d="M9 5v14m6-14v14"/>',
  video:'<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19"/>',
  moon:'<path d="M20.7 14.3A9 9 0 0 1 9.7 3.3a9 9 0 1 0 11 11z"/>'
};
const $ = selector => document.querySelector(selector);
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[name]}</svg>`;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const { nodes, places, segments, segmentById, seeded, types, alwaysBlocking, plan, segmentPin } = Campus;
const storeKey = 'accessmap-lpu-v1';
const routablePlaces=places.filter(id=>nodes[id].routeNode);

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey));
    return {
      reports:(saved?.reports??[]).filter(report=>segmentById[report.segment]).map(report=>alwaysBlocking.has(report.type)?{...report,severity:'blocking'}:report),
      routes:(saved?.routes??[]).filter(route=>nodes[route.start]?.routeNode&&nodes[route.end]?.routeNode),
      prefs:saved?.prefs??{},
      checks:Object.fromEntries(Object.entries(saved?.checks??{}).filter(([id,check])=>segmentById[id]&&Number.isFinite(Date.parse(check?.date))))
    };
  } catch { return { reports:[], routes:[], prefs:{},checks:{} }; }
}

let data = load();
function persist(next) {
  try { localStorage.setItem(storeKey,JSON.stringify(next)); } catch { return false; }
  data = next;
  return true;
}

let trip = { start:'block34', end:'library', gentle:true, checkedOnly:false };
let result;
let view = 'map';
let filter = 'all';
let toastTimer;
let detail = null;
let markerSource = null;
let reportPosition = null;
let reportSession = 0;
let serviceReady = false;
let mapMode = '3d';
let simulation = null;
const allHazards = () => [...data.reports,...seeded];
const planningHazards = () => guide.active ? seeded : allHazards();
const mapHazards = () => simulation ? [...planningHazards(),simulation.hazard] : planningHazards();
const titleOf = hazard => types[hazard.type] ?? types.other;
const reportDialog = $('#report-dialog');
const reportForm = $('#report-form');
const checkDialog = $('#check-dialog');
const checkForm = $('#check-form');
let checkSegment = null;
const markerDialog = $('#marker-dialog');
const settingsDialog = $('#settings-dialog');
const mapStage = $('#map-stage');
const canvas = $('#campus-map');
const context = canvas.getContext('2d');
const zoom = { value:1, x:0, y:0 };
let mapTransform = { scale:1, x:0, y:0 };
const camera = {...CampusScene.home};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const flight = { track:null, key:'', progress:0, playing:false, frame:0, last:0, follow:true, manualCamera:false, duration:0 };
const visual = {frame:0,pose:null,reveal:null,impact:null,frozenAt:null};
const guide = {step:0,active:false,running:false,frame:0,elapsed:0,last:0,original:null};
const chapters = [
  { title:'The ramp that ends at a step', detail:'One step at the bottom of a ramp can break the entire wheelchair trip. We’ll simulate that barrier near Block 34.', duration:5000 },
  { title:'Preview the wheelchair trip', detail:'Follow a mapped route from Block 34 to the Central Library. Its ramps and landings still need field checks.', duration:8800 },
  { title:'A step blocks the route', detail:'The simulated step breaks continuous wheelchair access. Follow the mapped alternative.', duration:7300 }
];
const flightPlay = $('#flight-play');
const flightSeek = $('#flight-seek');
const flightFollow = $('#flight-follow');
const mapPanel = $('#campus-explorer');
const immersive = $('#explorer-dialog');
const immersiveControl = $('#immersive-view');
const mapSpot = document.createComment('Campus explorer');
mapPanel.before(mapSpot);
const markerButtons = new Map();

document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
function applyTheme(theme) {
  const light=theme!=='dark';
  document.documentElement.dataset.theme=light?'light':'dark';
  const control=$('#theme-switch');
  const label=light?'Switch to dark theme':'Switch to light theme';
  control.setAttribute('aria-label',label);
  control.title=label;
  control.innerHTML=icon(light?'moon':'sun');
}
applyTheme(data.prefs.theme);
$('#theme-switch').addEventListener('click',()=>{
  const theme=document.documentElement.dataset.theme==='light' ? 'dark' : 'light';
  persist({...data,prefs:{...data.prefs,theme}});
  applyTheme(theme);
});
$('#campus-span').textContent=`${(CampusData.campusSpan/1000).toFixed(2)} km north to south`;
const placeOptions = routablePlaces.map(id => `<option value="${id}">${escapeHTML(nodes[id].name)}</option>`).join('');
$('#start').innerHTML = $('#end').innerHTML = placeOptions;
const sortedSegments = [...segments].sort((a,b) => a.name.localeCompare(b.name));
reportForm.elements.segment.innerHTML = '<option value="">Select a mapped segment</option>' + sortedSegments.map(edge => `<option value="${edge.id}">${escapeHTML(edge.name)} · segment ${edge.shortCode}</option>`).join('');

function announce(message) {
  $('#announcement').textContent = message;
}

function notify(message) {
  announce(message);
  const toast = $('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; },3600);
}

function setFields() {
  $('#start').value = trip.start;
  $('#end').value = trip.end;
  $('#gentle').checked = trip.gentle;
  $('#route-form').elements['access-mode'].value=trip.checkedOnly?'checked':'preview';
  document.querySelectorAll('[data-campus-trip]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.campusTrip===`${trip.start}/${trip.end}`)));
}

function routeKey(route) { return `${route.start}/${route.end}/${Boolean(route.gentle)}/${Boolean(route.checkedOnly)}`; }
function distanceLabel(metres) { return metres >= 1000 ? `${(metres/1000).toFixed(2)} km` : `${Math.round(metres)} m`; }
function minuteLabel(metres) { return `${Math.max(1,Math.ceil(metres/65))} min`; }
function statusLabel(hazard) { return hazard.severity === 'blocking' ? 'Blocking' : 'Caution'; }
function slopeLabel(edge) { return edge.slope==null ? 'Slope unmeasured' : `Mapped slope 1:${edge.slope}`; }

function playAlert() {
  if (data.prefs.haptic && typeof navigator.vibrate === 'function') navigator.vibrate([100,65,100]);
  if (!data.prefs.audio || !window.AudioContext) return;
  try {
    const audio = new AudioContext();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime;
    oscillator.frequency.setValueAtTime(550,start);
    oscillator.frequency.setValueAtTime(660,start + .11);
    gain.gain.setValueAtTime(.065,start);
    gain.gain.exponentialRampToValueAtTime(.001,start + .28);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.onended = () => { audio.close().catch(() => {}); };
    oscillator.start();
    oscillator.stop(start + .3);
  } catch { /* Audio can be unavailable in embedded browsers. */ }
}

function refreshTrip(userAction = false) {
  if (simulation && simulation.tripKey!==routeKey(trip)) simulation = null;
  const preview=plan(trip.start,trip.end,trip.gentle,mapHazards());
  result=trip.checkedOnly ? plan(trip.start,trip.end,trip.gentle,mapHazards(),new Set(Object.keys(data.checks))) : preview;
  result.auditRoute=result.route??preview.route;
  setFields();
  renderSummary();
  renderDirections();
  renderAccessAudit();
  syncFlight();
  renderSimulation();
  renderMap();
  updateHazardCounter();
  if (userAction) {
    if (result.avoided.length || result.cautions.length) playAlert();
    if (trip.start === trip.end) announce('Choose two different locations to plan a route.');
    else if (!result.route) announce(trip.checkedOnly?'No complete route using your field checks.':'No matching route in the mapped network.');
    else announce(`Route updated. ${distanceLabel(result.route.distance)}, about ${minuteLabel(result.route.distance)}. ${result.avoided.length ? 'A barrier was avoided.' : ''}`);
  }
}

function drawAtNextFrame() {
  if (!visual.frame && visual.frozenAt==null && (visual.pose || visual.reveal || visual.impact)) visual.frame=requestAnimationFrame(tickVisual);
}

function tickVisual(now) {
  visual.frame=0;
  if (visual.pose) {
    const {from,to,start,duration}=visual.pose;
    const fraction=CampusScene.ease((now-start)/duration);
    for(const key of Object.keys(to)) camera[key]=from[key]+(to[key]-from[key])*fraction;
    if(fraction>=1) visual.pose=null;
  }
  if(visual.reveal && now>=visual.reveal.start+visual.reveal.duration) visual.reveal=null;
  if(visual.impact && now>=visual.impact.start+visual.impact.duration) visual.impact=null;
  if (!flight.playing) renderMap();
  drawAtNextFrame();
}

function motionProgress(effect,now=visual.frozenAt??performance.now()) {
  return effect ? CampusScene.clamp((now-effect.start)/effect.duration,0,1) : null;
}

function moveCamera(target,duration=750) {
  if(reducedMotion.matches || mapMode!=='3d') { visual.pose=null; Object.assign(camera,target); renderMap(); return; }
  const from={...camera};
  visual.pose={from,to:{...from,...target},start:visual.frozenAt??performance.now(),duration};
  drawAtNextFrame();
}

function revealRoute(delayed=false) {
  if(reducedMotion.matches || !flight.track) { visual.reveal=null; return; }
  const now=visual.frozenAt??performance.now();
  visual.reveal={start:now+(delayed?390:0),duration:delayed?1640:1100};
  if(delayed) visual.impact={start:now,duration:2260};
  drawAtNextFrame();
}

function freezeVisual() {
  if(visual.frame) cancelAnimationFrame(visual.frame);
  visual.frame=0;
  visual.frozenAt??=performance.now();
}

function resumeVisual() {
  if(visual.frozenAt!=null) {
    const elapsed=performance.now()-visual.frozenAt;
    for(const effect of [visual.pose,visual.reveal,visual.impact]) if(effect) effect.start+=elapsed;
    visual.frozenAt=null;
  }
  drawAtNextFrame();
}

function syncFlight() {
  const route = result.route;
  const key = [routeKey(trip),...(route?.steps.map(({edge}) => edge.id) ?? [])].join('/');
  if (flight.key!==key) {
    pauseFlight();
    flight.key=key;
    flight.track=CampusScene.makeTrack(route);
    flight.progress=0;
    flight.manualCamera=false;
    flight.duration=CampusScene.clamp((route?.distance ?? 0)*26,8500,24000);
    renderProfile(route);
    revealRoute(Boolean(simulation));
  }
  renderFlightControls();
}

function renderFlightControls(traveller = CampusScene.pointOnTrack(flight.track,flight.progress)) {
  flightPlay.disabled = flightSeek.disabled = !flight.track;
  flightFollow.disabled = mapMode==='2d' || reducedMotion.matches;
  flightFollow.setAttribute('aria-pressed',String(flight.follow && !flight.manualCamera && !reducedMotion.matches));
  const label = flight.playing ? 'Pause flythrough' : flight.progress>=1 ? 'Replay route' : flight.progress>0 ? 'Resume flythrough' : 'Fly through route';
  if (flightPlay.dataset.label!==label) {
    flightPlay.dataset.label=label;
    flightPlay.innerHTML=`<span>${icon(flight.playing?'pause':'play')}</span><span>${label}</span>`;
  }
  flightSeek.value = Math.round(flight.progress*1000);
  const status = !traveller ? 'No route to preview' : flight.progress>=1 ? 'Arrived at ' + nodes[trip.end].name : flight.progress>0 ? traveller.edge.name : 'Ready to preview';
  const distance = traveller ? `${Math.round(traveller.distance)} / ${Math.round(flight.track.distance)} m` : '';
  if ($('#flight-status').textContent!==status) $('#flight-status').textContent=status;
  if ($('#flight-distance').textContent!==distance) $('#flight-distance').textContent=distance;
  flightSeek.setAttribute('aria-valuetext',traveller ? `${Math.round(flight.progress*100)} percent, ${distance}, ${status}` : status);
  if (traveller && flight.profileEdge!==traveller.edge.id) {
    flight.profileEdge=traveller.edge.id;
    $('#profile-context').textContent=`${traveller.edge.name} · ${slopeLabel(traveller.edge)}`;
    document.querySelectorAll('[data-profile-edge]').forEach(button => {
      if (button.dataset.profileEdge===flight.profileEdge) button.setAttribute('aria-current','step');
      else button.removeAttribute('aria-current');
    });
  }
}

function renderProfile(route) {
  const profile=$('#slope-profile');
  const bars=$('#profile-bars');
  profile.hidden=!route?.steps.length;
  flight.profileEdge='';
  if (profile.hidden) { bars.replaceChildren(); return; }
  let covered=0;
  const recorded=route.steps.filter(({edge})=>edge.slope!=null);
  const steepest=Math.min(...recorded.map(({edge})=>edge.slope));
  $('#steepest-grade').textContent=recorded.length ? `${recorded.length}/${route.steps.length} recorded` : 'No surveyed grades';
  $('#steepest-grade').title=recorded.length ? `Steepest recorded grade 1:${steepest}` : 'Mapped geometry does not provide slope values for this route';
  bars.innerHTML=route.steps.map(({edge}) => {
    const progress=covered/route.distance;
    covered+=edge.metres;
    const height=edge.slope==null?24:CampusScene.clamp(12+330/edge.slope,23,48);
    const label=`${edge.name}, segment ${edge.shortCode}, ${Math.round(edge.metres)} metres, ${slopeLabel(edge)}`;
    return `<button type="button" class="profile-segment ${edge.slope==null?'unknown-segment':edge.slope<12?'steep-segment':''}" data-profile-edge="${edge.id}" data-progress="${progress}" aria-label="${escapeHTML(label)}" title="${escapeHTML(label)}" style="--span:${edge.metres};--grade:${height}px"><span>${edge.slope==null?'—':`1:${edge.slope}`}</span></button>`;
  }).join('');
}

function seekFlight(progress) {
  pauseFlight();
  flight.progress=progress;
  renderFlightControls();
  renderMap();
}

function pauseFlight() {
  if (flight.frame) cancelAnimationFrame(flight.frame);
  flight.playing=false; flight.frame=0; flight.last=0;
}

function startFlight() {
  if(!flight.track) return;
  if(flight.progress>=1) flight.progress=0;
  flight.manualCamera=false;
  flight.playing=true;
  flight.last=0;
  flight.frame=requestAnimationFrame(tickFlight);
}

function tickFlight(now) {
  if (!flight.playing) return;
  if (flight.last) flight.progress=Math.min(1,flight.progress+Math.min(64,now-flight.last)/flight.duration);
  flight.last=now;
  if (flight.progress>=1) {
    pauseFlight();
    announce(`Flythrough complete. Arrived at ${nodes[trip.end].name}.`);
  } else flight.frame=requestAnimationFrame(tickFlight);
  renderMap();
  renderFlightControls();
}

function renderSimulation() {
  const control=$('#simulate-block');
  $('#old-route-legend').hidden=!simulation;
  $('#simulation-result').hidden=!simulation;
  $('#scene-comparison').hidden=!simulation;
  control.disabled=!simulation && !result.route?.steps.length;
  $('#simulate-label').textContent=simulation ? 'Clear simulation' : 'Simulate a step';
  control.dataset.active=Boolean(simulation);
  if (!simulation) {
    $('#simulation-status').textContent='';
    return;
  }
  const previous=simulation.before.distance;
  const change=result.route ? `${distanceLabel(previous)} before · ${distanceLabel(result.route.distance)} now` : 'No alternative in the mapped network';
  $('#simulation-status').textContent=`Simulated ramp ending at a step on ${segmentById[simulation.hazard.segment].name}. ${change}. Check the alternative on site.`;
  $('#scene-comparison').innerHTML=result.route ? `<span>Step at ramp landing · simulation</span><strong>${distanceLabel(previous)} <span aria-hidden="true">→</span> ${distanceLabel(result.route.distance)}</strong>` : '<strong>No wheelchair detour in this mode</strong>';
}

function toggleSimulation() {
  if (simulation) {
    simulation=null;
    visual.impact=null;
    clearMapDetail();
    refreshTrip();
    notify('Simulation cleared.');
    return;
  }
  if (!result.route?.steps.length) return;
  const before=result.route;
  const checked=trip.checkedOnly ? new Set(Object.keys(data.checks)) : null;
  const affected=before.steps.map(({edge}) => ({edge,alternate:plan(trip.start,trip.end,trip.gentle,[...planningHazards(),{segment:edge.id,severity:'blocking',type:'ramp-step'}],checked).route}));
  const alternatives=affected.filter(option=>option.alternate).sort((a,b)=>b.alternate.distance-a.alternate.distance);
  const best=(guide.active&&alternatives.find(option=>option.edge.name.endsWith('Block 34'))) || alternatives[0] || affected[0];
  const hazard={ id:'simulated-closure', segment:best.edge.id, type:'ramp-step', severity:'blocking', note:'Practice scenario from the project. This marker shows a simulated step at the end of a ramp.', simulated:true };
  const wasPlaying=flight.playing;
  const beforeKey=flight.key;
  simulation={ tripKey:routeKey(trip),before,beforeTrack:flight.track,hazard };
  refreshTrip();
  if (!flight.track && !reducedMotion.matches) {
    visual.impact={start:performance.now(),duration:2260};
    drawAtNextFrame();
  }
  if (wasPlaying && flight.track && beforeKey!==flight.key) {
    flight.playing=true;
    flight.frame=requestAnimationFrame(tickFlight);
    renderFlightControls();
  }
  notify(result.route ? `Simulation applied. Route changed to ${distanceLabel(result.route.distance)}.` : 'Simulation applied. No alternative is mapped.');
}

function renderSummary() {
  const summary = $('#route-summary');
  if (trip.start === trip.end || !result.route) {
    const message = trip.start === trip.end ? 'Choose a different destination.' : trip.checkedOnly ? 'No complete route using your field checks' : 'No mapped wheelchair route matches these settings';
    const action = result.auditRoute?.steps.length ? '<button type="button" class="quiet-button audit-link" data-open-audit>Review the mapped segments</button>' : '';
    summary.innerHTML = `<div class="result-card empty"><div class="result-row"><h3>${icon('info')} ${message}</h3></div>${action}</div>`;
    return;
  }
  const saved = data.routes.some(route => routeKey(route) === routeKey(trip));
  const warningParts = [];
  if (result.avoided.length) warningParts.push(`Avoids ${result.avoided.map(edge => edge.name).join(', ')}.`);
  if (result.cautions.length) warningParts.push(`Caution on ${result.cautions.map(edge => edge.name).join(', ')}.`);
  const warning = warningParts.length ? `<p class="route-alert">${icon('warning')}<span>${escapeHTML(warningParts.join(' '))}</span></p>` : '';
  const total=result.route.steps.length;
  const checked=result.route.steps.filter(({edge})=>isFieldChecked(edge)).length;
  const title=trip.checkedOnly?'Route using your checks':'Wheelchair route preview';
  summary.innerHTML = `<div class="result-card"><div class="result-row"><h3>${icon('access')} ${title}</h3><button type="button" class="icon-button" id="save-trip" aria-pressed="${saved}" aria-label="${saved ? 'Unsave route':'Save route'}" title="${saved ? 'Unsave route':'Save route'}">${icon('bookmark')}</button></div><p class="metrics"><strong>${distanceLabel(result.route.distance)}</strong><span>·</span><span>Est. ${minuteLabel(result.route.distance)}</span>${result.detour>=1 ? `<span>· ${distanceLabel(result.detour)} detour</span>`:''}</p><div class="access-count"><strong>${checked} of ${total} field checked</strong><progress value="${checked}" max="${total}" aria-label="Field checked route segments"></progress></div><p class="route-audit">${checked===total?'Check entrance access and current conditions.':'Sections without field checks may have wheelchair barriers.'}</p><button type="button" class="quiet-button audit-link" data-open-audit>Review access checks</button>${warning}</div>`;
}

function isFieldChecked(edge) { return !guide.active && Boolean(data.checks[edge.id]); }

function renderAccessAudit() {
  const audit=$('#access-audit');
  const steps=result.auditRoute?.steps??[];
  audit.hidden=!steps.length||guide.active;
  if(audit.hidden) { $('#audit-segments').replaceChildren(); return; }
  const count=steps.filter(({edge})=>isFieldChecked(edge)).length;
  $('#access-audit-caption').textContent=`${count} of ${steps.length} mapped segments have your field check.`;
  const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium'});
  $('#audit-segments').innerHTML=steps.map(({edge})=>{
    const check=data.checks[edge.id];
    const status=check?`Checked ${date.format(new Date(check.date))}`:'Field check needed';
    return `<li><div><strong>${escapeHTML(edge.name)}</strong><span>Segment ${edge.shortCode} · ${distanceLabel(edge.metres)} · ${slopeLabel(edge)}</span></div><span class="check-status${check?' checked':''}">${icon(check?'check':'info')}${status}</span><button type="button" class="button secondary" data-field-check="${edge.id}" aria-label="${check?'Edit':'Record'} field check for segment ${edge.shortCode}">${check?'Edit check':'Record check'}</button></li>`;
  }).join('');
}

function openFieldCheck(id) {
  const edge=segmentById[id];
  if(!edge || guide.active) return;
  checkSegment=id;
  checkForm.reset();
  const recorded=Boolean(data.checks[id]);
  for(const field of checkForm.querySelectorAll('input[type=checkbox]')) field.checked=recorded;
  $('#check-path').textContent=`${edge.name} · Segment ${edge.shortCode}`;
  $('#check-error').hidden=true;
  $('#remove-check').hidden=!recorded;
  checkDialog.showModal();
}

function saveFieldCheck(remove=false) {
  if(!checkSegment) return;
  const checks={...data.checks};
  if(remove) delete checks[checkSegment];
  else checks[checkSegment]={date:new Date().toISOString()};
  if(!persist({...data,checks})) {
    $('#check-error').textContent='Browser storage is unavailable. No field check was changed.';
    $('#check-error').hidden=false;
    return;
  }
  const id=checkSegment;
  checkDialog.close();
  refreshTrip();
  ($(`[data-field-check="${id}"]`)??$('[data-open-audit]')??$('#start')).focus();
  notify(remove?'Field check removed.':'Field check saved on this device.');
}

function renderDirections() {
  const list = $('#directions-list');
  const caption = $('#directions-caption');
  if (!result.route?.steps.length) {
    caption.textContent = 'Directions appear when a route is available.';
    list.innerHTML = '';
    return;
  }
  caption.textContent = `${nodes[trip.start].name} to ${nodes[trip.end].name} · ${result.route.steps.length} mapped segments`;
  const groups=[];
  for (const {edge} of result.route.steps) {
    const previous=groups.at(-1);
    const caution=result.cautions.includes(edge);
    if (previous?.name===edge.name && previous.slope===edge.slope && previous.caution===caution) previous.distance+=edge.metres;
    else groups.push({name:edge.name,distance:edge.metres,slope:edge.slope,caution});
  }
  list.innerHTML = `<ol class="route-steps" role="list">${groups.map((group,index) => `<li><span class="step-number" aria-hidden="true">${index+1}</span><span><strong>${escapeHTML(group.name)}</strong><small>${distanceLabel(group.distance)} · ${slopeLabel(group)}${group.caution?' · Caution':''}</small></span></li>`).join('')}</ol>`;
}

function updateHazardCounter() {
  const count = allHazards().length;
  $('#hazard-counter').textContent = `${count} ${count===1 ? 'barrier' : 'barriers'}`;
}

function saveTrip() {
  const key = routeKey(trip);
  const saved = data.routes.some(route => routeKey(route) === key);
  const routes = saved ? data.routes.filter(route => routeKey(route)!==key) : [...data.routes,{...trip}];
  if (!persist({...data,routes})) { notify('Browser storage is unavailable. The route could not be saved.'); return; }
  renderSummary();
  $('#save-trip').focus();
  notify(saved ? 'Route removed from saved routes.' : 'Route saved on this device.');
}

const scene = CampusScene.createScene({...CampusData,segmentPin});
const coverCanvas = $('#campus-illustration');
const coverContext = coverCanvas.getContext('2d');
if (coverContext) {
  const drawCover=CampusScene.createCover(CampusData);
  new ResizeObserver(() => {
    const {clientWidth:width,clientHeight:height}=coverCanvas;
    if (!width || !height) return;
    const ratio=Math.min(devicePixelRatio || 1,2);
    coverCanvas.width=Math.round(width*ratio);
    coverCanvas.height=Math.round(height*ratio);
    coverContext.setTransform(ratio,0,0,ratio,0,0);
    drawCover(coverContext,width,height);
  }).observe(coverCanvas);
}

function activeCamera(traveller, width) {
  if (!traveller || !flight.follow || flight.manualCamera || reducedMotion.matches) return camera;
  const entry = Math.min(1,flight.progress*8);
  const weight = .78*entry*entry*(3-2*entry);
  const zoomTarget = width < 530 ? .7 : .65;
  const ahead=CampusScene.pointOnTrack(flight.track,flight.progress+.045);
  const behind=CampusScene.pointOnTrack(flight.track,flight.progress-.035);
  const heading=Math.atan2(ahead.y-behind.y,ahead.x-behind.x);
  const lookX=(traveller.x+ahead.x)*.5, lookY=(traveller.y+ahead.y)*.5;
  return {
    x:camera.x+(lookX-camera.x)*weight,
    y:camera.y+(lookY-camera.y)*weight,
    yaw:camera.yaw+.25*Math.sin(heading)*weight,
    pitch:camera.pitch-.18*weight,
    distance:camera.distance*(1-(1-zoomTarget)*weight), offset:camera.offset
  };
}

function path(points,color,width,dashes=[]) {
  context.beginPath();
  points.forEach(([x,y],i) => i ? context.lineTo(x,y) : context.moveTo(x,y));
  context.strokeStyle = color;
  context.lineWidth = width;
  context.setLineDash(dashes);
  context.stroke();
  context.setLineDash([]);
}

function polygon(points,fill,stroke) {
  context.beginPath();
  points.forEach(([x,y],i) => i ? context.lineTo(x,y) : context.moveTo(x,y));
  context.closePath();
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = stroke;
  context.stroke();
}

function mapLabel(text,x,y,size=15,quiet=false) {
  context.font = `${quiet ? 600 : 700} ${size}px 'IBM Plex Sans', 'Segoe UI', sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = quiet ? 3 : 5;
  context.strokeStyle = '#f4ecdf';
  context.strokeText(text,x,y);
  context.fillStyle = quiet ? '#5b4e58' : '#423149';
  context.fillText(text,x,y);
}

function paintMap(width,height,traveller,reveal=1,impact=null) {
  const ratio=Math.min(devicePixelRatio || 1,2);
  const targetWidth=Math.round(width*ratio), targetHeight=Math.round(height*ratio);
  if (canvas.width!==targetWidth) canvas.width=targetWidth;
  if (canvas.height!==targetHeight) canvas.height=targetHeight;
  const {width:mapWidth,height:mapHeight,boundaries,land,buildings,streets,rail,labels,metresPerUnit}=CampusData;
  const scale=Math.min((width-36)/mapWidth,(height-35)/mapHeight)*zoom.value;
  mapTransform={scale,x:width/2-mapWidth/2*scale+zoom.x,y:height/2-mapHeight/2*scale+zoom.y};
  context.setTransform(ratio,0,0,ratio,0,0);
  context.fillStyle='#f4ecdf'; context.fillRect(0,0,width,height);
  context.translate(mapTransform.x,mapTransform.y); context.scale(scale,scale);
  context.lineJoin='round'; context.lineCap='round';
  for (const area of boundaries) polygon(area,'#e7ded0','#91827f');
  for (const {kind,points} of land) polygon(points,kind==='water'?'#b9cbd0':kind==='pitch'?'#bfc7a9':'#d0d1b9','#979884');
  for (const {kind,points} of streets) {
    if(kind==='highway') { path(points,'#b78462',3.5/scale); path(points,'#f5dcb0',2.1/scale); }
    else if(kind==='road') { path(points,'#a4958e',1.8/scale); path(points,'#fff6e8',.9/scale); }
    else path(points,'#897480',.85/scale);
  }
  for (const points of rail) path(points,'#8a7382',1.8,[5,4]);
  for (const shape of buildings) polygon(shape.points,'#c7aba8','#9f848c');

  const hazardEdges=new Map();
  for (const hazard of mapHazards()) if(!hazardEdges.has(hazard.segment)||hazard.severity==='blocking') hazardEdges.set(hazard.segment,hazard.severity);
  const previous=CampusScene.pointsUntil(simulation?.beforeTrack,1);
  if(previous.length>1) path(previous,'#785997',2.6/scale,[4/scale,5/scale]);
  hazardEdges.forEach((severity,id)=>{
    const edge=segmentById[id];
    if(edge) path(edge.points,severity==='blocking'?'#a9352b':'#89601b',2.9/scale,[4/scale,4/scale]);
  });
  const traced=CampusScene.pointsUntil(flight.track,reveal);
  if(traced.length>1) { path(traced,'#fff9e9',7.4/scale); path(traced,'#772e50',4.1/scale); }
  if(impact!=null && simulation) {
    const [x,y]=segmentPin(segmentById[simulation.hazard.segment]);
    context.save();
    context.globalAlpha=(1-impact)*.8;
    context.beginPath(); context.arc(x,y,10+impact*85,0,Math.PI*2);
    context.strokeStyle='#b95337'; context.lineWidth=2/scale; context.stroke();
    context.restore();
  }
  if(reveal<1 && traced.length) {
    const [x,y]=traced.at(-1);
    context.beginPath(); context.arc(x,y,5.5/scale,0,Math.PI*2);
    context.fillStyle='#772e50'; context.fill();
  }
  if(traveller) {
    context.beginPath(); context.arc(traveller.x,traveller.y,7/scale,0,Math.PI*2);
    context.fillStyle='#ffe084'; context.fill();
    context.strokeStyle='#47263d'; context.lineWidth=2.4/scale; context.stroke();
  }
  for(const {text,point:[x,y]} of labels) mapLabel(text,x,y,9.5/scale,true);
  const scaleMetres=[1000,500,250,100,50,25].find(value=>value/metresPerUnit*scale<=115)||25;
  const scaleLabel=$('#map-scale span');
  scaleLabel.style.width=Math.round(scaleMetres/metresPerUnit*scale)+'px';
  scaleLabel.textContent=scaleMetres===1000?'1 km':scaleMetres+' m';
  return (x,y)=>({x:x*scale+mapTransform.x,y:y*scale+mapTransform.y});
}

function renderMap() {
  const {clientWidth:width,clientHeight:height} = mapStage;
  if (!width || !height || !context) return;
  const traveller=flight.progress>0 ? CampusScene.pointOnTrack(flight.track,flight.progress) : null;
  const reveal=CampusScene.ease(motionProgress(visual.reveal)??1);
  const impact=motionProgress(visual.impact);
  let point;
  if (mapMode==='3d') {
    const ratio=Math.min(devicePixelRatio || 1,2);
    const targetWidth=Math.round(width*ratio), targetHeight=Math.round(height*ratio);
    if (canvas.width!==targetWidth) canvas.width=targetWidth;
    if (canvas.height!==targetHeight) canvas.height=targetHeight;
    context.setTransform(ratio,0,0,ratio,0,0);
    context.clearRect(0,0,width,height);
    point=scene.draw(context,width,height,activeCamera(traveller,width),{
      route:result?.route, previousTrack:simulation?.beforeTrack, hazards:mapHazards(), track:flight.track, traveller, reveal, impact
    });
  } else point=paintMap(width,height,traveller,reveal,impact);
  renderMapMarkers(width,height,point);
}

function renderMapMarkers(width,height,point) {
  const markers = $('#map-markers');
  const used = new Set();
  const visiblePlaces=[];
  function marker(key,x,y,classes,title,glyph,label='',heightAbove=4,priority=false) {
    used.add(key);
    const {x:left,y:top}=point(x,y,heightAbove);
    const inView=left>=16 && left<=width-16 && top>=18 && top<=height-18;
    let button=markerButtons.get(key);
    if (!button) {
      button=document.createElement('button');
      button.type='button'; button.dataset.markerKey=key;
      button.addEventListener('click',()=>showMapDetail(key));
      markerButtons.set(key,button); markers.append(button);
    }
    const signature=[classes,title,glyph,label].join('|');
    if (button.dataset.signature!==signature) {
      button.dataset.signature=signature;
      button.className=`map-marker ${classes}`;
      button.title=title; button.setAttribute('aria-label',title);
      button.innerHTML=`<span>${icon(glyph)}</span>${label ? `<small aria-hidden="true">${label}</small>` : ''}`;
    }
    if (key===detail) button.setAttribute('aria-expanded','true');
    else button.removeAttribute('aria-expanded');
    const fits = priority || !visiblePlaces.some(([x,y])=>Math.hypot(x-left,y-top)<32);
    button.hidden=!inView || !fits;
    if (!button.hidden) {
      visiblePlaces.push([left,top]);
      button.style.left=`${left}px`; button.style.top=`${top}px`;
      if(label) {
        const half=Math.min(100,label.length*3.4+9);
        const anchor=CampusScene.clamp(left,half,Math.max(half,width-half));
        button.style.setProperty('--label-shift',`${anchor-left}px`);
      }
    }
  }
  const ordered=[...new Set([trip.start,trip.end,...places.filter(id=>nodes[id].important),...places])];
  for (const id of ordered) {
    const node = nodes[id];
    const endpoint = id===trip.start || id===trip.end;
    const title = `${node.name}${id===trip.start ? ', starting point' : id===trip.end ? ', destination' : ''}`;
    const label=endpoint || node.important ? node.name.replace(' (Block 37)','') : '';
    marker(id,node.x,node.y,endpoint ? 'route-marker' : '',title,id===trip.start ? 'dot' : id===trip.end ? 'pin' : 'building',escapeHTML(label),endpoint?14:9,endpoint || detail===id);
  }
  const pinned = new Map();
  for (const hazard of mapHazards()) if (!pinned.has(hazard.segment) || hazard.severity==='blocking') pinned.set(hazard.segment,hazard);
  for (const hazard of pinned.values()) {
    const edge = segmentById[hazard.segment];
    if (!edge) continue;
    const [x,y] = segmentPin(edge);
    marker(`hazard:${edge.id}`,x,y,`hazard-marker${hazard.simulated?' simulated-marker':''}`,hazard.simulated ? `Simulated step at ${edge.name}` : `${statusLabel(hazard)} barrier at ${edge.name}`,'warning','',10,true);
  }
  for (const [key,button] of markerButtons) if (!used.has(key)) { button.remove(); markerButtons.delete(key); }
}

function clearMapDetail(returnFocus = false) {
  const previous = detail;
  detail = null;
  $('#map-detail').hidden = true;
  document.querySelectorAll('[data-marker-key]').forEach(button => {
    button.removeAttribute('aria-expanded');
    if (returnFocus && button.dataset.markerKey===previous) button.focus({preventScroll:true});
  });
}

function showMapDetail(key, focus = true) {
  const panel = $('#map-detail');
  const close = `<button type="button" class="icon-button detail-close" data-detail-close aria-label="Close map details">${icon('close')}</button>`;
  if (key.startsWith('hazard:')) {
    const segment = key.slice(7);
    const reports = mapHazards().filter(hazard => hazard.segment===segment);
    const hazard = reports.find(report => report.severity==='blocking') ?? reports[0];
    if (!hazard) return;
    panel.innerHTML = `${close}<strong>${segmentById[segment].name}</strong><p>${hazard.simulated ? 'Step at ramp landing · simulation' : `${statusLabel(hazard)} · ${titleOf(hazard)}`}</p><p>${escapeHTML(hazard.note)}</p>${hazard.simulated ? '' : `<button class="quiet-button" type="button" data-report="${segment}">${icon('plus')} Report on this path</button>`}`;
  } else {
    const place=nodes[key];
    if (!place?.place) return;
    const routing=place.routeNode ? `<div class="card-actions"><button type="button" class="quiet-button" data-use-place="${key}:start">Use as start</button><button type="button" class="quiet-button" data-use-place="${key}:end">Use as destination</button></div>` : '<p>This landmark has no nearby connected approach in the mapped network.</p>';
    panel.innerHTML = `${close}<strong>${escapeHTML(place.name)}</strong><p>${pinCaption(place)} · ${coordinates(place)}</p><a class="text-link" href="${escapeHTML(place.source)}" target="_blank" rel="noopener">Location source</a>${routing}`;
  }
  detail = key;
  document.querySelectorAll('[data-marker-key]').forEach(button => {
    if (button.dataset.markerKey===key) button.setAttribute('aria-expanded','true');
    else button.removeAttribute('aria-expanded');
  });
  panel.hidden = false;
  if (focus) panel.querySelector('[data-detail-close]').focus({preventScroll:true});
}

function resetMap() {
  Object.assign(zoom,{value:1,x:0,y:0});
  flight.manualCamera=true;
  moveCamera(CampusScene.home);
  renderFlightControls();
  renderMap();
}

function renderHazards() {
  const filtered = allHazards().filter(hazard => filter === 'all' || (filter === 'mine' ? !hazard.id.startsWith('demo-') : hazard.severity===filter));
  const list = $('#hazards-list');
  list.innerHTML = filtered.map(hazard => {
    const edge = segmentById[hazard.segment];
    const mine = !hazard.id.startsWith('demo-');
    const location = hazard.location ? ' · Device location attached' : '';
    const date = mine ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(new Date(hazard.created)) : 'Seeded demo report';
    const photo = hazard.photo?.startsWith('data:image/jpeg;base64,') ? `<img class="hazard-photo" src="${escapeHTML(hazard.photo)}" alt="Photo supplied with this hazard report">` : '';
    return `<article class="panel list-card"><span class="card-status ${hazard.severity}">${icon('warning')} ${statusLabel(hazard)}</span><h2>${edge.name}</h2><p><strong>${titleOf(hazard)}</strong></p>${hazard.note ? `<p>${escapeHTML(hazard.note)}</p>`:''}${photo}<p>${escapeHTML(date+location)}</p><div class="card-actions"><button type="button" class="button secondary" data-show-path="${edge.id}">${icon('map')} Show on map</button>${mine ? `<button type="button" class="quiet-button" data-remove-report="${escapeHTML(hazard.id)}">Remove my report</button>`:''}</div></article>`;
  }).join('') || '<p class="panel empty-state">There are no hazards in this filter.</p>';
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed',String(filter===button.dataset.filter)));
}

function renderSaved() {
  $('#saved-list').innerHTML = data.routes.map(route => `<article class="panel list-card"><span class="section-icon">${icon('bookmark')}</span><h2>${nodes[route.start].name} to ${nodes[route.end].name}</h2><p>${route.checkedOnly?'My field checks only':'Mapped preview'} · ${route.gentle ? 'Avoid recorded steep slopes' : 'Show recorded steep slopes'}</p><div class="card-actions"><button type="button" class="button" data-open-trip="${routeKey(route)}">Open route</button><button type="button" class="quiet-button" data-remove-trip="${routeKey(route)}">Remove</button></div></article>`).join('') || '<div class="panel empty-state">Use the bookmark beside a planned route to save it here.</div>';
}

function selectView(next, focus = false) {
  view = next;
  if (next!=='map' && immersive.open) immersive.close();
  if (next!=='map' && flight.playing) { pauseFlight(); renderFlightControls(); }
  for (const name of ['map','hazards','saved']) $(`#${name}-view`).hidden = name!==next;
  for (const link of document.querySelectorAll('[data-view]')) {
    if (link.dataset.view === next) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (next==='map') renderMap();
  if (next==='hazards') renderHazards();
  if (next==='saved') renderSaved();
  if (focus) {
    const heading = $(`#${next}-view h1`);
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}

function goTo(next) {
  if (location.hash !== `#${next}`) history.pushState(null,'',`#${next}`);
  selectView(next,true);
}

function setMarker(code, feedback = false) {
  const compact = String(code).trim().toUpperCase().replace(/^LPU[\s-]*/,'');
  const id = places.find(place => nodes[place].marker===compact);
  if (!id) return false;
  markerSource = id;
  trip.start = id;
  if (trip.end===id) trip.end = id==='library' ? 'block34' : 'library';
  setFields();
  refreshTrip();
  renderMarkerBanner();
  if (feedback) notify(`Starting point set to ${nodes[id].name}.`);
  return true;
}

function renderMarkerBanner() {
  const banner = $('#marker-banner');
  banner.hidden = !markerSource;
  if (markerSource) banner.innerHTML = `<span><strong>Marker LPU-${nodes[markerSource].marker}</strong> set your start to ${nodes[markerSource].name}.</span><button type="button" class="icon-button" id="dismiss-marker" aria-label="Dismiss marker message">${icon('close')}</button>`;
}

function readHash(focus = false) {
  const hash = location.hash.slice(1);
  if (hash.startsWith('m=')) {
    selectView('map',focus);
    if (!setMarker(hash.slice(2))) notify('This wayfinding marker is not in the demo.');
    return;
  }
  selectView(['hazards','saved'].includes(hash) ? hash : 'map',focus);
}

function markerUrl(code) {
  const url = location.protocol === 'file:' ? new URL('https://aryanc13.github.io/accessmap-lpu/') : new URL(location.href);
  url.hash = `m=${code}`;
  return url.href;
}

function showQR(code) {
  const link = $('#qr-link');
  link.href = markerUrl(code);
  link.textContent = `Open LPU-${code} marker link`;
  try {
    MarkerQR.draw($('#qr-canvas'),link.href);
    $('#qr-canvas').hidden = false;
  } catch { $('#qr-canvas').hidden = true; }
  $('#qr-preview').hidden = false;
  link.focus();
}

function openReport(segment = '') {
  if (reportDialog.open) return;
  if (flight.playing) { pauseFlight(); renderFlightControls(); }
  reportSession++;
  reportForm.reset();
  updateReportImpact();
  reportForm.elements.segment.value = segmentById[segment] ? segment : '';
  reportPosition = null;
  $('#report-error').hidden = true;
  $('#geo-status').textContent = '';
  $('#add-location').disabled = false;
  $('#report-submit').disabled = false;
  reportDialog.showModal();
  reportForm.elements.segment.focus();
}

function updateReportImpact() {
  const {type,severity}=reportForm.elements;
  severity.disabled=alwaysBlocking.has(type.value);
  if(severity.disabled) severity.value='blocking';
}
reportForm.elements.type.addEventListener('change',updateReportImpact);

async function preparePhoto(file) {
  if (!file?.size) return null;
  if (file.size > 15_000_000) throw new Error('Use a photo smaller than 15 MB.');
  let image;
  try { image = await createImageBitmap(file); } catch { throw new Error('This photo could not be opened. Use JPEG, PNG or WebP.'); }
  try {
    const multiplier = Math.min(1,800 / Math.max(image.width,image.height));
    const scaled = document.createElement('canvas');
    scaled.width = Math.max(1,Math.round(image.width * multiplier));
    scaled.height = Math.max(1,Math.round(image.height * multiplier));
    const imageContext = scaled.getContext('2d');
    imageContext.fillStyle = '#fff'; imageContext.fillRect(0,0,scaled.width,scaled.height);
    imageContext.drawImage(image,0,0,scaled.width,scaled.height);
    return scaled.toDataURL('image/jpeg',.72);
  } finally { image.close(); }
}

function updateConnection() {
  $('#connection-status').textContent = navigator.onLine ? (serviceReady ? 'Offline routes ready on this device' : 'Campus accessibility prototype') : 'Offline · Local routes and reports';
}

$('#route-form').addEventListener('submit',event => {
  event.preventDefault();
  const wasPlanned=flight.key;
  trip = { start:$('#start').value, end:$('#end').value, gentle:$('#gentle').checked, checkedOnly:event.currentTarget.elements['access-mode'].value==='checked' };
  if (markerSource!==trip.start) { markerSource = null; renderMarkerBanner(); }
  clearMapDetail();
  refreshTrip(true);
  if(wasPlanned===flight.key && event.submitter) { revealRoute(); renderMap(); }
});
$('#swap').addEventListener('click', () => {
  [$('#start').value,$('#end').value] = [$('#end').value,$('#start').value];
  $('#route-form').requestSubmit();
});
$('#start').addEventListener('change', () => $('#route-form').requestSubmit());
$('#end').addEventListener('change', () => $('#route-form').requestSubmit());
$('#gentle').addEventListener('change', () => $('#route-form').requestSubmit());
$('#route-form').addEventListener('change',event=>{
  if(event.target.name==='access-mode') event.currentTarget.requestSubmit();
});
checkForm.addEventListener('submit',event=>{event.preventDefault();saveFieldCheck();});
$('#remove-check').addEventListener('click',()=>saveFieldCheck(true));
$('#check-report').addEventListener('click',()=>{
  const id=checkSegment;
  checkDialog.close();
  openReport(id);
});
$('#route-summary').addEventListener('click', event => { if (event.target.closest('#save-trip')) saveTrip(); });

function rotateScene(yaw,pitch=0) {
  visual.pose=null;
  camera.yaw=(camera.yaw+yaw)%(Math.PI*2);
  camera.pitch=CampusScene.clamp(camera.pitch+pitch,.29,1.46);
  flight.manualCamera=true;
  renderFlightControls();
  renderMap();
}

function setMapMode(mode) {
  mapMode=mode;
  const in3D=mode==='3d';
  mapStage.classList.toggle('scene-mode',in3D);
  $('#map-orbit').hidden=!in3D;
  $('#map-scale').hidden=in3D;
  document.querySelectorAll('[data-map-mode]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.mapMode===mode)));
  renderFlightControls();
  renderMap();
  announce(in3D?'3D campus view. Drag to orbit.':'2D campus view.');
}

function pinCaption(place) {
  return place.pinKind==='cross-checked' ? 'Position cross-checked' : place.pinKind==='map' ? 'OpenStreetMap location' : 'Approximate reference pin';
}

function coordinates(place) { return `${place.lat.toFixed(5)}° N, ${place.lon.toFixed(5)}° E`; }

function focusLandmark(id) {
  const node=nodes[id];
  if(!node?.place) return;
  pauseFlight();
  flight.manualCamera=true;
  if(mapMode==='3d') {
    camera.x=node.x; camera.y=node.y; camera.distance=CampusScene.home.distance*.64;
  } else {
    const {clientWidth:width,clientHeight:height}=mapStage;
    const scale=Math.min((width-36)/CampusData.width,(height-35)/CampusData.height)*2;
    Object.assign(zoom,{value:2,x:(CampusData.width/2-node.x)*scale,y:(CampusData.height/2-node.y)*scale});
  }
  mapPanel.scrollIntoView({block:'start'});
  showMapDetail(id);
  renderMap();
  renderFlightControls();
}

$('#landmark-index').innerHTML=places.map(id=>{
  const place=nodes[id];
  return `<article><h3>${escapeHTML(place.name)}</h3><p>${pinCaption(place)} · ${coordinates(place)}</p><div class="landmark-actions"><button type="button" class="quiet-button" data-locate-place="${id}">Show on map</button><a class="text-link" href="${escapeHTML(place.source)}" target="_blank" rel="noopener">Location source</a>${place.check?`<a class="text-link" href="${escapeHTML(place.check)}" target="_blank" rel="noopener">Cross-check</a>`:''}</div></article>`;
}).join('');

$('#download-map-data').addEventListener('click',()=>{
  const original=document.createElement('a');
  const data=JSON.stringify(CampusData,null,2);
  const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  original.href=url; original.download='LPU-mapped-campus-data.json'; original.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});

flightPlay.addEventListener('click', () => {
  if (!flight.track) return;
  clearMapDetail();
  if (flight.playing) pauseFlight();
  else startFlight();
  renderFlightControls();
  announce(flight.playing?'Route flythrough playing.':'Route flythrough paused.');
});
flightSeek.addEventListener('input', () => {
  seekFlight(Number(flightSeek.value)/1000);
});
$('#profile-bars').addEventListener('click',event => {
  const segment=event.target.closest('[data-progress]');
  if (!segment) return;
  const progress=Math.min(.999999,Number(segment.dataset.progress)+.000001);
  seekFlight(progress);
  announce($('#profile-context').textContent);
});

function setImmersiveLabel(expanded) {
  const label=expanded ? 'Exit immersive view' : 'Open immersive view';
  immersiveControl.setAttribute('aria-label',label);
  immersiveControl.title=label;
  immersiveControl.innerHTML=icon(expanded?'close':'expand');
}

function openImmersive() {
  if (immersive.open) return;
  immersive.append(mapPanel);
  immersive.showModal();
  document.body.classList.add('immersive-open');
  setImmersiveLabel(true);
  immersiveControl.focus({preventScroll:true});
  renderMap();
}

immersiveControl.addEventListener('click', () => {
  if (immersive.open) immersive.close();
  else openImmersive();
});
immersive.addEventListener('close', () => {
  const wasGuide=guide.active;
  mapSpot.after(mapPanel);
  document.body.classList.remove('immersive-open');
  setImmersiveLabel(false);
  if(wasGuide) restoreAfterGuide();
  if (view==='map' && !reportDialog.open) (wasGuide?$('#run-guide'):immersiveControl).focus({preventScroll:true});
  renderMap();
});

function updateGuideControls() {
  const {step,elapsed,running}=guide;
  const complete=step===chapters.length-1 && elapsed>=chapters[step].duration;
  const label=complete?'Replay demo':running?'Pause demo':'Resume demo';
  const toggle=$('#guide-toggle');
  if(toggle.textContent!==label) toggle.textContent=label;
  mapPanel.classList.toggle('guide-paused',guide.active&&!running&&!complete);
  $('#guide-panel').style.setProperty('--chapter-progress',String(Math.min(1,elapsed/chapters[step].duration)));
}

function tickGuide(now) {
  guide.frame=0;
  if(!guide.active||!guide.running) return;
  if(guide.last) guide.elapsed+=Math.min(90,now-guide.last);
  guide.last=now;
  if(guide.elapsed>=chapters[guide.step].duration) {
    if(guide.step<chapters.length-1) enterChapter(guide.step+1);
    else { guide.running=false; announce('Guided demo complete.'); }
  }
  updateGuideControls();
  if(guide.running&&!guide.frame) guide.frame=requestAnimationFrame(tickGuide);
}

function enterChapter(step) {
  const currentPose=activeCamera(CampusScene.pointOnTrack(flight.track,flight.progress),mapStage.clientWidth);
  pauseFlight();
  if(guide.frame) cancelAnimationFrame(guide.frame);
  Object.assign(guide,{step,elapsed:0,last:0,running:true,frame:0});
  resumeVisual();
  visual.impact=null;
  const chapter=chapters[step];
  const localCamera={...CampusScene.home,x:(nodes.block34.x+nodes.library.x)/2,y:(nodes.block34.y+nodes.library.y)/2,pitch:1.02,distance:CampusScene.home.distance*.32};
  $('#guide-count').textContent=`Chapter ${step+1} of ${chapters.length}`;
  $('#guide-title').textContent=chapter.title;
  $('#guide-description').textContent=chapter.detail;
  document.querySelectorAll('[data-guide-step]').forEach(button=>{
    if(Number(button.dataset.guideStep)===step) button.setAttribute('aria-current','step');
    else button.removeAttribute('aria-current');
  });
  if(step<2 && simulation) { simulation=null; refreshTrip(); }
  flight.progress=0;
  flight.manualCamera=true;
  if(step===0) {
    Object.assign(camera,CampusScene.home,{yaw:.18,pitch:1.16,distance:CampusScene.home.distance*1.45});
    moveCamera(localCamera,3950);
    revealRoute();
  } else if(step===1) {
    flight.duration=8500;
    moveCamera(localCamera,620);
    if(reducedMotion.matches) seekFlight(.56);
    else startFlight();
  } else {
    if(simulation) { simulation=null; refreshTrip(); }
    if(currentPose) Object.assign(camera,currentPose);
    moveCamera({...localCamera,yaw:.89,pitch:1.0,distance:localCamera.distance*1.17},1450);
    toggleSimulation();
    flight.manualCamera=true;
    const previous=distanceLabel(simulation?.before.distance??0);
    const detail=result.route ? `The step changes the mapped trip from ${previous} to ${distanceLabel(result.route.distance)}. The detour still needs wheelchair field checks.` : 'The simulated step breaks continuous access. The original path remains visible.';
    $('#guide-description').textContent=detail;
  }
  renderFlightControls(); updateGuideControls(); renderMap();
  guide.frame=requestAnimationFrame(tickGuide);
}

function pauseGuide() {
  if(guide.frame) cancelAnimationFrame(guide.frame);
  guide.frame=0; guide.last=0; guide.running=false;
  pauseFlight(); freezeVisual(); updateGuideControls();
}

$('#run-guide').addEventListener('click',()=>{
  if(guide.active) return;
  guide.original={trip:{...trip},mode:mapMode,simulation,progress:flight.progress,follow:flight.follow,manual:flight.manualCamera,camera:{...camera},zoom:{...zoom},markerSource};
  guide.active=true;
  pauseFlight();
  trip={start:'block34',end:'library',gentle:true,checkedOnly:false};
  markerSource=null; simulation=null;
  renderMarkerBanner(); clearMapDetail();
  flight.follow=true;
  setMapMode('3d'); refreshTrip();
  mapPanel.classList.add('guide-active');
  $('#map-markers').inert=true;
  $('#guide-panel').hidden=false;
  openImmersive();
  enterChapter(0);
  $('#guide-toggle').focus({preventScroll:true});
});

function restoreAfterGuide() {
  pauseGuide();
  const previous=guide.original;
  guide.active=false; guide.original=null;
  visual.pose=visual.reveal=visual.impact=null;
  resumeVisual();
  mapPanel.classList.remove('guide-active','guide-paused');
  $('#map-markers').inert=false;
  $('#guide-panel').hidden=true;
  trip=previous.trip; simulation=previous.simulation; markerSource=previous.markerSource;
  Object.assign(camera,previous.camera); Object.assign(zoom,previous.zoom);
  setMapMode(previous.mode);
  renderMarkerBanner(); refreshTrip();
  flight.follow=previous.follow; flight.manualCamera=previous.manual;
  seekFlight(previous.progress);
  visual.reveal=null;
}

$('#guide-toggle').addEventListener('click',()=>{
  if(guide.running) { pauseGuide(); return; }
  if(guide.step===chapters.length-1&&guide.elapsed>=chapters[guide.step].duration) { enterChapter(0); return; }
  guide.running=true; guide.last=0;
  resumeVisual();
  if(guide.step===1 && flight.progress<1 && !reducedMotion.matches) startFlight();
  updateGuideControls();
  guide.frame=requestAnimationFrame(tickGuide);
});
$('#guide-chapters').addEventListener('click',event=>{
  const button=event.target.closest('[data-guide-step]');
  if(button) enterChapter(Number(button.dataset.guideStep));
});
flightFollow.addEventListener('click', () => {
  flight.follow=flight.manualCamera || !flight.follow;
  flight.manualCamera=false;
  renderFlightControls();
  renderMap();
  announce(flight.follow?'The camera follows the route.':'The camera stays at the current orbit.');
});
$('#map-orbit').addEventListener('click',()=>{
  flight.manualCamera=true;
  moveCamera({yaw:camera.yaw+.36});
  renderFlightControls();
});
$('#map-orbit').addEventListener('keydown',event => {
  const directions={ArrowLeft:[-.18,0],ArrowRight:[.18,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]};
  if (!directions[event.key]) return;
  event.preventDefault();
  rotateScene(...directions[event.key]);
});
$('#simulate-block').addEventListener('click',toggleSimulation);
$('#jump-to-scene').addEventListener('click',() => {
  const heading=$('#campus-map-title');
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  heading.closest('.map-panel').scrollIntoView({block:'start'});
});
reducedMotion.addEventListener('change',() => {
  if(reducedMotion.matches) {
    if(visual.pose) Object.assign(camera,visual.pose.to);
    visual.pose=visual.reveal=visual.impact=null;
  }
  renderFlightControls(); renderMap();
});

$('#open-marker').addEventListener('click', () => {
  $('#marker-form').reset();
  $('#marker-error').hidden = $('#qr-preview').hidden = true;
  markerDialog.showModal();
  $('#marker-form').elements.code.focus();
});
$('#marker-list').innerHTML = places.filter(id => nodes[id].marker).map(id => {
  const {marker,name} = nodes[id];
  return `<div class="marker-row"><button type="button" class="quiet-button" data-marker-code="${marker}">${name} · LPU-${marker}</button><button type="button" class="icon-button" data-marker-qr="${marker}" aria-label="Show QR for ${name}">${icon('qr')}</button></div>`;
}).join('');
$('#marker-form').addEventListener('submit', event => {
  event.preventDefault();
  if (setMarker(event.currentTarget.elements.code.value,true)) markerDialog.close();
  else { $('#marker-error').textContent = 'Enter a marker code from the list below.'; $('#marker-error').hidden = false; }
});
$('#qr-link').addEventListener('click', event => {
  const url = new URL(event.currentTarget.href);
  if (url.origin !== location.origin && location.protocol !== 'file:') return;
  event.preventDefault();
  markerDialog.close();
  if (location.hash !== url.hash) history.pushState(null,'',url.hash);
  readHash(true);
});

$('#open-settings').addEventListener('click', () => {
  $('#audio-pref').checked = !!data.prefs.audio;
  $('#haptic-pref').checked = !!data.prefs.haptic;
  settingsDialog.showModal();
  $('#audio-pref').focus();
});
for (const key of ['audio','haptic']) $(`#${key}-pref`).addEventListener('change', event => {
  if (!persist({...data,prefs:{...data.prefs,[key]:event.target.checked}})) {
    event.target.checked = !!data.prefs[key];
    notify('Browser storage is unavailable.');
  }
});
$('#test-alert').addEventListener('click', () => {
  playAlert();
  announce(data.prefs.audio || data.prefs.haptic ? 'Test alert.' : 'Select audio or vibration first.');
});

$('#add-location').addEventListener('click', () => {
  const status = $('#geo-status');
  if (reportPosition) {
    reportPosition = null; status.textContent = 'Location removed.';
    $('#add-location').innerHTML = `${icon('target')} Attach device location`;
    return;
  }
  if (!navigator.geolocation) { status.textContent = 'Device location is unavailable here.'; return; }
  const session = reportSession;
  $('#add-location').disabled = true;
  status.textContent = 'Requesting device location…';
  navigator.geolocation.getCurrentPosition(({coords}) => {
    if (!reportDialog.open || session!==reportSession) return;
    reportPosition = { latitude:Number(coords.latitude.toFixed(5)), longitude:Number(coords.longitude.toFixed(5)), accuracy:Math.round(coords.accuracy) };
    status.textContent = 'Location attached.';
    $('#add-location').disabled = false;
    $('#add-location').innerHTML = `${icon('target')} Remove device location`;
  }, () => {
    if (!reportDialog.open || session!==reportSession) return;
    status.textContent = 'Could not attach location. You can still save the report.';
    $('#add-location').disabled = false;
  },{timeout:8000,maximumAge:30000});
});
reportDialog.addEventListener('close', () => {
  reportSession++;
  $('#add-location').innerHTML = `${icon('target')} Attach device location`;
});
reportForm.addEventListener('submit', async event => {
  event.preventDefault();
  const form = new FormData(reportForm);
  const session = reportSession;
  const submit = $('#report-submit');
  const error = $('#report-error');
  error.hidden = true;
  submit.disabled = true;
  try {
    const photo = await preparePhoto(form.get('photo'));
    if (session!==reportSession || !reportDialog.open) return;
    const type=form.get('type');
    const report = { id:window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`, segment:form.get('segment'), type, severity:alwaysBlocking.has(type)?'blocking':form.get('severity'), note:form.get('note').trim(), created:new Date().toISOString(), photo, location:reportPosition };
    if (!segmentById[report.segment]) throw new Error('Select a path segment.');
    if (!persist({...data,reports:[report,...data.reports]})) throw new Error('Browser storage is full or unavailable. Try saving without the photo.');
    reportDialog.close();
    const earlier = result.route?.steps.map(({edge}) => edge.id).join('/');
    refreshTrip(true);
    if (view==='hazards') renderHazards();
    if (detail) showMapDetail(detail,false);
    const changed = earlier !== result.route?.steps.map(({edge}) => edge.id).join('/');
    notify(changed ? (result.route ? 'Report saved. Your route was recalculated.' : 'Report saved. The current route is unavailable.') : 'Hazard report saved on this device.');
  } catch (failure) {
    if (session===reportSession && reportDialog.open) { error.textContent = failure.message; error.hidden = false; }
  } finally { if (session===reportSession) submit.disabled = false; }
});

document.addEventListener('click', event => {
  const control = event.target.closest('button');
  if (!control) return;
  const bits = control.dataset;
  if (Object.hasOwn(bits,'report')) openReport(bits.report);
  if (bits.fieldCheck) openFieldCheck(bits.fieldCheck);
  if (Object.hasOwn(bits,'openAudit')) {
    $('#access-audit').scrollIntoView({block:'start'});
    $('#access-audit-title').focus({preventScroll:true});
  }
  if (Object.hasOwn(bits,'close')) control.closest('dialog').close();
  if (Object.hasOwn(bits,'detailClose')) clearMapDetail(true);
  if (control.id==='dismiss-marker') { markerSource = null; renderMarkerBanner(); $('#start').focus(); }
  if (bits.markerCode && setMarker(bits.markerCode,true)) markerDialog.close();
  if (bits.markerQr) showQR(bits.markerQr);
  if (bits.mapMode) setMapMode(bits.mapMode);
  if (bits.locatePlace) focusLandmark(bits.locatePlace);
  if (bits.campusTrip) {
    [trip.start,trip.end]=bits.campusTrip.split('/');
    markerSource=null;
    renderMarkerBanner(); clearMapDetail(); resetMap(); refreshTrip(true);
  }
  if (bits.filter) { filter = bits.filter; renderHazards(); }
  if (bits.usePlace) {
    const [place,field] = bits.usePlace.split(':');
    if (trip[field=== 'start' ? 'end' : 'start']===place && trip.start!==trip.end) [trip.start,trip.end] = [trip.end,trip.start];
    else trip[field] = place;
    setFields();
    $(`#${field}`).focus({preventScroll:true});
    $('#route-form').requestSubmit();
  }
  if (bits.showPath) {
    goTo('map');
    resetMap();
    mapStage.scrollIntoView({block:'nearest'});
    showMapDetail(`hazard:${bits.showPath}`);
  }
  if (bits.removeReport) {
    const reports = data.reports.filter(report => report.id!==bits.removeReport);
    if (!persist({...data,reports})) { notify('Browser storage is unavailable.'); return; }
    refreshTrip(); renderHazards();
    $(`[data-filter="${filter}"]`).focus();
    notify('Your report was removed.');
  }
  if (bits.openTrip) {
    const saved = data.routes.find(route => routeKey(route)===bits.openTrip);
    if (!saved) return;
    trip = {...saved};
    markerSource = null; renderMarkerBanner();
    clearMapDetail(); setFields(); goTo('map'); refreshTrip(true);
  }
  if (bits.removeTrip) {
    const routes = data.routes.filter(route => routeKey(route)!==bits.removeTrip);
    if (!persist({...data,routes})) { notify('Browser storage is unavailable.'); return; }
    renderSummary(); renderSaved();
    $('#saved-list button, #saved-view .page-heading a').focus();
    notify('Route removed.');
  }
  if (bits.zoom === 'reset') resetMap();
  if (bits.zoom === 'in' || bits.zoom === 'out') {
    if (mapMode==='3d') {
      const basis=visual.pose?.to.distance??camera.distance;
      const distance=CampusScene.clamp(basis*(bits.zoom==='in'?.82:1/.82),CampusScene.home.distance*.28,CampusScene.home.distance*1.9);
      moveCamera({distance});
      announce(`Map zoom ${Math.round(CampusScene.home.distance / distance * 100)} percent.`);
      return;
    }
    const before = zoom.value;
    zoom.value = Math.max(1,Math.min(3,before * (bits.zoom==='in' ? 1.28 : 1/1.28)));
    zoom.x *= zoom.value / before; zoom.y *= zoom.value / before;
    if (zoom.value===1) resetMap(); else renderMap();
    announce(`Map zoom ${Math.round(zoom.value * 100)} percent.`);
  }
});

let drag = null;
mapStage.addEventListener('pointerdown',event => {
  if (guide.active) return;
  if (event.target.closest('button,.map-detail') || event.button!==0 || (mapMode==='2d' && zoom.value<=1)) return;
  drag = { id:event.pointerId,x:event.clientX,y:event.clientY,mode:mapMode };
  if (mapMode==='2d') { drag.x-=zoom.x; drag.y-=zoom.y; }
  else mapStage.classList.add('is-orbiting');
  mapStage.setPointerCapture(event.pointerId);
});
mapStage.addEventListener('pointermove',event => {
  if (!drag || drag.id!==event.pointerId) return;
  if (drag.mode==='3d') {
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    drag.x=event.clientX; drag.y=event.clientY;
    if (dx || dy) rotateScene(-dx*.008,-dy*.006);
    return;
  }
  const maxX = mapStage.clientWidth * (zoom.value - 1) * .65;
  const maxY = mapStage.clientHeight * (zoom.value - 1) * .65;
  zoom.x = Math.max(-maxX,Math.min(maxX,event.clientX-drag.x));
  zoom.y = Math.max(-maxY,Math.min(maxY,event.clientY-drag.y));
  renderMap();
});
for (const name of ['pointerup','pointercancel','lostpointercapture']) mapStage.addEventListener(name,() => {
  drag=null;
  mapStage.classList.remove('is-orbiting');
});
$('#open-map-hazards').addEventListener('click',() => goTo('hazards'));
$('.skip').addEventListener('click',event => { event.preventDefault(); $('#main').focus(); });
window.addEventListener('hashchange',() => readHash(true));
window.addEventListener('online',updateConnection);
window.addEventListener('offline',updateConnection);
document.addEventListener('visibilitychange',() => {
  if (document.hidden && guide.active && guide.running) pauseGuide();
  if (document.hidden && flight.playing) { pauseFlight(); renderFlightControls(); }
});
window.addEventListener('storage',event => {
  if (event.key!==storeKey) return;
  data = load();
  applyTheme(data.prefs.theme);
  refreshTrip();
  if (view==='hazards') renderHazards();
  if (view==='saved') renderSaved();
});
new ResizeObserver(renderMap).observe(mapStage);
setFields();
refreshTrip();
readHash();
updateConnection();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => { serviceReady = true; updateConnection(); }).catch(() => {});
}
