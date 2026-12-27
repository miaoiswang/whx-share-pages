const chapters = [...document.querySelectorAll('article section')];
const menu = document.querySelector('nav ol');
const links = [...menu.querySelectorAll('a')];

function updateChapter() {
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const index = chapters.findLastIndex(section => section.getBoundingClientRect().top <= 140);
  const active = atEnd ? links.at(-1) : links[Math.max(0, index)];
  if (active.hasAttribute('aria-current')) return;

  menu.querySelector('[aria-current]').removeAttribute('aria-current');
  active.setAttribute('aria-current', 'location');
  if (menu.scrollWidth > menu.clientWidth) {
    const offset = active.getBoundingClientRect().left - menu.getBoundingClientRect().left;
    menu.scrollLeft += offset - (menu.clientWidth - active.offsetWidth) / 2;
  }
}

window.addEventListener('scroll', updateChapter, { passive: true });
window.addEventListener('resize', updateChapter);
updateChapter();

const pictures = [...document.querySelectorAll('figure img')];
const viewer = document.querySelector('dialog');
const canvas = viewer.querySelector('.canvas');
const preview = canvas.querySelector('img');
const counter = viewer.querySelector('[role="status"]');
const zoom = document.querySelector('#zoom');
let current = 0;

function show(index) {
  current = (index + pictures.length) % pictures.length;
  const picture = pictures[current];
  preview.src = picture.src;
  preview.alt = picture.alt;
  counter.textContent = (current + 1) + ' / ' + pictures.length;
  canvas.classList.remove('enlarged');
  canvas.scrollTo(0, 0);
  zoom.textContent = '放大';
}

function toggleZoom(event) {
  const bounds = preview.getBoundingClientRect();
  const x = event.target === preview ? (event.clientX - bounds.left) / bounds.width : 0.5;
  const y = event.target === preview ? (event.clientY - bounds.top) / bounds.height : 0.5;
  const enlarged = canvas.classList.toggle('enlarged');
  zoom.textContent = enlarged ? '还原' : '放大';
  canvas.scrollTo(preview.width * x - canvas.clientWidth / 2, preview.height * y - canvas.clientHeight / 2);
}

pictures.forEach((picture, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', '查看大图，' + picture.alt);
  picture.replaceWith(button);
  button.append(picture);
  button.addEventListener('click', () => {
    show(index);
    viewer.showModal();
  });
});

document.querySelector('#prev').onclick = () => show(current - 1);
document.querySelector('#next').onclick = () => show(current + 1);
document.querySelector('#close').onclick = () => viewer.close();
zoom.onclick = toggleZoom;
preview.onclick = toggleZoom;
canvas.onclick = event => {
  if (event.target === canvas) viewer.close();
};
viewer.onkeydown = event => {
  if (event.key === 'ArrowLeft') show(current - 1);
  if (event.key === 'ArrowRight') show(current + 1);
};
