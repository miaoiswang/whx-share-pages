import { parseNodes } from './parse.js';
import { formatConfig } from './formats.js';

const input = document.querySelector('#links');
const target = document.querySelector('#target');
const output = document.querySelector('#config');
const empty = document.querySelector('#empty-state');
const error = document.querySelector('#input-error');
const summary = document.querySelector('#summary');
const warnings = document.querySelector('#warnings');
const clear = document.querySelector('#clear');
const example = document.querySelector('#example');
const copy = document.querySelector('#copy-config');
const download = document.querySelector('#download');
const feedback = document.querySelector('#feedback');
let converted = false;

function showConfig(text) {
  output.value = text;
  output.scrollTop = 0;
  output.hidden = !text;
  empty.hidden = Boolean(text);
  empty.querySelector('p').textContent = converted ? '请修正下方提示的错误后重试' : '转换后，配置将显示在这里';
  copy.disabled = download.disabled = !text;
  feedback.textContent = '';
}

function resetResult() {
  converted = false;
  showConfig('');
  summary.textContent = error.textContent = '';
  warnings.replaceChildren();
  clear.disabled = !input.value;
  example.disabled = Boolean(input.value.trim());
}

function convert() {
  if (!input.value.trim()) {
    error.textContent = '请先粘贴节点链接或填入示例。';
    input.focus();
    return;
  }
  const cn = document.querySelector('[name=route]:checked').value === 'cn';
  const { nodes, skipped, messages } = parseNodes(input.value, target.value);
  converted = true;
  showConfig(formatConfig(nodes, target.value, cn));
  summary.textContent = '成功 ' + nodes.length + ' 条 · 跳过 ' + skipped + ' 条';
  summary.classList.toggle('error', !nodes.length);
  warnings.replaceChildren(...messages.map(message => {
    const item = document.createElement('li');
    item.textContent = '第 ' + message.line + ' 行 · ' + message.text;
    item.classList.toggle('error', message.error);
    return item;
  }));
  warnings.scrollTop = 0;
}

function refreshOptions() {
  document.querySelector('#format').textContent = target.value === 'mihomo' ? 'YAML' : 'JSON';
  output.setAttribute('aria-label', '生成的 ' + target.selectedOptions[0].textContent);
  if (converted) convert();
}

input.addEventListener('input', resetResult);
target.addEventListener('change', refreshOptions);
document.querySelector('fieldset').addEventListener('change', refreshOptions);
example.onclick = () => {
  input.value = [
    'vless://11111111-1111-4111-8111-111111111111@ws.example.com:443?security=tls&type=ws&path=%2Fdemo&host=ws.example.com#示例-WS',
    'vless://22222222-2222-4222-8222-222222222222@grpc.example.com:443?security=tls&type=grpc&serviceName=demo#示例-gRPC'
  ].join('\n');
  resetResult();
};
clear.onclick = () => {
  input.value = '';
  resetResult();
  input.focus();
};
document.querySelector('#convert').onclick = () => {
  convert();
  if (converted && matchMedia('(max-width: 800px)').matches) {
    document.querySelector('.result').scrollIntoView({ block: 'start' });
  }
};
copy.onclick = async () => {
  const text = output.value;
  try {
    await navigator.clipboard.writeText(text);
    if (output.value === text) feedback.textContent = '已复制';
  } catch {
    if (output.value !== text) return;
    output.focus();
    output.select();
    feedback.textContent = '已选中配置，请手动复制';
  }
};
download.onclick = () => {
  const extension = target.value === 'mihomo' ? 'yaml' : 'json';
  const blob = new Blob([output.value], { type: 'application/' + extension + ';charset=utf-8' });
  const link = document.createElement('a');
  link.download = target.value + '.' + extension;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};

resetResult();
refreshOptions();
