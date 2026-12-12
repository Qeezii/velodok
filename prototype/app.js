/* ВелоРядом — прототип ДЗ №2. Данные тестовые, ИИ-агент — заглушка. */
'use strict';

const DATA_URL = 'data.json';
const LEADS_KEY = 'velo_leads_v1';
const AGENT_KEY = 'velo_agent_result_v1';

let data = null;
let initialServices = null;
const state = {
  q: '',
  chips: new Set(),
  district: 'all',
  agentRun: false,
  agentLog: [],
};

const app = document.getElementById('app');

/* ---------- utils ---------- */

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const daysBetween = (iso, todayIso) =>
  Math.round((new Date(todayIso + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);

const plural = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
};

const openLabel = (s) =>
  s.openUntil === 'круглосуточно' ? 'круглосуточно' : `до ${s.openUntil}`;

const freshness = (iso) => {
  const d = daysBetween(iso, data.product.demoDate);
  if (d <= 0) return { label: 'сегодня', fresh: true, days: 0 };
  if (d === 1) return { label: 'вчера', fresh: true, days: 1 };
  return { label: `${d} дн. назад`, fresh: false, days: d };
};

const byId = (id) => data.services.find((s) => s.id === id);

const money = (n) => n.toLocaleString('ru-RU') + ' ₽';

function loadLeads() {
  try {
    return JSON.parse(localStorage.getItem(LEADS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLead(lead) {
  const leads = loadLeads();
  leads.unshift(lead);
  localStorage.setItem(LEADS_KEY, JSON.stringify(leads.slice(0, 50)));
}

function savedFilters() {
  try {
    const raw = sessionStorage.getItem('velo_filters');
    if (!raw) return;
    const f = JSON.parse(raw);
    state.q = f.q || '';
    state.district = f.district || 'all';
    state.chips = new Set(f.chips || []);
  } catch { /* ignore */ }
}

function persistFilters() {
  try {
    sessionStorage.setItem('velo_filters', JSON.stringify({
      q: state.q,
      district: state.district,
      chips: [...state.chips],
    }));
  } catch { /* ignore */ }
}

/* ---------- filtering ---------- */

const CHIPS = [
  { key: 'emoped', label: 'Э-мопеды' },
  { key: 'scooter', label: 'Скутеры' },
  { key: 'evelo', label: 'Э-вело' },
  { key: 'urgent', label: 'Срочно' },
  { key: 'today', label: 'Можно сегодня' },
  { key: 'rental', label: 'Прокат / подмена' },
];

const CHIP_MATCH = {
  emoped: (s) => s.tags.includes('э-мопеды'),
  scooter: (s) => s.tags.includes('скутеры'),
  evelo: (s) => s.tags.includes('э-вело'),
  urgent: (s) => s.urgent === true,
  today: (s) => s.tags.includes('сегодня') || s.openUntil === 'круглосуточно',
  rental: (s) => s.kind === 'rental',
};

function matches(s) {
  if (state.district !== 'all' && s.district !== state.district) return false;
  for (const chip of state.chips) {
    if (!CHIP_MATCH[chip]?.(s)) return false;
  }
  const q = state.q.trim().toLowerCase();
  if (!q) return true;
  const hay = [s.name, s.description, s.kindLabel, s.district, ...s.tags, ...s.special]
    .join(' ').toLowerCase();
  const tokens = q.split(/\s+/).filter((t) => t.length >= 4);
  if (!tokens.length) return hay.includes(q);
  return tokens.some((t) => hay.includes(t));
}

/* ---------- shared markup ---------- */

function verifiedBadge(s) {
  const f = freshness(s.lastChecked);
  return f.fresh
    ? `<span class="badge verified">Проверено агентом ${f.label}</span>`
    : `<span class="badge warn">Проверено ${f.label}</span>`;
}

function card(s) {
  const f = freshness(s.lastChecked);
  return `
    <a class="card" href="#/service/${esc(s.id)}">
      <div class="card-head">
        <div>
          <h3>${esc(s.name)}</h3>
          <div class="card-meta">${esc(s.kindLabel)} · ${esc(s.district)} · ${s.distanceKm} км · ${openLabel(s)}</div>
        </div>
        <div class="rating">${s.rating} <span>(${s.reviewsCount})</span></div>
      </div>
      <div class="badges">
        ${verifiedBadge(s)}
        ${s.needsManual ? '<span class="badge warn">Требует менеджера</span>' : ''}
        ${s.urgent ? '<span class="badge urgent">Срочно</span>' : ''}
        ${s.kind === 'rental' ? '<span class="badge rental">Прокат</span>' : ''}
        ${s.special.slice(0, 2).map((x) => `<span class="badge">${esc(x)}</span>`).join('')}
      </div>
      <div class="card-bottom">
        <div class="price">${money(s.priceFrom)} <small>${s.kind === 'rental' ? 'за день' : 'от'}</small></div>
        <div class="card-cta">${f.fresh ? 'Оставить заявку →' : 'Проверить и связаться →'}</div>
      </div>
    </a>`;
}

/* ---------- views ---------- */

function viewSearch() {
  const results = data.services.filter(matches);
  const chips = CHIPS.map((c) => `
    <button class="chip ${state.chips.has(c.key) ? 'active' : ''}" data-chip="${c.key}" aria-pressed="${state.chips.has(c.key)}">${c.label}</button>
  `).join('');

  const districtOptions = ['all', ...data.districts].map((d) => `
    <option value="${esc(d)}" ${state.district === d ? 'selected' : ''}>${d === 'all' ? 'Все районы' : esc(d)}</option>
  `).join('');

  const updatedToday = data.services.filter((s) => freshness(s.lastChecked).fresh).length;

  return `
    <section class="hero">
      <h1>Ремонт или прокат — рядом и сегодня</h1>
      <p>Найдите сервис, который берёт вашу технику: велосипед, э-вело, э-мопед или курьерский скутер. Цены и график проверены агентом.</p>
      <form class="search-form" id="search-form">
        <input id="search-input" type="search" placeholder="Например: э-мопед не заводится" value="${esc(state.q)}" autocomplete="off" aria-label="Что случилось с техникой или что нужно найти">
        <button type="submit">Найти</button>
      </form>
      <div class="quick">
        <button type="button" data-preset="urgent">Э-мопед срочно</button>
        <button type="button" data-preset="rental">Подменный велосипед</button>
        <button type="button" data-preset="today">Можно сегодня</button>
      </div>
    </section>

    <div class="filters">
      ${chips}
      <label class="sr-only" for="district">Район</label>
      <select id="district">${districtOptions}</select>
    </div>

    <p class="result-count">Найдено ${results.length} из ${data.services.length}. Агент проверил ${updatedToday} ${plural(updatedToday, 'карточку', 'карточки', 'карточек')} сегодня — <a href="#/agent" style="color:var(--accent-ink)">пульт агента</a>.</p>

    <div class="cards">
      ${results.length ? results.map(card).join('') : `
        <div class="empty">
          <p>По этим условиям ничего не нашлось.</p>
          <p>Сбросьте фильтры или загляните в пульт агента: там видно, какие карточки ждут проверки.</p>
        </div>`}
    </div>

    <section class="compare">
      <h2>${esc(data.comparison.title)}</h2>
      <p class="muted">${esc(data.comparison.note)}</p>
      <table>
        <thead><tr><th>Критерий</th><th>ВелоРядом</th><th>Карты</th></tr></thead>
        <tbody>
          ${data.comparison.rows.map((r) => `
            <tr><td>${esc(r.criterion)}</td><td class="good">${esc(r.ours)}</td><td class="bad">${esc(r.maps)}</td></tr>
          `).join('')}
        </tbody>
      </table>
    </section>
  `;
}

function viewService(id) {
  const s = byId(id);
  if (!s) return viewNotFound('Сервис не найден');

  const f = freshness(s.lastChecked);
  const verified = f.fresh
    ? `<span class="badge verified">Проверено агентом ${f.label}</span>`
    : `<span class="badge warn">Проверено ${f.label} — уточните цены</span>`;

  return `
    <a class="back" href="#/">← К результатам поиска</a>
    <article class="detail">
      <div class="card-head">
        <div>
          <h1>${esc(s.name)}</h1>
          <div class="card-meta">${esc(s.kindLabel)} · ${esc(s.district)}, ${esc(s.address)} · ${s.distanceKm} км · ${openLabel(s)}</div>
        </div>
        <div class="rating">${s.rating} <span>(${s.reviewsCount} отзывов)</span></div>
      </div>

      <div class="badges">
        ${verified}
        ${s.needsManual ? '<span class="badge warn">Требует менеджера</span>' : ''}
        ${s.urgent ? '<span class="badge urgent">Срочно</span>' : ''}
        ${s.openUntil === 'круглосуточно' ? '<span class="badge">Круглосуточно</span>' : `<span class="badge">Работает до ${esc(s.openUntil)}</span>`}
        ${s.tags.slice(0, 3).map((t) => `<span class="badge">${esc(t)}</span>`).join('')}
      </div>

      <p class="lead">${esc(s.description)}</p>
      <p class="muted" style="font-size:13px">${esc(s.statusNote)}. Телефон для связи: ${esc(s.phone)} (тестовый).</p>

      <div class="grid-2">
        <div>
          <h2 class="section-title">Цены</h2>
          <ul class="price-list">
            ${s.prices.map((p) => `
              <li><span>${esc(p.name)}${p.note ? `<span class="note">${esc(p.note)}</span>` : ''}</span><span class="amount">${money(p.price)}</span></li>
            `).join('')}
          </ul>

          <h2 class="section-title" style="margin-top:24px">Отзывы</h2>
          <ul class="reviews">
            ${s.reviews.map((r) => `
              <li>
                <div class="review-head"><b>${esc(r.author)}</b><span>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span></div>
                <p>${esc(r.text)}</p>
              </li>
            `).join('')}
          </ul>
        </div>

        <aside>
          <div class="side-box">
            <h4>Что дальше</h4>
            <ul>
              <li>Заявка уходит сервису с пометкой «курьер, срочно».</li>
              <li>Сервис перезвонит и подтвердит цену.</li>
              <li>Вам начисляется промокод 10% на первый ремонт.</li>
            </ul>
          </div>
          <div class="side-box">
            <h4>Платформа бесплатна</h4>
            <ul><li>Пользователь не платит за подбор и заявку.</li></ul>
          </div>
        </aside>
      </div>

      <div class="cta-row">
        <a class="btn btn-primary" href="#/lead/${esc(s.id)}">Оставить заявку</a>
        <a class="btn btn-ghost" href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">Позвонить</a>
      </div>
    </article>`;
}

function viewLead(id) {
  const s = byId(id);
  if (!s) return viewNotFound('Сервис не найден');

  return `
    <a class="back" href="#/service/${esc(s.id)}">← К сервису</a>
    <section class="panel">
      <h1>Заявка в «${esc(s.name)}»</h1>
      <p class="sub">В рабочей версии сервис перезвонит и подтвердит цену. Заявка бесплатная, номер не уходит наружу — это прототип.</p>

      <div class="summary">
        <b>${esc(s.name)}</b>
        <span>${esc(s.district)} · ${s.distanceKm} км · ${money(s.priceFrom)} ${s.kind === 'rental' ? 'за день' : 'от'}</span>
      </div>

      <form id="lead-form" novalidate>
        <div class="field">
          <label for="lead-name">Как вас зовут</label>
          <input id="lead-name" name="name" placeholder="Игорь" autocomplete="name" aria-describedby="lead-error">
        </div>
        <div class="field">
          <label for="lead-phone">Телефон</label>
          <input id="lead-phone" name="phone" type="tel" placeholder="+7 (900) 123-45-67" autocomplete="tel" aria-describedby="lead-error">
          <div class="hint">Тестовые данные: номер никуда не отправляется.</div>
        </div>
        <div class="field">
          <label for="lead-time">Когда удобно</label>
          <select id="lead-time" name="time">
            <option>Как можно скорее</option>
            <option>Сегодня до 15:00</option>
            <option>Сегодня до 18:00</option>
            <option>Завтра утром</option>
          </select>
        </div>
        <div class="form-error" id="lead-error" role="alert"></div>
        <button class="btn btn-primary" type="submit" style="width:100%">Отправить заявку</button>
      </form>
    </section>`;
}

function leadSuccess(leadId) {
  const leads = loadLeads();
  const lead = leads.find((l) => l.id === leadId) || leads[0];
  if (!lead) return viewNotFound('Заявка не найдена');

  return `
    <section class="panel success">
      <div class="check">✓</div>
      <h1>Заявка ${esc(lead.id)} создана</h1>
      <p>«${esc(lead.serviceName)}» — ${esc(lead.slot)}. Номер для связи: ${esc(lead.phone)}.</p>
      <p>В рабочей версии сервис получит заявку и перезвонит в течение 15 минут. Сейчас это заглушка: заявка сохранена только в браузере и никуда не уходит.</p>
      <p>Промокод на первый ремонт:</p>
      <div class="promo">${esc(lead.promo)}</div>
      <p class="muted" style="font-size:13px">В рабочей версии заявка уйдёт сервису в мессенджер и менеджеру платформы.</p>
      <div class="cta-row" style="justify-content:center">
        <a class="btn btn-primary" href="#/">Вернуться к поиску</a>
        <a class="btn btn-ghost" href="#/agent">Посмотреть заявку в пульте агента</a>
      </div>
    </section>`;
}

function viewAgent() {
  const leads = loadLeads();
  const checked = data.services.filter((s) => freshness(s.lastChecked).fresh).length;
  const manual = data.services.filter((s) => s.needsManual).length;

  const rows = data.services.map((s) => {
    const f = freshness(s.lastChecked);
    return `
      <tr>
        <td data-label="Сервис"><b>${esc(s.name)}</b><br><span class="muted">${esc(s.district)} · ${s.distanceKm} км</span></td>
        <td data-label="Свежесть"><span class="${f.fresh ? 'fresh' : 'stale'}">${f.label}</span></td>
        <td data-label="Статус">${esc(s.statusNote)}</td>
      </tr>`;
  }).join('');

  return `
    <div class="agent-head">
      <div>
        <h1>Пульт ИИ-агента <span class="badge warn" style="vertical-align:middle">заглушка</span></h1>
        <p>Агент каждый день собирает карточки сервисов и проката из открытых источников: сайты, 2ГИС, Telegram-каналы. Сверяет цены и график, помечает устаревшее. В прототипе прогон имитируется.</p>
      </div>
      <a class="btn btn-ghost" href="#/">← В каталог</a>
    </div>

    <div class="metrics">
      <div class="metric"><b>${data.services.length}</b><span>карточек в базе</span></div>
      <div class="metric"><b>${checked}</b><span>проверено сегодня</span></div>
      <div class="metric"><b>${leads.length}</b><span>${plural(leads.length, 'заявка', 'заявки', 'заявок')} с прототипа</span></div>
    </div>

    <div class="agent-actions">
      <button class="btn btn-primary" id="run-agent" ${state.agentRun ? 'disabled' : ''}>${state.agentRun ? 'Агент работает…' : 'Запустить прогон'}</button>
      <button class="btn btn-ghost" id="reset-agent" ${state.agentRun ? 'disabled' : ''}>Сбросить прогон</button>
      <span class="muted" style="font-size:13px">Следующий плановый прогон — 03:00. Ориентир стоимости: 40 ₽ на город.</span>
      ${manual ? `<span class="badge warn">${manual} ${plural(manual, 'карточка ждёт', 'карточки ждут', 'карточек ждут')} менеджера</span>` : ''}
    </div>

    <div class="log" id="agent-log">${state.agentLog.length ? state.agentLog.join('\n') : 'Лог прогона появится здесь.'}</div>

    <div class="agent-table-wrap">
      <table class="agent-table">
        <thead><tr><th>Сервис</th><th>Свежесть</th><th>Статус</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <section class="leads">
      <h2>Заявки с прототипа <span class="muted" style="font-weight:400;font-size:13px">(это и есть лиды для сервиса)</span></h2>
      <p class="muted" style="font-size:13px;margin:0 0 10px">Сервис платит подписку за размещение и лиды, пользователь — ничего. Здесь видно, за что именно платит сервис.</p>
      ${leads.length ? `<ul>${leads.map((l) => `
        <li>
          <b>${esc(l.id)}</b> · ${esc(l.serviceName)} — ${esc(l.name || 'без имени')}, ${esc(l.phone)}
          <div class="lead-meta">${esc(l.slot)} · промокод ${esc(l.promo)} · ${new Date(l.createdAt).toLocaleString('ru-RU')}</div>
        </li>`).join('')}</ul>`
      : '<p class="muted">Пока нет. Оформите заявку из каталога — она появится здесь.</p>'}
    </section>`;
}

function viewNotFound(msg) {
  return `
    <section class="panel">
      <h1>${esc(msg)}</h1>
      <p class="sub">Проверьте ссылку или вернитесь в каталог.</p>
      <a class="btn btn-primary" href="#/">В каталог</a>
    </section>`;
}

/* ---------- actions ---------- */

function saveAgentResult() {
  try {
    sessionStorage.setItem(AGENT_KEY, JSON.stringify({
      log: state.agentLog,
      services: data.services.map((s) => ({
        id: s.id,
        lastChecked: s.lastChecked,
        statusNote: s.statusNote,
        needsManual: !!s.needsManual,
      })),
    }));
  } catch { /* ignore */ }
}

function restoreAgentResult() {
  try {
    const raw = sessionStorage.getItem(AGENT_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    for (const item of saved.services || []) {
      const s = byId(item.id);
      if (!s) continue;
      s.lastChecked = item.lastChecked;
      s.statusNote = item.statusNote;
      s.needsManual = !!item.needsManual;
    }
    if (Array.isArray(saved.log)) state.agentLog = saved.log;
  } catch { /* ignore */ }
}

function resetAgent() {
  if (!initialServices) return;
  data.services = structuredClone(initialServices);
  state.agentLog = [];
  try { sessionStorage.removeItem(AGENT_KEY); } catch { /* ignore */ }
  render();
}

function runAgent() {
  if (state.agentRun) return;
  state.agentRun = true;
  state.agentLog = [];
  render();

  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const steps = [
    [`${time} Запуск агента: 5 карточек, 4 источника`, ''],
    ['Поиск: сайты сервисов, 2ГИС, Telegram-каналы…', ''],
    ['МопедДок — цены совпали, график обновлён', 'ok'],
    ['ЭлектроСервис Юг — цены совпали', 'ok'],
    ['ВелоМастер — очередь подтверждена: 2 дня, цены сверены', 'ok'],
    ['ВелоШеринг — тарифы и наличие совпали', 'ok'],
    ['КурьерСервис 24 — цены не найдены, карточка помечена «требует менеджера»', 'warn'],
    ['Готово: обновлено 4 из 5, 1 на ручную проверку. Оценка прогона: 40 ₽', 'ok'],
  ];

  let i = 0;
  const logEl = () => document.getElementById('agent-log');

  const tick = () => {
    if (i >= steps.length) {
      data.services.forEach((s) => {
        if (s.id === 'courier-24') {
          s.statusNote = 'Цены на сайте не найдены — передано менеджеру';
          s.needsManual = true;
        } else {
          s.lastChecked = data.product.demoDate;
          s.statusNote = s.kind === 'rental'
            ? 'Наличие и тарифы сверены с сайтом проката'
            : 'Цены и график сверены с сайтом сервиса';
          s.needsManual = false;
        }
      });
      state.agentRun = false;
      state.agentLog.push('Карточки обновлены. Вернитесь в каталог — бейджи «проверено сегодня» уже там.');
      saveAgentResult();
      render();
      return;
    }
    const [text, cls] = steps[i++];
    state.agentLog.push(cls ? `<span class="${cls}">${esc(text)}</span>` : esc(text));
    const el = logEl();
    if (el) el.innerHTML = state.agentLog.join('\n');
    setTimeout(tick, 520);
  };

  setTimeout(tick, 300);
}

function bindSearch() {
  const form = document.getElementById('search-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.q = document.getElementById('search-input').value;
    persistFilters();
    render();
  });

  document.getElementById('search-input')?.addEventListener('input', (e) => {
    state.q = e.target.value;
  });

  document.querySelectorAll('[data-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.chip;
      if (state.chips.has(key)) state.chips.delete(key);
      else state.chips.add(key);
      persistFilters();
      render();
    });
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      state.chips = new Set([p]);
      state.q = p === 'urgent' ? 'э-мопед' : p === 'rental' ? 'прокат' : '';
      persistFilters();
      render();
    });
  });

  const district = document.getElementById('district');
  district?.addEventListener('change', (e) => {
    state.district = e.target.value;
    persistFilters();
    render();
  });
}

function bindLead(id) {
  const form = document.getElementById('lead-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nameInput = form.querySelector('#lead-name');
    const phoneInput = form.querySelector('#lead-phone');
    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    const slot = form.querySelector('#lead-time').value;
    const errEl = document.getElementById('lead-error');
    const digits = phone.replace(/\D/g, '');

    nameInput.classList.remove('invalid');
    phoneInput.classList.remove('invalid');
    nameInput.removeAttribute('aria-invalid');
    phoneInput.removeAttribute('aria-invalid');

    let err = '';
    let badInput = null;
    if (name.length < 2) {
      err = 'Укажите имя.';
      badInput = nameInput;
    } else if (digits.length < 10) {
      err = 'Проверьте телефон: нужно не меньше 10 цифр.';
      badInput = phoneInput;
    }

    if (err) {
      errEl.textContent = err;
      errEl.classList.add('show');
      badInput.classList.add('invalid');
      badInput.setAttribute('aria-invalid', 'true');
      badInput.focus();
      return;
    }

    errEl.textContent = '';
    errEl.classList.remove('show');
    const s = byId(id);
    const lead = {
      id: 'VR-' + Date.now().toString().slice(-6),
      serviceId: s.id,
      serviceName: s.name,
      name,
      phone,
      slot,
      promo: 'КУРЬЕР10',
      createdAt: new Date().toISOString(),
    };
    saveLead(lead);
    location.hash = '#/success/' + lead.id;
  });
}

function bindAgent() {
  document.getElementById('run-agent')?.addEventListener('click', runAgent);
  document.getElementById('reset-agent')?.addEventListener('click', resetAgent);
}

/* ---------- router ---------- */

function render() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const parts = hash.split('/').filter(Boolean);

  let html = '';
  if (!parts.length) {
    html = viewSearch();
  } else if (parts[0] === 'service' && parts[1]) {
    html = viewService(parts[1]);
  } else if (parts[0] === 'lead' && parts[1]) {
    html = viewLead(parts[1]);
  } else if (parts[0] === 'success' && parts[1]) {
    html = leadSuccess(parts[1]);
  } else if (parts[0] === 'agent') {
    html = viewAgent();
  } else {
    html = viewNotFound('Страница не найдена');
  }

  app.innerHTML = html;

  if (!parts.length) bindSearch();
  if (parts[0] === 'lead') bindLead(parts[1]);
  if (parts[0] === 'agent') bindAgent();

  window.scrollTo(0, 0);
}

/* ---------- init ---------- */

async function init() {
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    data = await res.json();
  } catch (err) {
    app.innerHTML = `
      <section class="panel">
        <h1>Не удалось загрузить данные</h1>
        <p class="sub">Откройте прототип через локальный сервер:</p>
        <pre style="background:#0f172a;color:#cbd5e1;padding:14px;border-radius:10px">python -m http.server 8080 -d prototype</pre>
        <p class="sub">и перейдите на <b>http://localhost:8080</b>. Ошибка: ${esc(err.message)}</p>
      </section>`;
    return;
  }

  savedFilters();
  initialServices = structuredClone(data.services);
  restoreAgentResult();
  window.addEventListener('hashchange', render);
  render();
}

init();
