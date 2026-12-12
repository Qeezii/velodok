/* ВелоРядом — прототип ДЗ №2. Данные тестовые, агент — заглушка. */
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

const plural = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
};

const pad = (n) => String(n).padStart(2, '0');

const daysBetween = (iso, todayIso) =>
  Math.round((new Date(todayIso + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);

const freshness = (iso) => {
  const d = daysBetween(iso, data.product.demoDate);
  const short = `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  if (d <= 0) return { label: 'сегодня', fresh: true, days: 0, short };
  if (d === 1) return { label: 'вчера', fresh: true, days: 1, short };
  return { label: `${d} дн. назад`, fresh: false, days: d, short };
};

const openLabel = (s) =>
  s.openUntil === 'круглосуточно' ? 'круглосуточно' : `до ${s.openUntil}`;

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
  { key: 'today', label: 'Сегодня' },
  { key: 'rental', label: 'Прокат' },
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

const CHECK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6.5 4.5 9.5 10.5 2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const ARROW = '<span aria-hidden="true">→</span>';

function stamp(s) {
  if (s.needsManual) return '<span class="stamp stamp-warn">Требует менеджера</span>';
  const f = freshness(s.lastChecked);
  if (f.fresh) return `<span class="stamp stamp-ok">${CHECK} Проверено ${f.short}</span>`;
  return `<span class="stamp stamp-warn">Проверено ${f.label}</span>`;
}

function stateTags(s) {
  const out = [];
  if (s.urgent) out.push('<span class="tag tag-hot">Срочно</span>');
  if (s.kind === 'rental') out.push('<span class="tag tag-rental">Прокат</span>');
  s.special.slice(0, 2).forEach((x) => out.push(`<span class="tag">${esc(x)}</span>`));
  return out.join('');
}

function row(s, i) {
  return `
    <a class="row" href="#/service/${esc(s.id)}">
      <span class="row-index">${pad(i + 1)}</span>
      <div class="row-main">
        <div class="row-title">
          <h3>${esc(s.name)}</h3>
          <span class="row-kind">${esc(s.kindLabel)}</span>
        </div>
        <p class="row-desc">${esc(s.description)}</p>
        <div class="row-tags">
          ${stamp(s)}
          ${stateTags(s)}
        </div>
      </div>
      <div class="row-meta">
        <span>${s.distanceKm} км · ${esc(s.district)}</span>
        <span>${openLabel(s)}</span>
        <span>${s.rating} / 5 · ${s.reviewsCount} ${plural(s.reviewsCount, 'отзыв', 'отзыва', 'отзывов')}</span>
      </div>
      <div class="row-price">
        <span class="row-from">${s.kind === 'rental' ? 'день' : 'от'}</span>
        <b>${money(s.priceFrom)}</b>
      </div>
      <span class="row-arrow" aria-hidden="true">↗</span>
    </a>`;
}

/* ---------- views ---------- */

function viewSearch() {
  const results = data.services.filter(matches);
  const checked = data.services.filter((s) => freshness(s.lastChecked).fresh).length;
  const manual = data.services.filter((s) => s.needsManual).length;
  const total = data.services.length;

  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const demo = data.product.demoDate.split('-').map(Number);
  const dayNum = String(demo[2]);
  const monthName = MONTHS[demo[1] - 1];

  const chips = CHIPS.map((c) => `
    <button class="chip ${state.chips.has(c.key) ? 'is-on' : ''}" data-chip="${c.key}" aria-pressed="${state.chips.has(c.key)}">${c.label}</button>
  `).join('');

  const districtOptions = ['all', ...data.districts].map((d) => `
    <option value="${esc(d)}" ${state.district === d ? 'selected' : ''}>${d === 'all' ? 'Все районы' : esc(d)}</option>
  `).join('');

  return `
    <section class="hero">
      <div class="hero-copy">
        <p class="kicker"><i></i>Ремонт · прокат · курьерская техника</p>
        <h1>Техника встала.<br><em>Рядом есть, кто починит.</em></h1>
        <p class="hero-lede">Мастерские, прокаты и выездные бригады, которые берут именно вашу технику. Цены и график проверяет агент — обзванивать вслепую не нужно.</p>

        <form class="search" id="search-form">
          <label class="search-label" for="search-input">Что случилось?</label>
          <div class="search-row">
            <input id="search-input" type="search" placeholder="Э-мопед не заводится" value="${esc(state.q)}" autocomplete="off" aria-label="Что случилось с техникой или что нужно найти">
            <button type="submit"><span>Найти</span>${ARROW}</button>
          </div>
        </form>

        <div class="presets">
          <span class="presets-label">Частые запросы</span>
          <button type="button" data-preset="urgent">Э-мопед срочно</button>
          <button type="button" data-preset="rental">Подменный велосипед</button>
          <button type="button" data-preset="today">Можно сегодня</button>
        </div>
      </div>

      <aside class="day-panel">
        <div class="day-head"><span>Сводка дня</span><span class="day-live"><i></i>агент</span></div>
        <p class="day-date">${dayNum}<span>${monthName}</span></p>
        <dl class="day-list">
          <div><dt>Проверено карточек</dt><dd>${pad(checked)} / ${pad(total)}</dd></div>
          <div><dt>Ждут менеджера</dt><dd>${pad(manual)}</dd></div>
          <div><dt>Следующий прогон</dt><dd>03:00</dd></div>
          <div><dt>Стоимость прогона</dt><dd>≈ 40 ₽</dd></div>
        </dl>
        <a class="day-link" href="#/agent">Открыть пульт агента ${ARROW}</a>
      </aside>
    </section>

    <section class="results">
      <div class="results-head">
        <h2>Выдача <span class="results-count">${pad(results.length)}</span> / ${pad(total)}</h2>
        <p class="results-note">Сегодня агент проверил ${checked} ${plural(checked, 'карточку', 'карточки', 'карточек')}. Устаревшие помечены.</p>
      </div>

      <div class="filters">
        <div class="chips">${chips}</div>
        <label class="sr-only" for="district">Район</label>
        <div class="select-wrap">
          <select id="district">${districtOptions}</select>
        </div>
      </div>

      <div class="list">
        ${results.length ? results.map(row).join('') : `
          <div class="empty">
            <span class="empty-index">00</span>
            <div>
              <h3>По этим условиям ничего не нашлось</h3>
              <p>Сбросьте фильтры или загляните в пульт агента: там видно, какие карточки ещё не проверены.</p>
            </div>
          </div>`}
      </div>
    </section>

    <section class="compare">
      <header class="compare-head">
        <p class="kicker"><i></i>Гипотеза</p>
        <h2>Почему не просто карты</h2>
        <p class="compare-note">${esc(data.comparison.note)}</p>
      </header>
      <table class="compare-table">
        <thead><tr><th>Критерий</th><th>ВелоРядом</th><th>Карты</th></tr></thead>
        <tbody>
          ${data.comparison.rows.map((r) => `
            <tr>
              <td>${esc(r.criterion)}</td>
              <td class="yes"><span class="yes-mark">${CHECK}</span>${esc(r.ours)}</td>
              <td class="no">${esc(r.maps)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </section>`;
}

function viewService(id) {
  const s = byId(id);
  if (!s) return viewNotFound('Сервис не найден');

  const f = freshness(s.lastChecked);
  const verified = s.needsManual
    ? '<span class="stamp stamp-warn">Требует менеджера</span>'
    : f.fresh
      ? `<span class="stamp stamp-ok">${CHECK} Проверено ${f.short}</span>`
      : `<span class="stamp stamp-warn">Проверено ${f.label} — уточните цены</span>`;

  return `
    <a class="back" href="#/">← К выдаче</a>
    <article class="detail">
      <header class="detail-head">
        <p class="kicker"><i></i>${esc(s.kindLabel)} · ${esc(s.district)} район</p>
        <h1>${esc(s.name)}</h1>
        <div class="detail-meta">
          ${verified}
          <span>${s.distanceKm} км</span>
          <span>${openLabel(s)}</span>
          <span>${s.rating} / 5 · ${s.reviewsCount} ${plural(s.reviewsCount, 'отзыв', 'отзыва', 'отзывов')}</span>
        </div>
      </header>

      <div class="detail-grid">
        <div class="detail-body">
          <p class="detail-lead">${esc(s.description)}</p>

          <h2 class="section-label"><i></i>Цены</h2>
          <ul class="price-list">
            ${s.prices.map((p) => `
              <li>
                <span class="price-name">${esc(p.name)}${p.note ? `<small>${esc(p.note)}</small>` : ''}</span>
                <span class="price-dots" aria-hidden="true"></span>
                <span class="price-amount">${money(p.price)}</span>
              </li>
            `).join('')}
          </ul>

          <h2 class="section-label"><i></i>Отзывы</h2>
          <ul class="reviews">
            ${s.reviews.map((r) => {
              const initials = r.author.split(/\s+/).map((w) => w.replace(/[«»]/g, '')[0]).slice(0, 2).join('');
              return `
                <li>
                  <span class="review-mark">${esc(initials)}</span>
                  <div>
                    <p>${esc(r.text)}</p>
                    <footer><b>${esc(r.author)}</b><span>${r.rating} / 5</span></footer>
                  </div>
                </li>`;
            }).join('')}
          </ul>

          <p class="fineprint">${esc(s.statusNote)}. Телефон ${esc(s.phone)} — тестовый, звонок никуда не уйдёт.</p>
        </div>

        <aside class="detail-side">
          <div class="order-card">
            <p class="order-label">Заявка в сервис</p>
            <p class="order-title">Перезвонят и назовут точную цену</p>
            <a class="btn btn-primary btn-block" href="#/lead/${esc(s.id)}">Оставить заявку ${ARROW}</a>
            <a class="order-phone" href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${esc(s.phone)}</a>
            <p class="order-note">Бесплатно. Номер видит только сервис.</p>
          </div>

          <dl class="facts">
            <div><dt>Район</dt><dd>${esc(s.district)}</dd></div>
            <div><dt>Адрес</dt><dd>${esc(s.address)}</dd></div>
            <div><dt>Часы</dt><dd>${esc(s.openUntil)}</dd></div>
            <div><dt>Техника</dt><dd>${s.tags.map(esc).join(', ')}</dd></div>
          </dl>
        </aside>
      </div>
    </article>`;
}

function viewLead(id) {
  const s = byId(id);
  if (!s) return viewNotFound('Сервис не найден');

  return `
    <a class="back" href="#/service/${esc(s.id)}">← К сервису</a>
    <section class="form-wrap">
      <header class="form-head">
        <p class="kicker"><i></i>Заявка · ${esc(s.kindLabel)}</p>
        <h1>${esc(s.name)}</h1>
        <p class="form-sub">Оставьте номер — сервис перезвонит и подтвердит цену и время. В прототипе заявка остаётся в браузере.</p>
      </header>

      <div class="summary-line">
        <span>${esc(s.district)} · ${s.distanceKm} км</span>
        <span>${openLabel(s)}</span>
        <span>${s.kind === 'rental' ? 'день' : 'от'} ${money(s.priceFrom)}</span>
      </div>

      <form id="lead-form" novalidate>
        <div class="field">
          <label for="lead-name">Как вас зовут</label>
          <input id="lead-name" name="name" placeholder="Игорь" autocomplete="name" aria-describedby="lead-error">
        </div>
        <div class="field">
          <label for="lead-phone">Телефон</label>
          <input id="lead-phone" name="phone" type="tel" placeholder="+7 (900) 123-45-67" autocomplete="tel" aria-describedby="lead-error">
          <span class="field-hint">Тестовые данные: номер никуда не отправляется.</span>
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
        <button class="btn btn-primary btn-block" type="submit">Отправить заявку ${ARROW}</button>
        <p class="fineprint">Нажимая кнопку, вы соглашаетесь на обработку номера сервисом. Это прототип — согласие никуда не уходит.</p>
      </form>
    </section>`;
}

function leadSuccess(leadId) {
  const leads = loadLeads();
  const lead = leads.find((l) => l.id === leadId) || leads[0];
  if (!lead) return viewNotFound('Заявка не найдена');

  const when = new Date(lead.createdAt);
  const dt = `${pad(when.getDate())}.${pad(when.getMonth() + 1)} · ${pad(when.getHours())}:${pad(when.getMinutes())}`;

  return `
    <section class="receipt">
      <div class="receipt-head"><span>ВелоРядом / заявка</span><span>${dt}</span></div>
      <div class="receipt-check" aria-hidden="true">${CHECK}</div>
      <h1>Заявка создана</h1>
      <p class="receipt-id">№ ${esc(lead.id)}</p>

      <dl class="receipt-lines">
        <div><dt>Сервис</dt><dd>${esc(lead.serviceName)}</dd></div>
        <div><dt>Когда</dt><dd>${esc(lead.slot)}</dd></div>
        <div><dt>Телефон</dt><dd>${esc(lead.phone)}</dd></div>
        <div><dt>Ответ</dt><dd>до 15 минут*</dd></div>
      </dl>

      <div class="promo">
        <b>${esc(lead.promo)}</b>
        <span>−10% на первый ремонт</span>
      </div>

      <p class="fineprint">* В рабочей версии сервис получит заявку и перезвонит. Сейчас это заглушка: данные остались в браузере, наружу не ушли.</p>

      <div class="receipt-actions">
        <a class="btn btn-primary" href="#/">Вернуться к выдаче</a>
        <a class="btn btn-ghost" href="#/agent">Заявка в пульте агента</a>
      </div>
      <div class="receipt-foot">спасибо · это прототип ДЗ №2</div>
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
        <td data-label="Сервис"><b>${esc(s.name)}</b><span class="table-sub">${esc(s.district)} · ${s.distanceKm} км</span></td>
        <td data-label="Свежесть"><span class="${f.fresh ? 'fresh' : 'stale'}">${f.label}</span></td>
        <td data-label="Статус">${esc(s.statusNote)}</td>
      </tr>`;
  }).join('');

  return `
    <div class="page-head">
      <div>
        <p class="kicker"><i></i>Внутренний экран · заглушка</p>
        <h1>Пульт агента</h1>
        <p class="page-lede">Раз в сутки агент обходит сайты сервисов, 2ГИС и Telegram-каналы, сверяет цены и график. Здесь видно, что он нашёл и где нужен человек. Прогон в прототипе имитируется.</p>
      </div>
      <a class="btn btn-ghost" href="#/">← В каталог</a>
    </div>

    <div class="metrics">
      <div class="metric"><b>${pad(data.services.length)}</b><span>карточек в базе</span></div>
      <div class="metric"><b>${pad(checked)}</b><span>проверено сегодня</span></div>
      <div class="metric"><b>${pad(leads.length)}</b><span>${plural(leads.length, 'заявка', 'заявки', 'заявок')} с прототипа</span></div>
    </div>

    <div class="agent-bar">
      <button class="btn btn-primary" id="run-agent" ${state.agentRun ? 'disabled' : ''}>${state.agentRun ? 'Агент работает…' : 'Запустить прогон'}</button>
      <button class="btn btn-ghost" id="reset-agent" ${state.agentRun ? 'disabled' : ''}>Сбросить</button>
      <span class="agent-hint">Следующий прогон — 03:00 · ≈ 40 ₽ на город</span>
      ${manual ? `<span class="stamp stamp-warn">${manual} ${plural(manual, 'карточка ждёт', 'карточки ждут', 'карточек ждут')} менеджера</span>` : ''}
    </div>

    <div class="log" id="agent-log">${state.agentLog.length ? state.agentLog.join('\n') : 'Лог прогона появится здесь.'}</div>

    <div class="table-wrap">
      <table class="agent-table">
        <thead><tr><th>Сервис</th><th>Свежесть</th><th>Статус</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <section class="leads">
      <div class="leads-head">
        <h2>Заявки <span class="leads-count">${pad(leads.length)}</span></h2>
        <p>Это лиды для сервиса — за них он и платит подписку. Пользователь не платит ничего.</p>
      </div>
      ${leads.length ? `<ul>${leads.map((l) => `
        <li>
          <span class="lead-id">${esc(l.id)}</span>
          <span class="lead-main"><b>${esc(l.serviceName)}</b> · ${esc(l.name || 'без имени')}, ${esc(l.phone)}</span>
          <span class="lead-meta">${esc(l.slot)} · промокод ${esc(l.promo)}</span>
        </li>`).join('')}</ul>`
      : '<p class="leads-empty">Пока нет. Оформите заявку из каталога — она появится здесь.</p>'}
    </section>`;
}

function viewNotFound(msg) {
  return `
    <section class="empty empty-page">
      <span class="empty-index">404</span>
      <div>
        <h3>${esc(msg)}</h3>
        <p>Проверьте ссылку или вернитесь в каталог.</p>
        <p style="margin-top:16px"><a class="btn btn-primary" href="#/">В каталог</a></p>
      </div>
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
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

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
      state.agentLog.push('Карточки обновлены. Вернитесь в каталог — бейджи «проверено» уже там.');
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

  document.getElementById('district')?.addEventListener('change', (e) => {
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
      <section class="empty empty-page">
        <span class="empty-index">!</span>
        <div>
          <h3>Не удалось загрузить данные</h3>
          <p>Откройте прототип через локальный сервер:</p>
          <pre class="code">python -m http.server 8080 -d prototype</pre>
          <p>и перейдите на <b>http://localhost:8080</b>. Ошибка: ${esc(err.message)}</p>
        </div>
      </section>`;
    return;
  }

  savedFilters();
  initialServices = structuredClone(data.services);
  restoreAgentResult();
  const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const demo = data.product.demoDate.split('-').map(Number);
  const tickerDate = document.querySelector('.ticker-date');
  if (tickerDate) tickerDate.textContent = `${demo[2]} ${MONTHS_SHORT[demo[1] - 1]} ${demo[0]}`;
  window.addEventListener('hashchange', render);
  render();
}

init();
