const aliases = new Map([
  ['allowinsecure', 'insecure'], ['skip-cert-verify', 'insecure'],
  ['packet-encoding', 'packetencoding'], ['servername', 'sni'],
  ['publickey', 'pbk'], ['shortid', 'sid'], ['fingerprint', 'fp']
]);
const common = ['encryption', 'type', 'security', 'flow', 'packetencoding', 'headertype'];
const transportOptions = {
  tcp: [],
  ws: ['host', 'path', 'ed', 'eh'],
  httpupgrade: ['host', 'path'],
  grpc: ['servicename', 'mode'],
  h2: ['host', 'path'],
  xhttp: ['host', 'path', 'mode']
};

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function parameters(url) {
  const values = Object.create(null);
  for (const [key, value] of url.searchParams) {
    const lower = key.toLowerCase();
    const name = aliases.get(lower) ?? lower;
    check(/^[a-z0-9_-]+$/.test(name), '参数名无效。');
    check(!(name in values), '参数 ' + name + ' 重复，请只保留一个值。');
    check(!/[\x00-\x1f\x7f\ufffd]/.test(value), '参数 ' + name + ' 包含无效字符。');
    values[name] = value;
  }
  return values;
}

function parseTransport(p, target) {
  const type = p.type === 'http' ? 'h2' : p.type || 'tcp';
  check(Object.hasOwn(transportOptions, type), '不支持此传输方式，请检查 type。');
  check(!p.headertype || p.headertype === 'none', '不支持此 headerType 伪装方式。');
  check(!(target === 'singbox' && type === 'xhttp'), 'sing-box 不支持 XHTTP，请选择 Mihomo 或 Xray。');
  check(!(target === 'xray' && type === 'h2'), 'Xray 不支持 HTTP/2，请选择 Mihomo 或 sing-box。');
  if (p.mode) {
    const modes = type === 'grpc' ? ['gun'] : ['auto', 'packet-up', 'stream-up', 'stream-one'];
    check(modes.includes(p.mode), '此传输方式不支持指定的 mode。');
  }
  if (p.ed) check(/^\d+$/.test(p.ed) && Number(p.ed) <= 2147483647, 'ed 应为非负整数。');
  if (p.eh) check(/^[\w-]+$/.test(p.eh) && Number(p.ed) > 0, '请检查早期数据头 eh 和长度 ed。');
  if (target === 'xray' && p.eh) {
    check(p.eh.toLowerCase() === 'sec-websocket-protocol', 'Xray 仅支持 Sec-WebSocket-Protocol 早期数据头。');
  }
  check(type === 'h2' || !p.host?.includes(','), '只有 HTTP/2 支持多个 host。');
  const hosts = p.host?.split(',').map(host => host.trim());
  check(!hosts || hosts.every(host => host && !/\s/.test(host)), 'host 格式无效。');
  return {
    type, path: p.path || '/', hosts, host: hosts?.[0], mode: p.mode || undefined,
    service: p.servicename || undefined, early: Number(p.ed) || undefined, header: p.eh || undefined
  };
}

function parseSecurity(p, target, server, type) {
  const security = p.security || 'none';
  check(['none', 'tls', 'reality'].includes(security), 'security 仅支持 none、tls 或 reality。');
  check(!p.flow || (p.flow === 'xtls-rprx-vision' && type === 'tcp' && security !== 'none'),
    'flow 仅支持 TCP 搭配 TLS 或 REALITY 的 xtls-rprx-vision。');
  const allowed = [...common, ...transportOptions[type]];
  if (security !== 'none') allowed.push('sni', 'fp', 'alpn', 'insecure');
  if (security === 'reality') allowed.push('pbk', 'sid');
  for (const key of Object.keys(p)) {
    check(allowed.includes(key), '当前配置无法映射参数 ' + key + '，请检查传输和安全设置。');
  }
  if (security === 'none') return;
  const fingerprint = p.fp || 'chrome';
  check(['chrome','firefox','safari','ios','android','edge','360','qq','random'].includes(fingerprint),
    '不支持指定的客户端指纹 fp。');
  check(!p.insecure || ['0','1','true','false'].includes(p.insecure), '证书验证参数应为 0、1、true 或 false。');
  const insecure = ['1','true'].includes(p.insecure);
  check(!insecure || target !== 'xray', 'Xray 不支持关闭证书验证。');
  check(!insecure || security !== 'reality', 'REALITY 无法使用跳过证书验证选项。');
  const alpn = p.alpn ? p.alpn.split(',').map(item => item.trim()) : type === 'h2' ? ['h2'] : undefined;
  check(!alpn || alpn.every(Boolean), '请检查 ALPN 列表。');
  check(!p.sni || !/[\s,/]/.test(p.sni), 'sni 应为单个主机名。');
  const tls = { security, name: p.sni || server, fingerprint, alpn, insecure: insecure || undefined };
  if (security === 'reality') {
    check(/^[\w-]{43}=?$/.test(p.pbk || ''), 'REALITY 需要有效的 32 字节 Base64URL 公钥 pbk。');
    check(/^(?:[a-f0-9]{2}){0,8}$/i.test(p.sid || ''), 'sid 须为偶数位十六进制，最多 16 位。');
    tls.key = p.pbk.slice(0, 43);
    tls.id = p.sid || '';
  }
  return tls;
}

function parseLink(line, target) {
  check(!/^https?:\/\//i.test(line), '请粘贴订阅返回的内容，无法直接转换订阅网址。');
  check(/^vless:\/\//i.test(line), '请输入以 vless:// 开头的节点链接。');
  check(URL.canParse(line) && !/[\r\n\t]/.test(line), '链接无效，请检查服务器和端口。');
  const url = new URL(line);
  check(!url.password && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(url.username),
    'UUID 格式无效，请检查 @ 前面的标识。');
  check(!url.pathname || url.pathname === '/', '请使用 path 参数指定传输路径。');
  check(url.hostname && Number(url.port) > 0, '请提供服务器地址和 1 至 65535 之间的端口。');
  const server = url.hostname.replace(/^\[|\]$/g, '');
  check(!server.includes('%') && !/[\\\s]/.test(server), '服务器地址无效。');
  let name;
  try {
    name = decodeURIComponent(url.hash.slice(1)).trim();
  } catch {
    throw new Error('节点名称的 URL 编码无效。');
  }
  check(!/[\x00-\x1f\x7f]/.test(name), '节点名称含有控制字符。');
  const p = parameters(url);
  check(!p.encryption || p.encryption === 'none', '仅支持 encryption=none。');
  check(!p.packetencoding || ['xudp','packetaddr'].includes(p.packetencoding), '数据包编码仅支持 xudp 和 packetaddr。');
  const net = parseTransport(p, target);
  const tls = parseSecurity(p, target, server, net.type);
  return {
    name: name || url.host, uuid: url.username, server, port: Number(url.port), net, tls,
    flow: p.flow || undefined, packet: p.packetencoding || undefined
  };
}

function subscription(text) {
  if (text.includes('://')) return text;
  try {
    const base64 = text.replace(/\s/g, '').replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (decoded.includes('://')) return decoded;
  } catch {
    // 对普通文本保留原始行号，逐行给出提示。
  }
  return text;
}

export function parseNodes(input, target) {
  const nodes = [];
  const messages = [];
  const names = new Set(['Proxy', 'DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'GLOBAL', 'direct', 'block']);
  const suffixes = new Map();
  let skipped = 0;
  subscription(input).split(/\r\n?|\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const report = (text, error = false) => messages.push({ line: index + 1, text, error });
    try {
      const node = parseLink(line.trim(), target);
      const base = node.name;
      let n = suffixes.get(base) || 1;
      while (names.has(node.name)) node.name = base + ' (' + ++n + ')';
      suffixes.set(base, n);
      names.add(node.name);
      nodes.push(node);
      if (!node.tls) report('节点未启用 TLS，请确认传输安全设置。');
      if (node.tls?.insecure) report('节点关闭了证书验证，存在被冒充的风险。');
      if (target === 'xray' && node.packet) report('Xray 由内核管理数据包编码，无法单独指定 packetEncoding。');
    } catch (error) {
      skipped++;
      report(error.message, true);
    }
  });
  return { nodes, skipped, messages };
}
