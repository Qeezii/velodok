/* ВелоДок — прототип ДЗ №2. Данные тестовые, агент — заглушка. */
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
const km = (n) => String(n).replace('.', ',');
const money = (n) => n.toLocaleString('ru-RU') + ' ₽';

const daysBetween = (iso, todayIso) =>
  Math.round((new Date(todayIso + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);

const freshness = (iso) => {
  const d = daysBetween(iso, data.product.demoDate);
  const short = `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
  if (d <= 0) return { label: 'сегодня', fresh: true, days: 0, short };
  if (d === 1) return { label: 'вчера', fresh: true, days: 1, short };
  return { label: `${d} ${plural(d, 'день', 'дня', 'дней')} назад`, fresh: false, days: d, short };
};

const hoursLabel = (s) =>
  s.openUntil === 'круглосуточно' ? 'круглосуточно' : `до ${s.openUntil}`;

const byId = (id) => data.services.find((s) => s.id === id);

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

const CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5 8 14l7.5-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function statusLine(s) {
  if (s.needsManual) {
    return '<span class="status"><i class="dot dot-warn"></i>Нужен менеджер</span>';
  }
  const f = freshness(s.lastChecked);
  const text = `Цена сверена ${f.label}`;
  return `<span class="status" title="Цена и график сверены с сайта сервиса; остальные факты — с датами в карточке"><i class="dot ${f.fresh ? 'dot-ok' : 'dot-warn'}"></i>${text}</span>`;
}

function tags(s) {
  const out = [];
  if (s.urgent) out.push('<span class="tag tag-hot">Срочно</span>');
  if (s.kind === 'rental') out.push('<span class="tag tag-rent">Прокат</span>');
  return out.join('');
}

function checksBlock(s) {
  if (!s.checks?.length) return '';
  const items = s.checks.map((c) => {
    const when = c.date ? freshness(c.date).label : 'нет данных';
    return `
      <li class="check check-${esc(c.state)}">
        <i class="dot"></i>
        <b>${esc(c.label)}</b>
        <span>${esc(c.value)}</span>
        <em>${esc(c.source)}, ${esc(when)}</em>
      </li>`;
  }).join('');
  return `
    <h2 class="section-title">Что проверено</h2>
    <ul class="checks">${items}</ul>
    <p class="checks-foot">Проверка входит в тариф сервиса. Платное размещение помечается «Партнёр» и не влияет ни на проверку фактов, ни на порядок выдачи: он всегда по расстоянию. Цена в карточке — та, что назовут: не сошлась — сервис делает по цене из карточки или возвращает разницу. Три расхождения за 90 дней — карточка теряет метку проверки.</p>`;
}

function row(s) {
  return `
    <a class="row" href="#/service/${esc(s.id)}" data-id="${esc(s.id)}">
      <div class="row-main">
        <div class="row-name">
          <h3>${esc(s.name)}</h3>
          <span class="row-kind">${esc(s.kindLabel)}</span>
          ${s.partner ? '<span class="paid">Партнёр · оплачено</span>' : ''}
        </div>
        <p class="row-desc">${esc(s.description)}</p>
        <div class="row-status">
          ${statusLine(s)}
          ${tags(s)}
        </div>
      </div>
      <div class="row-facts">
        <span>${esc(s.district)} район</span>
        <span>${km(s.distanceKm)} км</span>
        <span>${hoursLabel(s)}</span>
        <span>${String(s.rating).replace('.', ',')} из 5, ${s.reviewsCount} ${plural(s.reviewsCount, 'отзыв', 'отзыва', 'отзывов')}</span>
      </div>
      <div class="row-price">
        <span>${s.kind === 'rental' ? 'день' : 'от'}</span>
        <b>${money(s.priceFrom)}</b>
      </div>
    </a>`;
}

function pins(results) {
  return results.map((s) => `
    <a class="pin ${s.kind === 'rental' ? 'pin-rent' : ''} ${s.needsManual ? 'pin-warn' : ''}"
       href="#/service/${esc(s.id)}" data-id="${esc(s.id)}"
       style="--x:${s.map.x}%;--y:${s.map.y}%"
       aria-label="${esc(s.name)}, ${esc(s.district)} район, ${km(s.distanceKm)} км">
      <span class="pin-tip">${esc(s.name)}</span>
    </a>`).join('');
}

function mapPanel(results) {
  return `
    <aside class="map-card">
      <div class="map-head">
        <b>На схеме</b>
        <span>${results.length} ${plural(results.length, 'точка', 'точки', 'точек')}</span>
      </div>
      <div class="map" role="group" aria-label="Схема расположения сервисов">
        <svg class="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <rect width="100" height="100" fill="#e8ece7"/>
          <rect x="61" y="72" width="31" height="21" rx="2" fill="#dcebc9"/>
          <path d="M0 90 C18 84 30 94 50 88 S82 80 100 86 L100 100 L0 100 Z" fill="#d5e3ea"/>
          <g stroke="#ffffff" stroke-width="4" stroke-linecap="square">
            <path d="M15 0V100"/><path d="M32 0V100"/><path d="M48 0V100"/>
            <path d="M64 0V100"/><path d="M82 0V100"/>
            <path d="M0 18H100"/><path d="M0 36H100"/><path d="M0 52H100"/>
            <path d="M0 70H100"/><path d="M0 84H100"/>
          </g>
          <path d="M0 58 L100 22" stroke="#ffffff" stroke-width="6"/>
          <g fill="#97a197" font-family="Onest, sans-serif" font-size="2.7">
            <text x="34" y="16">ул. Строителей</text>
            <text x="52" y="34">пр-т Ленина</text>
            <text x="66" y="68">ул. Мира</text>
          </g>
        </svg>
        ${pins(results)}
        <span class="you" style="--x:50%;--y:78%"><i></i>Вы</span>
      </div>
      <p class="map-foot">Схема расположения, не карта. Данные тестовые.</p>
    </aside>`;
}

/* ---------- views ---------- */

function viewSearch() {
  const results = [...data.services].sort((a, b) => a.distanceKm - b.distanceKm).filter(matches);
  const checked = data.services.filter((s) => freshness(s.lastChecked).fresh).length;
  const manual = data.services.filter((s) => s.needsManual).length;
  const total = data.services.length;

  const chips = CHIPS.map((c) => `
    <button class="chip ${state.chips.has(c.key) ? 'is-on' : ''}" data-chip="${c.key}" aria-pressed="${state.chips.has(c.key)}">${c.label}</button>
  `).join('');

  const districtOptions = ['all', ...data.districts].map((d) => `
    <option value="${esc(d)}" ${state.district === d ? 'selected' : ''}>${d === 'all' ? 'Все районы' : esc(d)}</option>
  `).join('');

  return `
    <section class="hero">
      <h1>Ремонт и прокат рядом. <span class="hl">С ценой до звонка.</span></h1>
      <p class="hero-lede">Сервисы и прокаты, которые берут вашу технику: велосипед, э-вело, курьерский мопед или скутер. Цены и график агент проверяет каждый день.</p>

      <form class="search" id="search-form">
        <label class="search-label" for="search-input">Что случилось или что ищете?</label>
        <div class="search-row">
          <input id="search-input" type="search" placeholder="Э-мопед не заводится" value="${esc(state.q)}" autocomplete="off" aria-label="Что случилось с техникой или что нужно найти">
          <button type="submit">Найти</button>
        </div>
      </form>

      <div class="quick">
        <span>Часто ищут:</span>
        <button type="button" data-preset="urgent">Э-мопед срочно</button>
        <button type="button" data-preset="rental">Подменный велосипед</button>
        <button type="button" data-preset="today">Можно сегодня</button>
      </div>
    </section>

    <div class="statusline">
      <span><i class="dot dot-ok"></i>Агент сверил цену и график у ${checked} ${plural(checked, 'карточки', 'карточек', 'карточек')} из ${total} сегодня</span>
      ${manual ? `<span><i class="dot dot-warn"></i>${manual} ${plural(manual, 'карточка ждёт', 'карточки ждут', 'карточек ждут')} менеджера</span>` : ''}
      <a href="#/agent">Как работает агент</a>
    </div>

    <section class="results">
      <div class="results-head">
        <h2>Найдено ${results.length} из ${total}</h2>
        <p>Синим — со свежей ценой, красным — устаревшие. В карточке зелёная точка — факт подтверждён, красная — нет.</p>
      </div>

      <div class="filters">
        <div class="chips">${chips}</div>
        <label class="sr-only" for="district">Район</label>
        <div class="select-wrap">
          <select id="district">${districtOptions}</select>
        </div>
      </div>

      <div class="results-layout">
        <div class="list">
          ${results.length ? results.map(row).join('') : `
            <div class="empty">
              <h3>По этим условиям ничего не нашлось</h3>
              <p>Сбросьте фильтры или загляните в пульт агента: там видно, какие карточки ещё не проверены.</p>
            </div>`}
        </div>
        ${mapPanel(results)}
      </div>
    </section>

    <section class="compare">
      <div class="compare-copy">
        <h2>Почему не просто Яндекс Карты</h2>
        <p>Гипотеза прототипа: курьеру с неисправной техникой нужен фильтр по своей технике и цена до звонка. В Яндекс Картах ни того, ни другого нет — там общая масса точек.</p>
        <p class="compare-note">Сравнение — иллюстрация гипотезы для прототипа, а не результат исследования.</p>
      </div>
      <table class="compare-table">
        <thead><tr><th>Критерий</th><th>ВелоДок</th><th>Яндекс Карты</th></tr></thead>
        <tbody>
          ${data.comparison.rows.map((r) => `
            <tr>
              <td>${esc(r.criterion)}</td>
              <td class="yes">${esc(r.ours)}</td>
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

  return `
    <a class="back" href="#/">← Все сервисы</a>
    <article class="detail">
      <header class="detail-head">
        <div>
          <h1>${esc(s.name)}</h1>
          <p class="detail-sub">${esc(s.kindLabel)}, ${esc(s.district)} район, ${km(s.distanceKm)} км, ${hoursLabel(s)}</p>
        </div>
        <div class="detail-score">
          <b>${String(s.rating).replace('.', ',')}</b>
          <span>${s.reviewsCount} ${plural(s.reviewsCount, 'отзыв', 'отзыва', 'отзывов')}</span>
        </div>
      </header>

      <div class="detail-status">
        ${s.partner ? '<span class="paid">Партнёр · оплачено</span>' : ''}
        ${statusLine(s)}
        ${tags(s)}
        <span class="detail-note">${esc(s.statusNote)}</span>
      </div>

      <div class="detail-grid">
        <div class="detail-body">
          <p class="detail-lead">${esc(s.description)}</p>

          ${checksBlock(s)}

          <h2 class="section-title">Цены</h2>
          <ul class="price-list">
            ${s.prices.map((p) => `
              <li>
                <span class="price-name">${esc(p.name)}${p.note ? `<small>${esc(p.note)}</small>` : ''}</span>
                <span class="price-amount">${money(p.price)}</span>
              </li>
            `).join('')}
          </ul>

          <h2 class="section-title">Отзывы</h2>
          <ul class="reviews">
            ${s.reviews.map((r) => {
              const initials = r.author.split(/\s+/).map((w) => w.replace(/[«»]/g, '')[0]).slice(0, 2).join('');
              return `
                <li>
                  <span class="review-mark">${esc(initials)}</span>
                  <div>
                    <p>${esc(r.text)}</p>
                    <footer><b>${esc(r.author)}</b><span>${r.rating} из 5</span></footer>
                  </div>
                </li>`;
            }).join('')}
          </ul>

          <p class="fineprint">Данные проверены агентом. Телефон ${esc(s.phone)} — тестовый, звонок никуда не уйдёт.</p>
        </div>

        <aside class="detail-side">
          <div class="order-card">
            <p class="order-price"><span>${s.kind === 'rental' ? 'за день' : 'от'}</span><b>${money(s.priceFrom)}</b></p>
            <p class="order-text">Сервис перезвонит, подтвердит цену и время. Заявка бесплатная.</p>
            <a class="btn btn-primary btn-block" href="#/lead/${esc(s.id)}">Оставить заявку</a>
            <a class="btn btn-ghost btn-block" href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">Позвонить</a>
            <p class="order-note">${esc(s.phone)} — тестовый номер, звонок никуда не уйдёт.</p>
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
        <h1>Заявка в «${esc(s.name)}»</h1>
        <p>Сервис перезвонит и подтвердит цену и время. В прототипе заявка остаётся в браузере и никуда не уходит.</p>
      </header>

      <div class="summary-line">
        <span>${esc(s.district)} район, ${km(s.distanceKm)} км</span>
        <span>${hoursLabel(s)}</span>
        <span>${s.kind === 'rental' ? 'день' : 'от'} ${money(s.priceFrom)}</span>
      </div>

      <form id="lead-form" novalidate>
        <div class="field">
          <label for="lead-name">Как вас зовут</label>
          <input id="lead-name" name="name" placeholder="Игорь" autocomplete="name" aria-describedby="lead-error">
        </div>
        <div class="field">
          <label for="lead-phone">Телефон</label>
          <input id="lead-phone" name="phone" type="tel" placeholder="+7 (900) 123-45-67" autocomplete="tel" inputmode="tel" aria-describedby="lead-error">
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
        <button class="btn btn-primary btn-block" type="submit">Отправить заявку</button>
        <p class="fineprint">Это прототип: согласие на обработку номера никуда не уходит.</p>
      </form>
    </section>`;
}

function leadSuccess(leadId) {
  const leads = loadLeads();
  const lead = leads.find((l) => l.id === leadId) || leads[0];
  if (!lead) return viewNotFound('Заявка не найдена');

  const when = new Date(lead.createdAt);
  const dt = `${pad(when.getDate())}.${pad(when.getMonth() + 1)}, ${pad(when.getHours())}:${pad(when.getMinutes())}`;

  return `
    <section class="track">
      <header class="track-head">
        <span class="track-check">${CHECK}</span>
        <div>
          <h1>Заявка принята</h1>
          <p>№ ${esc(lead.id)} от ${dt}</p>
        </div>
      </header>

      <ol class="steps">
        <li class="is-done">
          <span class="step-dot">${CHECK}</span>
          <div><b>Заявка создана</b><span>${esc(lead.serviceName)}, ${esc(lead.slot)}</span></div>
        </li>
        <li class="is-now">
          <span class="step-dot"></span>
          <div><b>Сервис получит заявку</b><span>в рабочей версии — в течение 15 минут</span></div>
        </li>
        <li>
          <span class="step-dot"></span>
          <div><b>Перезвонят и подтвердят цену</b><span>на номер ${esc(lead.phone)}</span></div>
        </li>
      </ol>

      <p class="track-note">Заявка уходит только в этот сервис — мы не перепродаём лиды нескольким мастерским.</p>

      <div class="promo">
        <b>${esc(lead.promo)}</b>
        <span>−10% на первый ремонт</span>
      </div>

      <p class="fineprint">Сейчас это заглушка: данные остались в браузере. В рабочей версии заявка уйдёт сервису в мессенджер.</p>

      <div class="track-actions">
        <a class="btn btn-primary" href="#/">Вернуться к поиску</a>
        <a class="btn btn-ghost" href="#/agent">Посмотреть в пульте агента</a>
      </div>

      <p class="track-foot">Спасибо. Это прототип для ДЗ №2.</p>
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
        <td data-label="Сервис"><b>${esc(s.name)}</b><span class="table-sub">${esc(s.district)} район, ${km(s.distanceKm)} км</span></td>
        <td data-label="Свежесть"><span class="${f.fresh ? 'fresh' : 'stale'}">${f.label}</span></td>
        <td data-label="Статус">${esc(s.statusNote)}</td>
      </tr>`;
  }).join('');

  return `
    <div class="page-head">
      <div>
        <h1>Пульт агента <span class="page-tag">имитация</span></h1>
        <p>Раз в сутки агент обходит сайты сервисов, 2ГИС и Telegram-каналы: цена и график. Готовность взять конкретную модель, подмену и очередь уточняет звонком раз в 30 дней — поэтому у каждого факта своя дата.</p>
      </div>
      <a class="btn btn-ghost" href="#/">← В каталог</a>
    </div>

    <div class="check-plan">
      <div><b>Каждый день, автоматически</b><span>цена, график, что написано на сайте</span></div>
      <div><b>Раз в 30 дней, звонком</b><span>берут ли вашу модель, подмена, очередь</span></div>
      <div><b>Платное место</b><span>помечено «Партнёр», не влияет на проверку и порядок выдачи</span></div>
    </div>
    <p class="plan-foot">Гарантия сверки: цена в карточке — та, что назовут. Не сошлась — сервис делает по цене из карточки или возвращает разницу. Три расхождения за 90 дней — карточка теряет метку проверки.</p>

    <div class="metrics">
      <div class="metric"><b>${data.services.length}</b><span>карточек в базе</span></div>
      <div class="metric"><b>${checked}</b><span>с ценой на сегодня</span></div>
      <div class="metric"><b>${leads.length}</b><span>${plural(leads.length, 'заявка', 'заявки', 'заявок')} с прототипа</span></div>
    </div>

    <div class="agent-bar">
      <button class="btn btn-primary" id="run-agent" ${state.agentRun ? 'disabled' : ''}>${state.agentRun ? 'Агент работает…' : 'Запустить прогон'}</button>
      <button class="btn btn-ghost" id="reset-agent" ${state.agentRun ? 'disabled' : ''}>Сбросить</button>
      <span class="agent-hint">Следующий прогон в 03:00, около 40 ₽ на город</span>
      ${manual ? `<span class="status"><i class="dot dot-warn"></i>${manual} ${plural(manual, 'карточка ждёт', 'карточки ждут', 'карточек ждут')} менеджера</span>` : ''}
    </div>

    <div class="log" id="agent-log" aria-live="polite">${state.agentLog.length ? state.agentLog.join('\n') : 'Лог прогона появится здесь.'}</div>

    <div class="table-wrap">
      <table class="agent-table">
        <thead><tr><th>Сервис</th><th>Свежесть</th><th>Статус</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <section class="leads">
      <div class="leads-head">
        <h2>Заявки</h2>
        <p>Это лиды для сервиса — за них он платит подписку. Пользователь не платит ничего.</p>
      </div>
      ${leads.length ? `<ul>${leads.map((l) => `
        <li>
          <span class="lead-id">${esc(l.id)}</span>
          <span class="lead-main"><b>${esc(l.serviceName)}</b>, ${esc(l.name || 'без имени')}, ${esc(l.phone)}</span>
          <span class="lead-meta">${esc(l.slot)}, промокод ${esc(l.promo)}</span>
        </li>`).join('')}</ul>`
      : '<p class="leads-empty">Пока нет. Оформите заявку из каталога — она появится здесь.</p>'}
    </section>`;
}

function viewNotFound(msg) {
  return `
    <section class="empty empty-page">
      <h3>${esc(msg)}</h3>
      <p>Проверьте ссылку или вернитесь в каталог.</p>
      <p class="empty-action"><a class="btn btn-primary" href="#/">В каталог</a></p>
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
    [`${time} Запуск агента: 5 карточек, 3 источника`, ''],
    ['Поиск: сайты сервисов, 2ГИС, Telegram-каналы…', ''],
    ['МопедМастер — цены совпали, график обновлён', 'ok'],
    ['ЭлектроСервис Юг — цены совпали', 'ok'],
    ['ВелоМастер — цены сверены, очередь по звонку 04.12: 2 дня', 'ok'],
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
      state.agentLog.push('Карточки обновлены. Вернитесь в каталог — статусы уже там.');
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

  document.querySelectorAll('.row[data-id]').forEach((rowEl) => {
    const pin = document.querySelector(`.pin[data-id="${rowEl.dataset.id}"]`);
    if (!pin) return;
    const on = () => pin.classList.add('is-hot');
    const off = () => pin.classList.remove('is-hot');
    rowEl.addEventListener('mouseenter', on);
    rowEl.addEventListener('mouseleave', off);
    rowEl.addEventListener('focus', on);
    rowEl.addEventListener('blur', off);
  });

  document.querySelectorAll('.pin[data-id]').forEach((pinEl) => {
    const rowEl = document.querySelector(`.row[data-id="${pinEl.dataset.id}"]`);
    if (!rowEl) return;
    const on = () => rowEl.classList.add('is-hot');
    const off = () => rowEl.classList.remove('is-hot');
    pinEl.addEventListener('mouseenter', on);
    pinEl.addEventListener('mouseleave', off);
    pinEl.addEventListener('focus', on);
    pinEl.addEventListener('blur', off);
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
        <h3>Не удалось загрузить данные</h3>
        <p>Откройте прототип через локальный сервер:</p>
        <pre class="code">python -m http.server 8080 -d prototype</pre>
        <p>и перейдите на <b>http://localhost:8080</b>. Ошибка: ${esc(err.message)}</p>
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
