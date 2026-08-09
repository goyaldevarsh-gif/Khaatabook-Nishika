/* =====================================================================
   Nishika Khata Book — app.js
   Data model:
     party  { id, name, mobile, openingBalance, note, createdAt }
     txn    { id, partyId, date (YYYY-MM-DD), type: sale|payment|return,
               amount, note, createdAt }
   type effect on balance (balance = amount party owes the firm):
     sale    -> +amount (increases due)
     payment -> -amount (cash received, reduces due)
     return  -> -amount (goods returned, reduces due)
   ===================================================================== */

const LS_PARTIES  = 'nk_parties';
const LS_TXNS     = 'nk_txns';
const LS_SETTINGS = 'nk_settings';
const LS_CASH     = 'nk_cash_entries';
const LS_ROKAD_ANCHOR = 'nk_rokad_anchor';
const LS_STAFF    = 'nk_staff';
const LS_STAFF_COLLECTIONS = 'nk_staff_collections';
const LS_STAFF_SPENDS = 'nk_staff_spends';

let parties = [];
let txns = [];
let cashEntries = [];
let rokadAnchor = null; // { date: 'YYYY-MM-DD', amount: number }
let staff = []; // munim/staff who sometimes collect cash on the firm's behalf
let staffCollections = []; // manual UPI/cash entries into a staff's mobile, not linked to any party khata
let staffSpends = []; // money that left a staff's hands WITHOUT returning to shop cash (personal errand or paid to someone directly)
let settings = { firmName: 'Nishika Creation', ownerName: 'Divyansh Goyal' };

let currentTab = 'home';
let selectedPartyId = null;
let selectedStaffId = null;
let salesRange = 'today';
let currentRokadDate = todayISO();

let editingPartyId = null;
let editingTxnId = null;
let currentTxnType = 'sale';
let lockedTxnPartyId = null;
let resumeTxnDraft = null;
let resumeTxnDraftStaff = null;
let currentWaPartyId = null;
let currentStaffWaId = null;
let editingCashId = null;
let currentCashType = 'out';
let currentCashFromStaffId = null;
let editingStaffId = null;
let editingStaffCollectionId = null;
let currentStaffCollectionPurpose = 'shop';
let editingStaffOutflowId = null;
let currentStaffOutflowPurpose = 'shop_return';

/* ---------------- persistence ---------------- */
function loadAll(){
  try{ parties = JSON.parse(localStorage.getItem(LS_PARTIES)) || []; }catch(e){ parties = []; }
  try{ txns = JSON.parse(localStorage.getItem(LS_TXNS)) || []; }catch(e){ txns = []; }
  try{ cashEntries = JSON.parse(localStorage.getItem(LS_CASH)) || []; }catch(e){ cashEntries = []; }
  try{ rokadAnchor = JSON.parse(localStorage.getItem(LS_ROKAD_ANCHOR)) || null; }catch(e){ rokadAnchor = null; }
  try{ staff = JSON.parse(localStorage.getItem(LS_STAFF)) || []; }catch(e){ staff = []; }
  try{ staffCollections = JSON.parse(localStorage.getItem(LS_STAFF_COLLECTIONS)) || []; }catch(e){ staffCollections = []; }
  try{ staffSpends = JSON.parse(localStorage.getItem(LS_STAFF_SPENDS)) || []; }catch(e){ staffSpends = []; }
  try{
    const s = JSON.parse(localStorage.getItem(LS_SETTINGS));
    if(s) settings = Object.assign(settings, s);
  }catch(e){}
}
function saveParties(){ localStorage.setItem(LS_PARTIES, JSON.stringify(parties)); }
function saveTxns(){ localStorage.setItem(LS_TXNS, JSON.stringify(txns)); }
function saveSettings(){ localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); }
function saveCashEntries(){ localStorage.setItem(LS_CASH, JSON.stringify(cashEntries)); }
function saveRokadAnchor(){ localStorage.setItem(LS_ROKAD_ANCHOR, JSON.stringify(rokadAnchor)); }
function saveStaff(){ localStorage.setItem(LS_STAFF, JSON.stringify(staff)); }
function saveStaffCollections(){ localStorage.setItem(LS_STAFF_COLLECTIONS, JSON.stringify(staffCollections)); }
function saveStaffSpends(){ localStorage.setItem(LS_STAFF_SPENDS, JSON.stringify(staffSpends)); }

/* ---------------- utils ---------------- */
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
function todayISO(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function formatCurrency(n){
  n = Math.round((Number(n)||0)*100)/100;
  const opts = { maximumFractionDigits: 2, minimumFractionDigits: (n%1!==0)?2:0 };
  return '₹' + n.toLocaleString('en-IN', opts);
}
function formatDate(iso){
  const d = new Date(iso+'T00:00:00');
  return d.toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
}
function addDaysISO(iso, n){
  const d = new Date(iso+'T00:00:00');
  d.setDate(d.getDate()+n);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function formatDayLabel(iso){
  const d = new Date(iso+'T00:00:00');
  const today = todayISO();
  const y = new Date(); y.setDate(y.getDate()-1);
  const yISO = y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0');
  if(iso===today) return 'Aaj · ' + d.toLocaleDateString('en-IN',{day:'2-digit',month:'short'});
  if(iso===yISO) return 'Kal · ' + d.toLocaleDateString('en-IN',{day:'2-digit',month:'short'});
  return d.toLocaleDateString('en-IN', { weekday:'short', day:'2-digit', month:'short', year:'numeric' });
}
function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._tm);
  toast._tm = setTimeout(()=>t.classList.remove('show'), 2200);
}
function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function initials(name){
  const parts = (name||'').trim().split(/\s+/);
  if(parts.length===0 || !parts[0]) return '?';
  return (parts[0][0] + (parts[1]?parts[1][0]:'')).toUpperCase();
}
function cleanMobile(m){
  let digits = (m||'').replace(/\D/g,'');
  if(digits.length===11 && digits.startsWith('0')) digits = digits.slice(1);
  if(digits.length===10) digits = '91'+digits;
  if(digits.length===12 && digits.startsWith('91')) return digits;
  if(digits.length===13 && digits.startsWith('091')) return digits.slice(1);
  return digits; // may be incomplete/invalid; caller checks length
}

/* ---------------- balance calc ---------------- */
function getPartyTxns(partyId){
  return txns.filter(t=>t.partyId===partyId).sort((a,b)=>{
    if(a.date!==b.date) return a.date<b.date? -1:1;
    return a.createdAt-b.createdAt;
  });
}
function computeBalance(partyId){
  const party = parties.find(p=>p.id===partyId);
  if(!party) return 0;
  let bal = Number(party.openingBalance)||0;
  getPartyTxns(partyId).forEach(t=>{
    if(t.type==='sale') bal += Number(t.amount);
    else bal -= Number(t.amount);
  });
  return Math.round(bal*100)/100;
}
function balanceClass(bal){ return bal>0.004 ? 'due' : (bal<-0.004 ? 'advance' : 'clear'); }
function balanceTag(bal){ return bal>0.004 ? 'Baaki' : (bal<-0.004 ? 'Advance' : 'Clear'); }

/* ---------------- tabs / navigation ---------------- */
function handleFabClick(){
  if(currentTab==='rokad') openCashModal({});
  else openTxnModal({});
}
function switchTab(tab){
  currentTab = tab;
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById('view-'+tab).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  document.getElementById('fab-add').style.display = (tab==='settings') ? 'none' : 'flex';
  if(tab==='home') renderHome();
  if(tab==='sales') renderSales();
  if(tab==='rokad') renderRokad();
  if(tab==='staff') renderStaffList();
  if(tab==='settings') renderSettingsView();
  document.getElementById('views').scrollTop = 0;
}
function openKhata(partyId){
  selectedPartyId = partyId;
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById('view-khata').classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  renderKhata();
  document.getElementById('views').scrollTop = 0;
}
function backToHome(){ selectedPartyId=null; switchTab('home'); }

/* ---------------- HOME ---------------- */
function updateHeaderStats(){
  const totalDue = parties.reduce((s,p)=> s + Math.max(0, computeBalance(p.id)), 0);
  document.getElementById('stat-total-due').textContent = formatCurrency(totalDue);

  const now = new Date();
  const ym = now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
  const monthCollection = txns.filter(t=>t.type==='payment' && t.date.startsWith(ym))
    .reduce((s,t)=>s+Number(t.amount),0);
  document.getElementById('stat-month-collection').textContent = formatCurrency(monthCollection);
}
function renderHome(){
  updateHeaderStats();
  renderPartyList();
}
function renderPartyList(){
  const q = (document.getElementById('home-search').value||'').trim().toLowerCase();
  let list = parties.filter(p=>{
    if(!q) return true;
    return p.name.toLowerCase().includes(q) || (p.mobile||'').includes(q);
  });
  list = list.map(p=>({p, bal: computeBalance(p.id)}))
             .sort((a,b)=> b.bal - a.bal);

  const el = document.getElementById('party-list');
  if(list.length===0){
    el.innerHTML = `<div class="empty-state">
      <div class="es-icon">📒</div>
      <div class="es-title">${q? 'Koi party nahi mili' : 'Abhi koi party nahi hai'}</div>
      <div class="es-sub">${q? 'Naam ya number check karo.' : '"Nayi Party" button dabakar pehli party add karo.'}</div>
    </div>`;
    return;
  }
  el.innerHTML = list.map(({p,bal})=>`
    <div class="party-card" onclick="openKhata('${p.id}')">
      <div class="party-avatar">${escapeHtml(initials(p.name))}</div>
      <div class="party-info">
        <div class="p-name">${escapeHtml(p.name)}</div>
        <div class="p-mobile">${p.mobile? escapeHtml(p.mobile) : 'Mobile nahi diya'}</div>
      </div>
      <div class="party-balance">
        <div class="p-amt tabular ${balanceClass(bal)}">${formatCurrency(Math.abs(bal))}</div>
        <div class="p-tag">${balanceTag(bal)}</div>
      </div>
    </div>
  `).join('');
}

/* ---------------- KHATA (party detail) ---------------- */
function renderKhata(){
  const party = parties.find(p=>p.id===selectedPartyId);
  if(!party){ backToHome(); return; }
  const bal = computeBalance(party.id);
  document.getElementById('khata-header').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div class="kh-name">${escapeHtml(party.name)}</div>
        <div class="kh-mobile">${party.mobile? escapeHtml(party.mobile) : 'Mobile nahi diya'}</div>
      </div>
      <button class="btn btn-ghost" style="padding:6px" onclick="openPartyModal('${party.id}')">✏️</button>
    </div>
    <div class="kh-balance-row">
      <div>
        <div class="kh-balance-label">${balanceTag(bal)} Hai</div>
        <div class="kh-balance tabular ${balanceClass(bal)}">${formatCurrency(Math.abs(bal))}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:7px;align-items:flex-end">
        <button class="btn btn-whatsapp" onclick="openWhatsAppModal('${party.id}')">📲 WhatsApp</button>
        <button class="btn btn-ghost" style="padding:4px 2px;font-size:12px" onclick="exportPartyPDF('${party.id}')">📄 PDF Statement</button>
      </div>
    </div>
  `;

  const list = getPartyTxns(party.id);
  const ledgerEl = document.getElementById('khata-ledger');
  if(list.length===0){
    ledgerEl.innerHTML = `<div class="empty-state">
      <div class="es-icon">🧾</div>
      <div class="es-title">Koi entry nahi hai</div>
      <div class="es-sub">Upar se Sale, Jama ya Return add karo.</div>
    </div>`;
    return;
  }
  let running = Number(party.openingBalance)||0;
  const rows = [];
  if(party.openingBalance){
    rows.push(`<div class="ledger-row" style="opacity:0.75">
      <div class="ledger-badge" style="background:var(--paper-dim);color:var(--ink-soft)">🏁</div>
      <div class="ledger-mid"><div class="lr-title">Opening Balance</div></div>
      <div class="ledger-right">
        <div class="lr-amt tabular">${formatCurrency(Math.abs(party.openingBalance))}</div>
        <div class="lr-bal tabular">Bal: ${formatCurrency(Math.abs(running))}</div>
      </div>
    </div>`);
  }
  let lastDay = null;
  list.forEach(t=>{
    if(t.type==='sale') running += Number(t.amount); else running -= Number(t.amount);
    if(t.date!==lastDay){ rows.push(`<div class="ledger-date-label">${formatDayLabel(t.date)}</div>`); lastDay=t.date; }
    const badgeIcon = t.type==='sale' ? '🧾' : (t.type==='payment' ? '💵' : '↩️');
    const titleMap = { sale:'Sale', payment:'Cash Jama', return:'Goods Return' };
    const sign = t.type==='sale' ? 'plus' : 'minus';
    let subLabel = t.note ? escapeHtml(t.note) : formatDate(t.date);
    if(t.type==='payment' && t.collectedBy){
      const st = staff.find(s=>s.id===t.collectedBy);
      if(st) subLabel += ' · via ' + escapeHtml(st.name);
    }
    rows.push(`
      <div class="ledger-row" onclick="openTxnModal({editId:'${t.id}'})">
        <div class="ledger-badge ${t.type}">${badgeIcon}</div>
        <div class="ledger-mid">
          <div class="lr-title">${titleMap[t.type]}</div>
          <div class="lr-sub">${subLabel}</div>
        </div>
        <div class="ledger-right">
          <div class="lr-amt tabular ${sign}">${sign==='plus'?'+':'−'}${formatCurrency(t.amount)}</div>
          <div class="lr-bal tabular">Bal: ${formatCurrency(Math.abs(running))}</div>
        </div>
      </div>
    `);
  });
  ledgerEl.innerHTML = rows.join('');
}

/* ---------------- SALES (all parties, date filtered) ---------------- */
function setSalesRange(range){
  salesRange = range;
  document.querySelectorAll('#sales-range-chips .chip').forEach(c=>c.classList.toggle('active', c.dataset.range===range));
  renderSales();
}
function inSalesRange(dateStr){
  const today = todayISO();
  if(salesRange==='today') return dateStr===today;
  if(salesRange==='all') return true;
  const d = new Date(dateStr+'T00:00:00');
  const now = new Date();
  if(salesRange==='week'){
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate()-6);
    return d >= new Date(cutoff.toDateString());
  }
  if(salesRange==='month'){
    return d.getFullYear()===now.getFullYear() && d.getMonth()===now.getMonth();
  }
  return true;
}
function renderSales(){
  const sales = txns.filter(t=>t.type==='sale' && inSalesRange(t.date))
                     .sort((a,b)=> a.date===b.date ? b.createdAt-a.createdAt : (a.date<b.date?1:-1));
  const total = sales.reduce((s,t)=>s+Number(t.amount),0);
  document.getElementById('sales-range-total').textContent = formatCurrency(total);

  const el = document.getElementById('sales-list');
  if(sales.length===0){
    el.innerHTML = `<div class="empty-state">
      <div class="es-icon">🧾</div>
      <div class="es-title">Is period mein koi sale nahi</div>
      <div class="es-sub">Home se "Nayi Sale" dabakar entry add karo.</div>
    </div>`;
    return;
  }
  let lastDay = null;
  const rows = [];
  sales.forEach(t=>{
    const party = parties.find(p=>p.id===t.partyId);
    if(t.date!==lastDay){
      const dayTotal = sales.filter(x=>x.date===t.date).reduce((s,x)=>s+Number(x.amount),0);
      rows.push(`<div class="ledger-date-label" style="display:flex;justify-content:space-between;align-items:center">
        <span>${formatDayLabel(t.date)}</span><span class="day-total tabular">${formatCurrency(dayTotal)}</span>
      </div>`);
      lastDay = t.date;
    }
    rows.push(`
      <div class="ledger-row" onclick="openTxnModal({editId:'${t.id}'})">
        <div class="ledger-badge sale">🧾</div>
        <div class="ledger-mid">
          <div class="lr-title">${party? escapeHtml(party.name) : 'Party Deleted'}</div>
          <div class="lr-sub">${t.note? escapeHtml(t.note) : 'Sale entry'}</div>
        </div>
        <div class="ledger-right">
          <div class="lr-amt tabular plus">${formatCurrency(t.amount)}</div>
        </div>
      </div>
    `);
  });
  el.innerHTML = rows.join('');
}

/* ---------------- PARTY MODAL ---------------- */
function openPartyModal(partyId){
  editingPartyId = partyId || null;
  const overlay = document.getElementById('overlay-party');
  document.getElementById('party-modal-title').textContent = editingPartyId? 'Party Edit Karo' : 'Nayi Party';
  document.getElementById('pf-delete-btn').style.display = editingPartyId? 'block' : 'none';
  if(editingPartyId){
    const p = parties.find(x=>x.id===editingPartyId);
    document.getElementById('pf-name').value = p.name;
    document.getElementById('pf-mobile').value = p.mobile||'';
    document.getElementById('pf-opening').value = p.openingBalance||'';
    document.getElementById('pf-note').value = p.note||'';
  } else {
    document.getElementById('pf-name').value = resumeTxnDraft && resumeTxnDraft._newPartyName ? resumeTxnDraft._newPartyName : '';
    document.getElementById('pf-mobile').value = '';
    document.getElementById('pf-opening').value = '';
    document.getElementById('pf-note').value = '';
  }
  overlay.classList.add('open');
  setTimeout(()=>document.getElementById('pf-name').focus(), 200);
}
function closePartyModal(){
  document.getElementById('overlay-party').classList.remove('open');
  editingPartyId = null;
}
function savePartyForm(e){
  e.preventDefault();
  const name = document.getElementById('pf-name').value.trim();
  const mobile = document.getElementById('pf-mobile').value.trim();
  const opening = parseFloat(document.getElementById('pf-opening').value) || 0;
  const note = document.getElementById('pf-note').value.trim();
  if(!name){ toast('Party ka naam likho'); return false; }

  let party;
  if(editingPartyId){
    party = parties.find(p=>p.id===editingPartyId);
    party.name = name; party.mobile = mobile; party.openingBalance = opening; party.note = note;
  } else {
    party = { id: uid(), name, mobile, openingBalance: opening, note, createdAt: Date.now() };
    parties.push(party);
  }
  saveParties();
  closePartyModal();
  toast('Party save ho gayi ✓');

  updateHeaderStats();
  if(resumeTxnDraft){
    const draft = resumeTxnDraft; resumeTxnDraft = null;
    openTxnModal(Object.assign({}, draft, { partyId: party.id, _restoring:true }));
  } else {
    if(currentTab==='home') renderPartyList();
    if(document.getElementById('view-khata').classList.contains('active')) renderKhata();
  }
  return false;
}
function deleteCurrentParty(){
  if(!editingPartyId) return;
  if(!confirm('Yeh party aur iski saari entries delete ho jayengi. Pakka?')) return;
  txns = txns.filter(t=>t.partyId!==editingPartyId);
  parties = parties.filter(p=>p.id!==editingPartyId);
  saveParties(); saveTxns();
  closePartyModal();
  toast('Party delete ho gayi');
  backToHome();
}

/* ---------------- TXN MODAL ---------------- */
function setTxnType(type){
  currentTxnType = type;
  ['sale','payment','return'].forEach(t=>{
    document.getElementById('type-opt-'+t).classList.toggle('active', t===type);
  });
  const labels = { sale:'Bill No. / Item (optional)', payment:'Note (optional)', return:'Item / Reason (optional)' };
  document.getElementById('tf-note-label').textContent = labels[type];
  const cbWrap = document.getElementById('tf-collectedby-wrap');
  if(type==='payment'){
    populateCollectedBySelect();
    cbWrap.style.display = 'block';
  } else {
    cbWrap.style.display = 'none';
    document.getElementById('tf-collected-by').value = '';
  }
}
function populateCollectedBySelect(){
  const sel = document.getElementById('tf-collected-by');
  const current = sel.value;
  let html = '<option value="">Dukaan / Khud (Seedha Cash)</option>';
  staff.forEach(s=>{ html += `<option value="${s.id}">${escapeHtml(s.name)}</option>`; });
  html += '<option value="__new_staff__">+ Naya Staff/Munim Add Karo</option>';
  sel.innerHTML = html;
  sel.value = [...sel.options].some(o=>o.value===current) ? current : '';
}
function handleCollectedByChange(){
  const val = document.getElementById('tf-collected-by').value;
  if(val === '__new_staff__'){
    resumeTxnDraftStaff = {
      type: currentTxnType,
      partyId: document.getElementById('tf-party-id').value,
      date: document.getElementById('tf-date').value || todayISO(),
      amount: document.getElementById('tf-amount').value,
      note: document.getElementById('tf-note').value
    };
    closeTxnModal();
    openStaffModal();
  }
}
function openTxnModal(opts){
  opts = opts || {};
  editingTxnId = opts.editId || null;
  lockedTxnPartyId = null;

  const deleteBtn = document.getElementById('tf-delete-btn');
  document.getElementById('party-pick-list').style.display = 'none';

  if(editingTxnId){
    const t = txns.find(x=>x.id===editingTxnId);
    if(!t){ return; }
    document.getElementById('txn-modal-title').textContent = 'Entry Edit Karo';
    setTxnType(t.type);
    lockedTxnPartyId = t.partyId;
    const p = parties.find(pp=>pp.id===t.partyId);
    document.getElementById('tf-party-search').value = p? p.name : 'Party Deleted';
    document.getElementById('tf-party-search').disabled = true;
    document.getElementById('tf-party-id').value = t.partyId;
    document.getElementById('tf-date').value = t.date;
    document.getElementById('tf-amount').value = t.amount;
    document.getElementById('tf-note').value = t.note || '';
    deleteBtn.style.display = 'block';
    if(t.type==='payment') document.getElementById('tf-collected-by').value = t.collectedBy || '';
  } else {
    document.getElementById('txn-modal-title').textContent = 'Nayi Entry';
    setTxnType(opts.type || 'sale');
    deleteBtn.style.display = 'none';
    document.getElementById('tf-party-search').disabled = false;

    if(opts._restoring){
      document.getElementById('tf-date').value = opts.date || todayISO();
      document.getElementById('tf-amount').value = opts.amount || '';
      document.getElementById('tf-note').value = opts.note || '';
    } else {
      document.getElementById('tf-date').value = todayISO();
      document.getElementById('tf-amount').value = '';
      document.getElementById('tf-note').value = '';
    }

    const preselectId = opts.partyId || null;
    if(preselectId){
      lockedTxnPartyId = preselectId;
      const p = parties.find(pp=>pp.id===preselectId);
      document.getElementById('tf-party-search').value = p? p.name : '';
      document.getElementById('tf-party-search').disabled = true;
      document.getElementById('tf-party-id').value = preselectId;
    } else {
      document.getElementById('tf-party-search').value = '';
      document.getElementById('tf-party-id').value = '';
    }

    if((opts.type||'sale')==='payment') document.getElementById('tf-collected-by').value = opts.collectedBy || '';
  }
  document.getElementById('overlay-txn').classList.add('open');
}
function closeTxnModal(){
  document.getElementById('overlay-txn').classList.remove('open');
  editingTxnId = null;
  document.getElementById('tf-party-search').disabled = false;
}
function renderPartyPicker(){
  if(lockedTxnPartyId) return;
  const q = document.getElementById('tf-party-search').value.trim().toLowerCase();
  let matches = parties.filter(p=> !q || p.name.toLowerCase().includes(q) || (p.mobile||'').includes(q));
  matches = matches.slice(0,8);
  const exact = parties.some(p=>p.name.toLowerCase()===q);

  let html = matches.map(p=>`
    <div class="party-pick-item" onclick="selectPickedParty('${p.id}')">
      ${escapeHtml(p.name)}<small>${p.mobile? escapeHtml(p.mobile) : 'Mobile nahi diya'} · ${balanceTag(computeBalance(p.id))}: ${formatCurrency(Math.abs(computeBalance(p.id)))}</small>
    </div>
  `).join('');
  if(q && !exact){
    html += `<div class="party-pick-item" style="color:var(--red);font-weight:600" onclick="addNewPartyFromTxn()">+ "${escapeHtml(q)}" ko nayi party banao</div>`;
  }
  const list = document.getElementById('party-pick-list');
  list.innerHTML = html || '<div class="party-pick-item" style="color:var(--ink-soft)">Koi party nahi</div>';
  list.style.display = 'block';
}
function selectPickedParty(id){
  const p = parties.find(x=>x.id===id);
  document.getElementById('tf-party-search').value = p.name;
  document.getElementById('tf-party-id').value = id;
  document.getElementById('party-pick-list').style.display = 'none';
}
function addNewPartyFromTxn(){
  const q = document.getElementById('tf-party-search').value.trim();
  resumeTxnDraft = {
    type: currentTxnType,
    date: document.getElementById('tf-date').value || todayISO(),
    amount: document.getElementById('tf-amount').value,
    note: document.getElementById('tf-note').value,
    collectedBy: currentTxnType==='payment' ? (document.getElementById('tf-collected-by').value||'') : '',
    _newPartyName: q
  };
  closeTxnModal();
  openPartyModal();
}
function saveTxnForm(e){
  e.preventDefault();
  const partyId = document.getElementById('tf-party-id').value;
  const date = document.getElementById('tf-date').value;
  const amount = parseFloat(document.getElementById('tf-amount').value);
  const note = document.getElementById('tf-note').value.trim();
  const collectedBy = (currentTxnType==='payment') ? (document.getElementById('tf-collected-by').value || null) : null;

  if(!partyId){ toast('Pehle party chuno'); return false; }
  if(!date){ toast('Date daalo'); return false; }
  if(!amount || amount<=0){ toast('Sahi amount daalo'); return false; }

  if(editingTxnId){
    const t = txns.find(x=>x.id===editingTxnId);
    t.type = currentTxnType; t.date = date; t.amount = amount; t.note = note; t.collectedBy = collectedBy;
  } else {
    txns.push({ id: uid(), partyId, date, type: currentTxnType, amount, note, collectedBy, createdAt: Date.now() });
  }
  saveTxns();
  closeTxnModal();
  toast('Entry save ho gayi ✓');
  refreshCurrentView();
  return false;
}
function deleteCurrentTxn(){
  if(!editingTxnId) return;
  if(!confirm('Yeh entry delete karni hai?')) return;
  txns = txns.filter(t=>t.id!==editingTxnId);
  saveTxns();
  closeTxnModal();
  toast('Entry delete ho gayi');
  refreshCurrentView();
}
function refreshCurrentView(){
  updateHeaderStats();
  if(document.getElementById('view-khata').classList.contains('active')) renderKhata();
  else if(document.getElementById('view-staff-khata').classList.contains('active')) renderStaffKhata();
  else if(currentTab==='home') renderPartyList();
  else if(currentTab==='sales') renderSales();
  else if(currentTab==='rokad') renderRokad();
  else if(currentTab==='staff') renderStaffList();
}

/* ---------------- ROKAD (Cash Book) ---------------- */
function allCashMovements(){
  // Only payments collected directly by the shop count as immediate cash-in.
  // Payments collected by staff/munim sit with them until a Settlement is recorded.
  const auto = txns.filter(t=>t.type==='payment' && !t.collectedBy).map(t=>{
    const p = parties.find(pp=>pp.id===t.partyId);
    return { date:t.date, dir:'in', amount:Number(t.amount), source:'auto', txnId:t.id, partyId:t.partyId,
             label:'Cash Jama' + (p? ' - '+p.name : ''), sub:t.note||'', createdAt:t.createdAt };
  });
  const manual = cashEntries.map(c=>({
    date:c.date, dir:c.type, amount:Number(c.amount), source:'manual', id:c.id,
    label:c.reason, sub:c.note||'', createdAt:c.createdAt
  }));
  return auto.concat(manual);
}
function netMovementUpTo(dateInclusive){
  if(!rokadAnchor) return 0;
  return allCashMovements()
    .filter(m => m.date >= rokadAnchor.date && m.date <= dateInclusive)
    .reduce((s,m)=> s + (m.dir==='in'? m.amount : -m.amount), 0);
}
function computeRokadClosing(date){
  if(!rokadAnchor) return null;
  return Math.round((Number(rokadAnchor.amount) + netMovementUpTo(date))*100)/100;
}
function computeRokadOpening(date){
  if(!rokadAnchor) return null;
  if(date <= rokadAnchor.date) return Number(rokadAnchor.amount);
  return computeRokadClosing(addDaysISO(date,-1));
}
function sumInOutForDate(date){
  const moves = allCashMovements().filter(m=>m.date===date);
  return {
    in: moves.filter(m=>m.dir==='in').reduce((s,m)=>s+m.amount,0),
    out: moves.filter(m=>m.dir==='out').reduce((s,m)=>s+m.amount,0)
  };
}
function getDayMovements(date){
  return allCashMovements().filter(m=>m.date===date).sort((a,b)=>a.createdAt-b.createdAt);
}
function rokadShiftDay(delta){
  const newDate = addDaysISO(currentRokadDate, delta);
  if(rokadAnchor && newDate < rokadAnchor.date) return;
  if(newDate > todayISO()) return;
  currentRokadDate = newDate;
  renderRokad();
}
function renderRokad(){
  const promptEl = document.getElementById('rokad-setup-prompt');
  const mainEl = document.getElementById('rokad-main');
  if(!rokadAnchor){
    promptEl.style.display = 'block';
    mainEl.style.display = 'none';
    return;
  }
  promptEl.style.display = 'none';
  mainEl.style.display = 'block';

  if(currentRokadDate < rokadAnchor.date) currentRokadDate = rokadAnchor.date;
  if(currentRokadDate > todayISO()) currentRokadDate = todayISO();

  const opening = computeRokadOpening(currentRokadDate);
  const closing = computeRokadClosing(currentRokadDate);
  const { in: inSum, out: outSum } = sumInOutForDate(currentRokadDate);

  document.getElementById('rokad-opening').textContent = formatCurrency(opening);
  document.getElementById('rokad-closing').textContent = formatCurrency(closing);
  document.getElementById('rokad-in').textContent = '+' + formatCurrency(inSum);
  document.getElementById('rokad-out').textContent = '−' + formatCurrency(outSum);
  document.getElementById('rokad-date-label').textContent = formatDayLabel(currentRokadDate);
  document.getElementById('rokad-prev-btn').disabled = currentRokadDate <= rokadAnchor.date;
  document.getElementById('rokad-next-btn').disabled = currentRokadDate >= todayISO();

  const moves = getDayMovements(currentRokadDate);
  const listEl = document.getElementById('rokad-list');
  if(moves.length===0){
    listEl.innerHTML = `<div class="empty-state">
      <div class="es-icon">💵</div>
      <div class="es-title">Is din koi cash movement nahi</div>
      <div class="es-sub">"+" button dabakar cash in/out entry add karo.</div>
    </div>`;
    return;
  }
  let running = opening;
  listEl.innerHTML = moves.map(m=>{
    running += (m.dir==='in'? m.amount : -m.amount);
    const badgeIcon = m.dir==='in' ? '⬆️' : '⬇️';
    const badgeClass = m.dir==='in' ? 'cash-in' : 'cash-out';
    const clickAttr = m.source==='auto'
      ? `onclick="openKhata('${m.partyId}')"`
      : `onclick="openCashModal({editId:'${m.id}'})"`;
    return `
      <div class="ledger-row" ${clickAttr}>
        <div class="ledger-badge ${badgeClass}">${badgeIcon}</div>
        <div class="ledger-mid">
          <div class="lr-title">${escapeHtml(m.label)}</div>
          <div class="lr-sub">${m.sub? escapeHtml(m.sub) : (m.source==='auto'? 'Party khata se' : 'Rokad entry')}</div>
        </div>
        <div class="ledger-right">
          <div class="lr-amt tabular ${m.dir==='in'?'minus':'plus'}">${m.dir==='in'?'+':'−'}${formatCurrency(m.amount)}</div>
          <div class="lr-bal tabular">Bal: ${formatCurrency(running)}</div>
        </div>
      </div>
    `;
  }).join('');
}

/* ---- Rokad opening balance setup ---- */
function openRokadSetupModal(){
  document.getElementById('rf-date').value = rokadAnchor ? rokadAnchor.date : todayISO();
  document.getElementById('rf-amount').value = rokadAnchor ? rokadAnchor.amount : '';
  document.getElementById('overlay-rokad-setup').classList.add('open');
}
function closeRokadSetupModal(){
  document.getElementById('overlay-rokad-setup').classList.remove('open');
}
function saveRokadSetupForm(e){
  e.preventDefault();
  const date = document.getElementById('rf-date').value;
  const amount = parseFloat(document.getElementById('rf-amount').value) || 0;
  if(!date){ toast('Date daalo'); return false; }
  rokadAnchor = { date, amount };
  saveRokadAnchor();
  closeRokadSetupModal();
  currentRokadDate = todayISO();
  toast('Rokad set ho gaya ✓');
  if(currentTab==='rokad') renderRokad();
  return false;
}

/* ---- Cash entry modal ---- */
function setCashType(type){
  currentCashType = type;
  document.getElementById('type-opt-cashin').classList.toggle('active', type==='in');
  document.getElementById('type-opt-cashout').classList.toggle('active', type==='out');
}
function openCashModal(opts){
  opts = opts || {};
  editingCashId = opts.editId || null;
  currentCashFromStaffId = opts.fromStaffId || null;
  const deleteBtn = document.getElementById('cf-delete-btn');
  if(editingCashId){
    const c = cashEntries.find(x=>x.id===editingCashId);
    if(!c) return;
    document.getElementById('cash-modal-title').textContent = 'Entry Edit Karo';
    setCashType(c.type);
    document.getElementById('cf-reason').value = c.reason;
    document.getElementById('cf-date').value = c.date;
    document.getElementById('cf-amount').value = c.amount;
    document.getElementById('cf-note').value = c.note || '';
    deleteBtn.style.display = 'block';
  } else if(currentCashFromStaffId){
    const st = staff.find(s=>s.id===currentCashFromStaffId);
    document.getElementById('cash-modal-title').textContent = 'Settlement';
    setCashType('in');
    document.getElementById('cf-reason').value = st? ('Munim Se Mila - ' + st.name) : 'Munim Se Mila';
    document.getElementById('cf-date').value = todayISO();
    document.getElementById('cf-amount').value = '';
    document.getElementById('cf-note').value = '';
    deleteBtn.style.display = 'none';
  } else {
    document.getElementById('cash-modal-title').textContent = 'Cash Entry';
    setCashType('out');
    document.getElementById('cf-reason').value = '';
    document.getElementById('cf-date').value = currentRokadDate || todayISO();
    document.getElementById('cf-amount').value = '';
    document.getElementById('cf-note').value = '';
    deleteBtn.style.display = 'none';
  }
  document.getElementById('overlay-cash').classList.add('open');
}
function closeCashModal(){
  document.getElementById('overlay-cash').classList.remove('open');
  editingCashId = null;
  currentCashFromStaffId = null;
}
function saveCashForm(e){
  e.preventDefault();
  const reason = document.getElementById('cf-reason').value.trim();
  const date = document.getElementById('cf-date').value;
  const amount = parseFloat(document.getElementById('cf-amount').value);
  const note = document.getElementById('cf-note').value.trim();
  if(!reason){ toast('Reason likho'); return false; }
  if(!date){ toast('Date daalo'); return false; }
  if(!amount || amount<=0){ toast('Sahi amount daalo'); return false; }

  if(editingCashId){
    const c = cashEntries.find(x=>x.id===editingCashId);
    c.type=currentCashType; c.reason=reason; c.date=date; c.amount=amount; c.note=note;
  } else {
    const rec = { id: uid(), type: currentCashType, reason, date, amount, note, createdAt: Date.now() };
    if(currentCashFromStaffId) rec.fromStaffId = currentCashFromStaffId;
    cashEntries.push(rec);
  }
  saveCashEntries();
  closeCashModal();
  toast('Entry save ho gayi ✓');
  refreshCurrentView();
  return false;
}
function deleteCurrentCash(){
  if(!editingCashId) return;
  if(!confirm('Yeh cash entry delete karni hai?')) return;
  cashEntries = cashEntries.filter(c=>c.id!==editingCashId);
  saveCashEntries();
  closeCashModal();
  toast('Entry delete ho gayi');
  refreshCurrentView();
}

/* ---------------- WHATSAPP ---------------- */
function openWhatsAppModal(partyId){
  const party = parties.find(p=>p.id===partyId);
  if(!party) return;
  currentWaPartyId = partyId;
  const bal = computeBalance(partyId);
  let msg;
  if(bal>0.004){
    msg = `Namaste ${party.name} ji,\n\n*${settings.firmName}*\nAapka balance: *${formatCurrency(bal)}* baaki hai (as on ${formatDate(todayISO())}).\n\nKripya jald bhugtan kar dijiye.\nDhanyawad\n- ${settings.ownerName}`;
  } else if(bal<-0.004){
    msg = `Namaste ${party.name} ji,\n\n*${settings.firmName}*\nAapke khaate mein *${formatCurrency(Math.abs(bal))}* advance hai.\n\nDhanyawad\n- ${settings.ownerName}`;
  } else {
    msg = `Namaste ${party.name} ji,\n\n*${settings.firmName}*\nAapka khaata clear hai, koi balance baaki nahi hai.\n\nDhanyawad\n- ${settings.ownerName}`;
  }
  document.getElementById('wa-message').value = msg;
  document.getElementById('overlay-whatsapp').classList.add('open');
}
function closeWhatsAppModal(){ document.getElementById('overlay-whatsapp').classList.remove('open'); }
function sendWhatsApp(){
  const party = parties.find(p=>p.id===currentWaPartyId);
  if(!party) return;
  const clean = cleanMobile(party.mobile);
  if(clean.length!==12){
    toast('Sahi mobile number nahi hai — party edit karke check karo');
    return;
  }
  const text = document.getElementById('wa-message').value;
  const url = `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  closeWhatsAppModal();
}

/* ---------------- STAFF / MUNIM ----------------
   A staff member (e.g. a munim) can be set as "collectedBy" on a payment
   (Jama) entry when a customer pays them directly instead of the shop.
   That cash sits with the staff (pending) until a Settlement is logged —
   only then does it flow into Rokad as cash-in. */
function getStaffCollectedTxns(staffId){
  return txns.filter(t=>t.type==='payment' && t.collectedBy===staffId)
    .sort((a,b)=> a.date===b.date ? a.createdAt-b.createdAt : (a.date<b.date?-1:1));
}
function getStaffManualCollections(staffId){
  return staffCollections.filter(c=>c.staffId===staffId)
    .sort((a,b)=> a.date===b.date ? a.createdAt-b.createdAt : (a.date<b.date?-1:1));
}
function getStaffSettledEntries(staffId){
  return cashEntries.filter(c=>c.fromStaffId===staffId)
    .sort((a,b)=> a.date===b.date ? a.createdAt-b.createdAt : (a.date<b.date?-1:1));
}
function getStaffSpends(staffId){
  return staffSpends.filter(x=>x.staffId===staffId)
    .sort((a,b)=> a.date===b.date ? a.createdAt-b.createdAt : (a.date<b.date?-1:1));
}
function computeStaffPending(staffId){
  const s = staff.find(x=>x.id===staffId);
  if(!s) return 0;
  let bal = Number(s.openingPending)||0;
  bal += getStaffCollectedTxns(staffId).reduce((sum,t)=>sum+Number(t.amount),0);
  bal += getStaffManualCollections(staffId).reduce((sum,c)=>sum+Number(c.amount),0);
  bal -= getStaffSettledEntries(staffId).reduce((sum,c)=>sum+Number(c.amount),0);
  bal -= getStaffSpends(staffId).reduce((sum,c)=>sum+Number(c.amount),0);
  return Math.round(bal*100)/100;
}
function renderStaffList(){
  const total = staff.reduce((s,x)=>s+Math.max(0,computeStaffPending(x.id)),0);
  document.getElementById('staff-total-pending').textContent = formatCurrency(total);

  const el = document.getElementById('staff-list');
  if(staff.length===0){
    el.innerHTML = `<div class="empty-state">
      <div class="es-icon">🧑‍💼</div>
      <div class="es-title">Abhi koi staff/munim add nahi hai</div>
      <div class="es-sub">"Naya Staff" dabakar add karo — jab wo customer se cash collect kare, Jama entry mein "Kisne Collect Kiya" mein unka naam chun lena.</div>
    </div>`;
    return;
  }
  const sorted = staff.map(s=>({s, bal:computeStaffPending(s.id)})).sort((a,b)=>b.bal-a.bal);
  el.innerHTML = sorted.map(({s,bal})=>`
    <div class="party-card" onclick="openStaffKhata('${s.id}')">
      <div class="party-avatar">${escapeHtml(initials(s.name))}</div>
      <div class="party-info">
        <div class="p-name">${escapeHtml(s.name)}</div>
        <div class="p-mobile">${s.mobile? escapeHtml(s.mobile) : 'Mobile nahi diya'}</div>
      </div>
      <div class="party-balance">
        <div class="p-amt tabular ${bal>0.004?'due':'clear'}">${formatCurrency(Math.abs(bal))}</div>
        <div class="p-tag">${bal>0.004?'Ke Paas Baaki':'Clear'}</div>
      </div>
    </div>
  `).join('');
}
function openStaffKhata(staffId){
  selectedStaffId = staffId;
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.getElementById('view-staff-khata').classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  renderStaffKhata();
  document.getElementById('views').scrollTop = 0;
}
function renderStaffKhata(){
  const s = staff.find(x=>x.id===selectedStaffId);
  if(!s){ switchTab('staff'); return; }
  const bal = computeStaffPending(s.id);
  document.getElementById('staff-khata-header').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div class="kh-name">${escapeHtml(s.name)}</div>
        <div class="kh-mobile">${s.mobile? escapeHtml(s.mobile) : 'Mobile nahi diya'}</div>
      </div>
      <button class="btn btn-ghost" style="padding:6px" onclick="openStaffModal('${s.id}')">✏️</button>
    </div>
    <div class="kh-balance-row">
      <div>
        <div class="kh-balance-label">${bal>0.004? 'Ke Paas Baaki' : 'Clear'} Hai</div>
        <div class="kh-balance tabular ${bal>0.004?'due':'clear'}">${formatCurrency(Math.abs(bal))}</div>
      </div>
      <button class="btn btn-whatsapp" onclick="openStaffWhatsAppModal('${s.id}')">📲 WhatsApp</button>
    </div>
  `;

  const collected = getStaffCollectedTxns(s.id).map(t=>{
    const p = parties.find(pp=>pp.id===t.partyId);
    return { date:t.date, dir:'in', amount:Number(t.amount), label:'Collected' + (p?' - '+p.name:''), sub:t.note||'', kind:'collected', partyId:t.partyId, createdAt:t.createdAt };
  });
  const manualCollected = getStaffManualCollections(s.id).map(c=>({
    date:c.date, dir:'in', amount:Number(c.amount),
    label: 'UPI Mila' + (c.purpose==='personal' ? ' (Personal)' : ' (Dukaan)'),
    sub:c.note||'', kind:'manual-collected', id:c.id, createdAt:c.createdAt
  }));
  const settled = getStaffSettledEntries(s.id).map(c=>({
    date:c.date, dir:'out', amount:Number(c.amount), label:'Shop Ko Cash Wapas', sub:c.note||'', kind:'settled', id:c.id, createdAt:c.createdAt
  }));
  const spent = getStaffSpends(s.id).map(x=>({
    date:x.date, dir:'out', amount:Number(x.amount),
    label: x.purpose==='personal' ? 'Personal Kharch' : 'Kisi Ko Diya',
    sub:x.note||'', kind:'spent', id:x.id, createdAt:x.createdAt
  }));
  const all = collected.concat(manualCollected, settled, spent).sort((a,b)=> a.date===b.date ? a.createdAt-b.createdAt : (a.date<b.date?-1:1));

  const ledgerEl = document.getElementById('staff-khata-ledger');
  if(all.length===0 && !s.openingPending){
    ledgerEl.innerHTML = `<div class="empty-state">
      <div class="es-icon">🧾</div>
      <div class="es-title">Koi hisaab nahi hai</div>
      <div class="es-sub">Jab yeh kisi party se Jama collect kare, "Kisne Collect Kiya" mein inka naam chuno — yahin dikhega.</div>
    </div>`;
    return;
  }
  let running = Number(s.openingPending)||0;
  const rows = [];
  if(s.openingPending){
    rows.push(`<div class="ledger-row" style="opacity:0.75">
      <div class="ledger-badge" style="background:var(--paper-dim);color:var(--ink-soft)">🏁</div>
      <div class="ledger-mid"><div class="lr-title">Opening (Pehle Se Baaki)</div></div>
      <div class="ledger-right">
        <div class="lr-amt tabular">${formatCurrency(Math.abs(s.openingPending))}</div>
        <div class="lr-bal tabular">Bal: ${formatCurrency(Math.abs(running))}</div>
      </div>
    </div>`);
  }
  let lastDay = null;
  all.forEach(m=>{
    running += (m.dir==='in'? m.amount : -m.amount);
    if(m.date!==lastDay){ rows.push(`<div class="ledger-date-label">${formatDayLabel(m.date)}</div>`); lastDay=m.date; }
    const badgeIcon = (m.kind==='settled' || m.kind==='spent') ? '⬇️' : '⬆️';
    const badgeClass = (m.kind==='settled' || m.kind==='spent') ? 'payment' : 'sale';
    const clickAttr = m.kind==='collected' ? `onclick="openKhata('${m.partyId}')"`
      : m.kind==='manual-collected' ? `onclick="openStaffCollectionModal('${s.id}','${m.id}')"`
      : m.kind==='spent' ? `onclick="openStaffOutflowModal('${s.id}','${m.id}')"`
      : `onclick="openCashModal({editId:'${m.id}'})"`;
    rows.push(`
      <div class="ledger-row" ${clickAttr}>
        <div class="ledger-badge ${badgeClass}">${badgeIcon}</div>
        <div class="ledger-mid">
          <div class="lr-title">${escapeHtml(m.label)}</div>
          <div class="lr-sub">${m.sub? escapeHtml(m.sub) : formatDate(m.date)}</div>
        </div>
        <div class="ledger-right">
          <div class="lr-amt tabular ${m.dir==='in'?'plus':'minus'}">${m.dir==='in'?'+':'−'}${formatCurrency(m.amount)}</div>
          <div class="lr-bal tabular">Bal: ${formatCurrency(Math.abs(running))}</div>
        </div>
      </div>
    `);
  });
  ledgerEl.innerHTML = rows.join('');
}
function openSettlementModal(staffId){
  openCashModal({ fromStaffId: staffId });
}

/* ---- Staff outflow: money left staff's hands, three possible purposes ---- */
function setStaffOutflowPurpose(purpose){
  currentStaffOutflowPurpose = purpose;
  ['shop_return','personal','expense'].forEach(p=>{
    document.getElementById('sof-purpose-'+p).classList.toggle('active', p===purpose);
  });
}
function openStaffOutflowModal(staffId, editId){
  selectedStaffId = staffId;
  editingStaffOutflowId = editId || null;
  const deleteBtn = document.getElementById('sof-delete-btn');
  if(editingStaffOutflowId){
    const x = staffSpends.find(v=>v.id===editingStaffOutflowId);
    if(!x) return;
    document.getElementById('staff-outflow-modal-title').textContent = 'Entry Edit Karo';
    setStaffOutflowPurpose(x.purpose);
    document.getElementById('sof-note').value = x.note||'';
    document.getElementById('sof-date').value = x.date;
    document.getElementById('sof-amount').value = x.amount;
    deleteBtn.style.display = 'block';
  } else {
    document.getElementById('staff-outflow-modal-title').textContent = 'Paisa Gaya';
    setStaffOutflowPurpose('shop_return');
    document.getElementById('sof-note').value = '';
    document.getElementById('sof-date').value = todayISO();
    document.getElementById('sof-amount').value = '';
    deleteBtn.style.display = 'none';
  }
  document.getElementById('overlay-staff-outflow').classList.add('open');
}
function closeStaffOutflowModal(){
  document.getElementById('overlay-staff-outflow').classList.remove('open');
  editingStaffOutflowId = null;
}
function saveStaffOutflowForm(e){
  e.preventDefault();
  const note = document.getElementById('sof-note').value.trim();
  const date = document.getElementById('sof-date').value;
  const amount = parseFloat(document.getElementById('sof-amount').value);
  if(!date){ toast('Date daalo'); return false; }
  if(!amount || amount<=0){ toast('Sahi amount daalo'); return false; }

  const purpose = currentStaffOutflowPurpose;
  const st = staff.find(s=>s.id===selectedStaffId);

  if(editingStaffOutflowId){
    if(purpose==='shop_return'){
      // switched to "handed back to shop" mid-edit — move it into cashEntries so it flows to Rokad
      staffSpends = staffSpends.filter(x=>x.id!==editingStaffOutflowId);
      saveStaffSpends();
      cashEntries.push({ id: uid(), type:'in', reason: st?('Munim Se Mila - '+st.name):'Munim Se Mila', date, amount, note, fromStaffId: selectedStaffId, createdAt: Date.now() });
      saveCashEntries();
    } else {
      const x = staffSpends.find(v=>v.id===editingStaffOutflowId);
      x.purpose=purpose; x.date=date; x.amount=amount; x.note=note;
      saveStaffSpends();
    }
  } else {
    if(purpose==='shop_return'){
      cashEntries.push({ id: uid(), type:'in', reason: st?('Munim Se Mila - '+st.name):'Munim Se Mila', date, amount, note, fromStaffId: selectedStaffId, createdAt: Date.now() });
      saveCashEntries();
    } else {
      staffSpends.push({ id: uid(), staffId: selectedStaffId, purpose, date, amount, note, createdAt: Date.now() });
      saveStaffSpends();
    }
  }
  closeStaffOutflowModal();
  toast('Entry save ho gayi ✓');
  if(document.getElementById('view-staff-khata').classList.contains('active')) renderStaffKhata();
  if(currentTab==='staff') renderStaffList();
  updateHeaderStats();
  return false;
}
function deleteCurrentStaffOutflow(){
  if(!editingStaffOutflowId) return;
  if(!confirm('Yeh entry delete karni hai?')) return;
  staffSpends = staffSpends.filter(x=>x.id!==editingStaffOutflowId);
  saveStaffSpends();
  closeStaffOutflowModal();
  toast('Entry delete ho gayi');
  if(document.getElementById('view-staff-khata').classList.contains('active')) renderStaffKhata();
  if(currentTab==='staff') renderStaffList();
}

/* ---- Staff manual collection (UPI/cash into their mobile, not linked to a party) ---- */
function setStaffCollectionPurpose(purpose){
  currentStaffCollectionPurpose = purpose;
  document.getElementById('scf-purpose-shop').classList.toggle('active', purpose==='shop');
  document.getElementById('scf-purpose-personal').classList.toggle('active', purpose==='personal');
}
function openStaffCollectionModal(staffId, editId){
  selectedStaffId = staffId;
  editingStaffCollectionId = editId || null;
  const deleteBtn = document.getElementById('scf-delete-btn');
  if(editingStaffCollectionId){
    const c = staffCollections.find(x=>x.id===editingStaffCollectionId);
    if(!c) return;
    document.getElementById('staff-collection-modal-title').textContent = 'Entry Edit Karo';
    setStaffCollectionPurpose(c.purpose||'shop');
    document.getElementById('scf-note').value = c.note||'';
    document.getElementById('scf-date').value = c.date;
    document.getElementById('scf-amount').value = c.amount;
    deleteBtn.style.display = 'block';
  } else {
    document.getElementById('staff-collection-modal-title').textContent = 'Paisa Aaya';
    setStaffCollectionPurpose('shop');
    document.getElementById('scf-note').value = '';
    document.getElementById('scf-date').value = todayISO();
    document.getElementById('scf-amount').value = '';
    deleteBtn.style.display = 'none';
  }
  document.getElementById('overlay-staff-collection').classList.add('open');
}
function closeStaffCollectionModal(){
  document.getElementById('overlay-staff-collection').classList.remove('open');
  editingStaffCollectionId = null;
}
function saveStaffCollectionForm(e){
  e.preventDefault();
  const note = document.getElementById('scf-note').value.trim();
  const date = document.getElementById('scf-date').value;
  const amount = parseFloat(document.getElementById('scf-amount').value);
  if(!note){ toast('Reason likho'); return false; }
  if(!date){ toast('Date daalo'); return false; }
  if(!amount || amount<=0){ toast('Sahi amount daalo'); return false; }

  if(editingStaffCollectionId){
    const c = staffCollections.find(x=>x.id===editingStaffCollectionId);
    c.purpose=currentStaffCollectionPurpose; c.note=note; c.date=date; c.amount=amount;
  } else {
    staffCollections.push({ id: uid(), staffId: selectedStaffId, purpose: currentStaffCollectionPurpose, note, date, amount, createdAt: Date.now() });
  }
  saveStaffCollections();
  closeStaffCollectionModal();
  toast('Entry save ho gayi ✓');
  if(document.getElementById('view-staff-khata').classList.contains('active')) renderStaffKhata();
  if(currentTab==='staff') renderStaffList();
  return false;
}
function deleteCurrentStaffCollection(){
  if(!editingStaffCollectionId) return;
  if(!confirm('Yeh entry delete karni hai?')) return;
  staffCollections = staffCollections.filter(c=>c.id!==editingStaffCollectionId);
  saveStaffCollections();
  closeStaffCollectionModal();
  toast('Entry delete ho gayi');
  if(document.getElementById('view-staff-khata').classList.contains('active')) renderStaffKhata();
  if(currentTab==='staff') renderStaffList();
}

/* ---- Staff add/edit modal ---- */
function openStaffModal(editId){
  editingStaffId = editId || null;
  const deleteBtn = document.getElementById('sf-delete-btn');
  document.getElementById('staff-modal-title').textContent = editingStaffId? 'Staff Edit Karo' : 'Naya Staff / Munim';
  deleteBtn.style.display = editingStaffId? 'block' : 'none';
  if(editingStaffId){
    const s = staff.find(x=>x.id===editingStaffId);
    document.getElementById('sf-name').value = s.name;
    document.getElementById('sf-mobile').value = s.mobile||'';
    document.getElementById('sf-opening').value = s.openingPending||'';
  } else {
    document.getElementById('sf-name').value = resumeTxnDraftStaff ? '' : '';
    document.getElementById('sf-mobile').value = '';
    document.getElementById('sf-opening').value = '';
  }
  document.getElementById('overlay-staff').classList.add('open');
  setTimeout(()=>document.getElementById('sf-name').focus(), 200);
}
function closeStaffModal(){
  document.getElementById('overlay-staff').classList.remove('open');
  editingStaffId = null;
}
function saveStaffForm(e){
  e.preventDefault();
  const name = document.getElementById('sf-name').value.trim();
  const mobile = document.getElementById('sf-mobile').value.trim();
  const opening = parseFloat(document.getElementById('sf-opening').value) || 0;
  if(!name){ toast('Naam likho'); return false; }

  let s;
  if(editingStaffId){
    s = staff.find(x=>x.id===editingStaffId);
    s.name=name; s.mobile=mobile; s.openingPending=opening;
  } else {
    s = { id: uid(), name, mobile, openingPending: opening, createdAt: Date.now() };
    staff.push(s);
  }
  saveStaff();
  closeStaffModal();
  toast('Staff save ho gaya ✓');

  if(resumeTxnDraftStaff){
    const draft = resumeTxnDraftStaff; resumeTxnDraftStaff = null;
    openTxnModal({ partyId: draft.partyId||null, type: draft.type, _restoring:true, date: draft.date, amount: draft.amount, note: draft.note, collectedBy: s.id });
  } else {
    if(currentTab==='staff') renderStaffList();
    if(document.getElementById('view-staff-khata').classList.contains('active')) renderStaffKhata();
  }
  return false;
}
function deleteCurrentStaff(){
  if(!editingStaffId) return;
  if(!confirm('Is staff ko delete karoge? Unke collect kiye hue Jama entries khaton mein rahenge, bas "kisne collect kiya" tag hat jayega aur wo seedha shop cash mein count honge. Inki manual collection entries bhi delete ho jayengi.')) return;
  txns.forEach(t=>{ if(t.collectedBy===editingStaffId) t.collectedBy = null; });
  cashEntries.forEach(c=>{ if(c.fromStaffId===editingStaffId) c.fromStaffId = null; });
  staffCollections = staffCollections.filter(c=>c.staffId!==editingStaffId);
  staffSpends = staffSpends.filter(x=>x.staffId!==editingStaffId);
  staff = staff.filter(s=>s.id!==editingStaffId);
  saveTxns(); saveCashEntries(); saveStaffCollections(); saveStaffSpends(); saveStaff();
  closeStaffModal();
  toast('Staff delete ho gaya');
  switchTab('staff');
}

/* ---- Staff WhatsApp ---- */
function openStaffWhatsAppModal(staffId){
  const s = staff.find(x=>x.id===staffId);
  if(!s) return;
  currentStaffWaId = staffId;
  const bal = computeStaffPending(staffId);
  let msg;
  if(bal>0.004){
    msg = `Namaste ${s.name} ji,\n\n*${settings.firmName}*\nAapke paas abhi *${formatCurrency(bal)}* cash baaki hai jo shop mein jama karna hai.\n\nDhanyawad\n- ${settings.ownerName}`;
  } else {
    msg = `Namaste ${s.name} ji,\n\n*${settings.firmName}*\nAapka hisaab abhi clear hai.\n\nDhanyawad\n- ${settings.ownerName}`;
  }
  document.getElementById('staff-wa-message').value = msg;
  document.getElementById('overlay-staff-whatsapp').classList.add('open');
}
function closeStaffWhatsAppModal(){ document.getElementById('overlay-staff-whatsapp').classList.remove('open'); }
function sendStaffWhatsApp(){
  const s = staff.find(x=>x.id===currentStaffWaId);
  if(!s) return;
  const clean = cleanMobile(s.mobile);
  if(clean.length!==12){
    toast('Sahi mobile number nahi hai — staff edit karke check karo');
    return;
  }
  const text = document.getElementById('staff-wa-message').value;
  const url = `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  closeStaffWhatsAppModal();
}

/* ---------------- PDF EXPORT ---------------- */
function formatCurrencyPDF(n){
  n = Math.round((Number(n)||0)*100)/100;
  const opts = { maximumFractionDigits: 2, minimumFractionDigits: (n%1!==0)?2:0 };
  return 'Rs. ' + n.toLocaleString('en-IN', opts);
}
function pdfHeader(doc, title){
  doc.setFont('helvetica','bold');
  doc.setFontSize(16);
  doc.setTextColor(166,36,60);
  doc.text(settings.firmName || 'Nishika Creation', 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(90,79,69);
  doc.setFont('helvetica','normal');
  doc.text(settings.ownerName ? (settings.ownerName + ' - Khata Book') : 'Khata Book', 14, 24);
  doc.setDrawColor(176,141,63);
  doc.setLineWidth(0.6);
  doc.line(14, 28, 196, 28);
  doc.setFontSize(12);
  doc.setTextColor(26,20,16);
  doc.setFont('helvetica','bold');
  doc.text(title, 14, 37);
  doc.setFont('helvetica','normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90,79,69);
  doc.text('Generated: ' + formatDate(todayISO()), 14, 42);
}
function ledgerRowsFor(party){
  let running = Number(party.openingBalance)||0;
  const body = [];
  if(party.openingBalance){
    body.push(['-', 'Opening Balance', '-', '-', formatCurrencyPDF(running)]);
  }
  const titleMap = { sale:'Sale', payment:'Cash Jama', return:'Goods Return' };
  getPartyTxns(party.id).forEach(t=>{
    if(t.type==='sale') running += Number(t.amount); else running -= Number(t.amount);
    const debit = t.type==='sale' ? formatCurrencyPDF(t.amount) : '-';
    const credit = t.type!=='sale' ? formatCurrencyPDF(t.amount) : '-';
    const label = t.note ? `${titleMap[t.type]} - ${t.note}` : titleMap[t.type];
    body.push([formatDate(t.date), label, debit, credit, formatCurrencyPDF(running)]);
  });
  return body;
}
function exportAllPartiesPDF(){
  if(!window.jspdf){ toast('PDF library load nahi hui — internet check karo'); return; }
  if(parties.length===0){ toast('Pehle koi party add karo'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  pdfHeader(doc, 'Khata Report - Sabhi Parties');

  const totalDue = parties.reduce((s,p)=> s + Math.max(0, computeBalance(p.id)), 0);
  doc.setFontSize(9.5);
  doc.setTextColor(26,20,16);
  doc.text(`Total Parties: ${parties.length}      Total Udhaar: ${formatCurrencyPDF(totalDue)}`, 14, 49);

  const sorted = parties.map(p=>({p, bal:computeBalance(p.id)})).sort((a,b)=>b.bal-a.bal);
  const summaryRows = sorted.map(({p,bal})=>[p.name, p.mobile||'-', balanceTag(bal), formatCurrencyPDF(Math.abs(bal))]);

  doc.autoTable({
    startY: 55,
    head: [['Party','Mobile','Status','Balance']],
    body: summaryRows,
    theme: 'grid',
    headStyles: { fillColor:[166,36,60], textColor:255, fontStyle:'bold' },
    styles: { fontSize:9, cellPadding:3 },
    columnStyles: { 3: { halign:'right' } }
  });

  let y = doc.lastAutoTable.finalY + 12;
  sorted.forEach(({p}) => {
    const body = ledgerRowsFor(p);
    if(body.length===0) return;
    if(y > 255){ doc.addPage(); y = 20; }
    doc.setFontSize(11);
    doc.setFont('helvetica','bold');
    doc.setTextColor(166,36,60);
    doc.text(p.name + (p.mobile? ' (' + p.mobile + ')' : ''), 14, y);
    y += 5;
    doc.autoTable({
      startY: y,
      head: [['Date','Details','Debit','Credit','Balance']],
      body,
      theme: 'striped',
      headStyles: { fillColor:[176,141,63], textColor:255, fontSize:8 },
      styles: { fontSize:8, cellPadding:2.5 },
      columnStyles: { 2:{halign:'right'}, 3:{halign:'right'}, 4:{halign:'right'} },
      margin: { left:14, right:14 }
    });
    y = doc.lastAutoTable.finalY + 12;
  });

  doc.save(`nishika-khata-report-${todayISO()}.pdf`);
  toast('PDF ban gaya ✓');
}
function exportPartyPDF(partyId){
  if(!window.jspdf){ toast('PDF library load nahi hui — internet check karo'); return; }
  const party = parties.find(p=>p.id===partyId);
  if(!party) return;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  pdfHeader(doc, 'Khata Statement');

  const bal = computeBalance(party.id);
  doc.setFontSize(12.5);
  doc.setFont('helvetica','bold');
  doc.setTextColor(26,20,16);
  doc.text(party.name, 14, 52);
  doc.setFont('helvetica','normal');
  doc.setFontSize(9);
  doc.setTextColor(90,79,69);
  if(party.mobile) doc.text('Mobile: ' + party.mobile, 14, 58);
  doc.setFontSize(11.5);
  doc.setFont('helvetica','bold');
  const c = bal>0.004 ? [166,36,60] : (bal<-0.004 ? [31,122,77] : [90,79,69]);
  doc.setTextColor(c[0],c[1],c[2]);
  doc.text(`${balanceTag(bal)}: ${formatCurrencyPDF(Math.abs(bal))}`, 14, 66);

  doc.autoTable({
    startY: 74,
    head: [['Date','Details','Debit','Credit','Balance']],
    body: ledgerRowsFor(party),
    theme: 'grid',
    headStyles: { fillColor:[166,36,60], textColor:255 },
    styles: { fontSize:9, cellPadding:3 },
    columnStyles: { 2:{halign:'right'}, 3:{halign:'right'}, 4:{halign:'right'} }
  });

  doc.save(`${party.name.replace(/[^a-z0-9]+/gi,'-')}-khata-${todayISO()}.pdf`);
  toast('PDF ban gaya ✓');
}

/* ---------------- SETTINGS ---------------- */
function renderSettingsView(){
  document.getElementById('set-firm-name').value = settings.firmName;
  document.getElementById('set-owner-name').value = settings.ownerName;
}
function saveSettingsLive(){
  settings.firmName = document.getElementById('set-firm-name').value.trim() || 'Nishika Creation';
  settings.ownerName = document.getElementById('set-owner-name').value.trim() || '';
  saveSettings();
  updateHeaderBranding();
}
function updateHeaderBranding(){
  document.getElementById('hdr-firm-name').textContent = settings.firmName;
  document.getElementById('hdr-firm-sub').textContent = settings.ownerName ? settings.ownerName + ' · Khata Book' : 'Khata Book';
}

/* ---------------- EXPORT / IMPORT ---------------- */
function exportData(){
  const data = { exportedAt: new Date().toISOString(), parties, txns, cashEntries, rokadAnchor, staff, staffCollections, staffSpends, settings };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = todayISO();
  a.href = url; a.download = `nishika-khata-backup-${stamp}.json`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast('Export ho gaya ✓');
}
function importData(file){
  if(!file) return;
  const reader = new FileReader();
  reader.onload = function(e){
    try{
      const data = JSON.parse(e.target.result);
      if(!Array.isArray(data.parties) || !Array.isArray(data.txns)){
        toast('Yeh file sahi format mein nahi hai');
        return;
      }
      if(!confirm('Yeh purana sara data replace kar dega (parties, entries, settings). Continue karein?')) return;
      parties = data.parties;
      txns = data.txns;
      cashEntries = Array.isArray(data.cashEntries) ? data.cashEntries : [];
      rokadAnchor = data.rokadAnchor || null;
      staff = Array.isArray(data.staff) ? data.staff : [];
      staffCollections = Array.isArray(data.staffCollections) ? data.staffCollections : [];
      staffSpends = Array.isArray(data.staffSpends) ? data.staffSpends : [];
      if(data.settings) settings = Object.assign(settings, data.settings);
      saveParties(); saveTxns(); saveCashEntries(); saveRokadAnchor(); saveStaff(); saveStaffCollections(); saveStaffSpends(); saveSettings();
      updateHeaderBranding();
      switchTab('home');
      toast('Import ho gaya ✓');
    }catch(err){
      toast('File padhne mein error aayi');
    }
    document.getElementById('import-file').value = '';
  };
  reader.readAsText(file);
}
function confirmResetAll(){
  if(!confirm('Sari parties, staff aur entries hamesha ke liye delete ho jayengi. Pakka karna hai?')) return;
  if(!confirm('Ek baar aur confirm karo — yeh wapas nahi ho sakta.')) return;
  parties = []; txns = []; cashEntries = []; rokadAnchor = null; staff = []; staffCollections = []; staffSpends = [];
  saveParties(); saveTxns(); saveCashEntries(); saveRokadAnchor(); saveStaff(); saveStaffCollections(); saveStaffSpends();
  toast('Sara data delete ho gaya');
  switchTab('home');
}

/* ---------------- init ---------------- */
function init(){
  loadAll();
  updateHeaderBranding();
  document.getElementById('tf-date').value = todayISO();
  switchTab('home');

  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('service-worker.js').catch(()=>{});
  }
}
document.addEventListener('DOMContentLoaded', init);
