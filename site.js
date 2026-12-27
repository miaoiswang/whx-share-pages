const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const cards = all('.card');
const saved = new Set();

function readSaved() {
  try {
    const items = JSON.parse(localStorage.getItem('whx-saved') || '[]');
    if (Array.isArray(items)) {
      saved.clear();
      items.forEach(slug => saved.add(slug));
    }
  } catch {
    // 浏览器禁用本地存储时，在当前页面内保留收藏。
  }
}

function updateSaved() {
  all('[data-save]').forEach(button => {
    const active = saved.has(button.dataset.save);
    button.setAttribute('aria-pressed', active);
    button.title = active ? '取消收藏' : '收藏';
  });
  if ($('.cards')) filterCards();
}

readSaved();
all('[data-save]').forEach(button => {
  button.onclick = () => {
    readSaved();
    const slug = button.dataset.save;
    if (saved.has(slug)) saved.delete(slug);
    else saved.add(slug);
    try {
      localStorage.setItem('whx-saved', JSON.stringify([...saved]));
    } catch {
      alert('当前浏览器无法保存收藏，刷新后收藏会丢失。');
    }
    updateSaved();
  };
});
window.addEventListener('pageshow', () => { readSaved(); updateSaved(); });
window.addEventListener('storage', () => { readSaved(); updateSaved(); });

$('#about').onclick = () => $('#info').showModal();
all('dialog').forEach(dialog => {
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog && !event.target.matches(':hover')) dialog.close();
  };
});

async function copyText(text, status) {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = '已复制';
  } catch {
    const field = $('#share input');
    if ($('#share').open) {
      field.select();
      status.textContent = '请长按或按 Ctrl+C 复制已选链接';
    } else {
      status.textContent = '请手动复制 ' + text;
    }
  }
}

all('[data-share]').forEach(button => {
  button.onclick = () => {
    const url = new URL(button.dataset.share, location.origin).href;
    $('#share input').value = url;
    $('#share [role=status]').textContent = '';
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('#qr').innerHTML = qr.createSvgTag({cellSize: 5, scalable: true});
    $('#share').showModal();
  };
});
$('#copy').onclick = () => copyText($('#share input').value, $('#share [role=status]'));

let category = '';
const search = $('.search input');
function filterCards() {
  const query = search.value.trim().toLowerCase();
  const savedOnly = location.hash === '#saved';
  let visible = 0;
  cards.forEach(card => {
    const inCollection = saved.has(card.querySelector('[data-save]').dataset.save);
    card.hidden = (savedOnly && !inCollection)
      || (category && category !== card.dataset.category)
      || !card.textContent.toLowerCase().includes(query);
    if (!card.hidden) visible++;
  });
  $('.empty').hidden = visible > 0;
  $('.empty p').textContent = savedOnly && !saved.size
    ? '还没有收藏，点击卡片上的书签即可收藏。'
    : '没有找到相关内容，换个关键词试试。';
}

if ($('.cards')) {
  function switchTab() {
    const savedOnly = location.hash === '#saved';
    all('[data-tab]').forEach(tab => {
      if (tab.dataset.tab === (savedOnly ? 'saved' : 'all')) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    $('.hero h1').textContent = savedOnly ? '我的收藏' : 'WHX 的分享空间';
    $('.hero p').textContent = savedOnly ? '收藏的内容保存在这个浏览器里。' : '记录思考与日常，分享好用的工具和有趣的灵感。';
    search.value = '';
    $('[data-filter=""]').click();
  }
  all('[data-filter]').forEach(button => {
    button.onclick = () => {
      category = button.dataset.filter;
      all('[data-filter]').forEach(el => el.setAttribute('aria-pressed', el === button));
      filterCards();
    };
  });
  all('[data-view]').forEach(button => {
    button.onclick = () => {
      $('.cards').classList.toggle('list', button.dataset.view === 'list');
      all('[data-view]').forEach(el => el.setAttribute('aria-pressed', el === button));
    };
  });
  $('.sort select').onchange = event => {
    const oldestFirst = event.target.selectedIndex === 1;
    $('.sort span').textContent = event.target.value;
    $('.cards').append(...(oldestFirst ? [...cards].reverse() : cards));
  };
  search.oninput = filterCards;
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
        document.activeElement !== search && !$('dialog[open]')) {
      event.preventDefault();
      search.focus();
    }
  });
  $('.empty button').onclick = () => {
    history.pushState(null, '', location.pathname);
    switchTab();
  };
  window.addEventListener('hashchange', switchTab);
  switchTab();
}
updateSaved();

if ($('#timer')) {
  const timer = $('[role=timer]');
  const status = $('#timer [role=status]');
  const start = $('#start');
  let duration = 25 * 60;
  let remaining = duration;
  let end;
  let interval;
  function display() {
    const minutes = String(Math.floor(remaining / 60)).padStart(2,'0');
    const seconds = String(remaining % 60).padStart(2,'0');
    timer.textContent = minutes + ':' + seconds;
  }
  function stop(label, message) {
    clearInterval(interval);
    interval = null;
    start.textContent = label;
    status.textContent = message;
  }
  function tick() {
    remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    display();
    if (!remaining) stop('再来一次', '时间到，休息一下吧！');
  }
  $('#reset').onclick = () => {
    stop('开始', '准备好就开始吧');
    remaining = duration;
    display();
  };
  all('[data-minutes]').forEach(button => {
    button.onclick = () => {
      duration = Number(button.dataset.minutes) * 60;
      all('[data-minutes]').forEach(el => el.setAttribute('aria-pressed', el === button));
      $('#reset').click();
    };
  });
  start.onclick = () => {
    if (interval) {
      tick();
      if (remaining) stop('继续', '已暂停');
      return;
    }
    if (!remaining) remaining = duration;
    end = Date.now() + remaining * 1000;
    start.textContent = '暂停';
    status.textContent = '专注中';
    interval = setInterval(tick, 250);
    tick();
  };
}

if ($('#palette')) {
  const picker = $('#palette input');
  const status = $('#palette [role=status]');
  function paint() {
    const rgb = picker.value.slice(1).match(/../g).map(hex => parseInt(hex, 16));
    status.textContent = '点击色块复制 HEX 色值';
    $('#swatches').replaceChildren();
    for (const weight of [0.85, 0.45, 0, -0.25, -0.55]) {
      const hex = '#' + rgb.map(channel => {
        const target = weight > 0 ? 255 : 0;
        return Math.round(channel + (target - channel) * Math.abs(weight)).toString(16).padStart(2, '0');
      }).join('').toUpperCase();
      const button = document.createElement('button');
      button.innerHTML = `<span style="background:${hex}"></span>${hex}`;
      button.onclick = () => copyText(hex, status);
      $('#swatches').append(button);
    }
  }
  picker.oninput = paint;
  paint();
}
