// 仅序列化下方固定键名的配置结构。外部字符串用双引号转义，避免 YAML 的隐式类型转换。
function yaml(value, indent = '') {
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return value.map(item => '- ' + yaml(item, indent + '  ')).join('\n' + indent);
  }
  return Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .map(([key, item]) => {
      const nested = typeof item === 'object';
      return key + ':' + (nested ? '\n' + indent + '  ' : ' ') + yaml(item, indent + '  ');
    }).join('\n' + indent);
}

function mihomoProxy({ name, server, port, uuid, net, tls, flow, packet }) {
  const proxy = { name, type: 'vless', server, port, uuid, udp: true, flow, 'packet-encoding': packet };
  if (tls) {
    proxy.tls = true;
    proxy.servername = tls.name;
    proxy.alpn = tls.alpn;
    proxy['client-fingerprint'] = tls.fingerprint;
    proxy['skip-cert-verify'] = tls.insecure;
    if (tls.key) proxy['reality-opts'] = { 'public-key': tls.key, 'short-id': tls.id };
  }
  proxy.network = net.type;
  const { path, host, mode } = net;
  switch (net.type) {
    case 'ws':
    case 'httpupgrade':
      proxy.network = 'ws';
      proxy['ws-opts'] = {
        path, headers: host ? { Host: host } : undefined,
        'max-early-data': net.early, 'early-data-header-name': net.header,
        'v2ray-http-upgrade': net.type === 'httpupgrade' || undefined
      };
      break;
    case 'grpc':
      if (net.service) proxy['grpc-opts'] = { 'grpc-service-name': net.service };
      break;
    case 'h2':
      proxy['h2-opts'] = { host: net.hosts, path };
      break;
    case 'xhttp':
      proxy['xhttp-opts'] = { path, host, mode };
      break;
  }
  return proxy;
}

function mihomo(nodes, cn) {
  const proxies = nodes.map(mihomoProxy);
  const names = proxies.map(proxy => proxy.name);
  const rules = cn ? ['GEOIP,LAN,DIRECT,no-resolve', 'GEOIP,CN,DIRECT'] : [];
  return yaml({
    mode: 'rule',
    proxies,
    'proxy-groups': [{ name: 'Proxy', type: 'select', proxies: [...names, 'DIRECT'] }],
    rules: [...rules, 'MATCH,Proxy']
  }) + '\n';
}

function singboxOutbound({ name, server, port, uuid, net, tls, flow, packet }) {
  const outbound = { type: 'vless', tag: name, server, server_port: port, uuid, flow, packet_encoding: packet };
  if (tls) {
    outbound.tls = {
      enabled: true, server_name: tls.name, insecure: tls.insecure, alpn: tls.alpn,
      utls: { enabled: true, fingerprint: tls.fingerprint }
    };
    if (tls.key) outbound.tls.reality = { enabled: true, public_key: tls.key, short_id: tls.id };
  }
  const { type, path, host } = net;
  switch (type) {
    case 'ws':
      outbound.transport = {
        type, path, headers: host ? { Host: host } : undefined,
        max_early_data: net.early, early_data_header_name: net.header
      };
      break;
    case 'httpupgrade':
      outbound.transport = { type, path, host };
      break;
    case 'grpc':
      outbound.transport = { type, service_name: net.service };
      break;
    case 'h2':
      outbound.transport = { type: 'http', host: net.hosts, path };
      break;
  }
  return outbound;
}

function singbox(nodes, cn) {
  const names = nodes.map(node => node.name);
  const selector = { type: 'selector', tag: 'Proxy', outbounds: [...names, 'direct'], default: names[0] };
  const route = { final: 'Proxy', auto_detect_interface: true };
  if (cn) {
    route.rules = [
      { action: 'sniff' },
      { ip_is_private: true, outbound: 'direct' },
      { rule_set: ['geosite-cn', 'geoip-cn'], outbound: 'direct' }
    ];
    route.rule_set = ['geosite', 'geoip'].map(source => ({
      type: 'remote', tag: source + '-cn', format: 'binary',
      url: 'https://raw.githubusercontent.com/SagerNet/sing-' + source + '/rule-set/' + source + '-cn.srs',
      download_detour: 'Proxy'
    }));
  }
  return {
    log: { level: 'info', timestamp: true },
    inbounds: [{ type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: 2080 }],
    outbounds: [selector, ...nodes.map(singboxOutbound), { type: 'direct', tag: 'direct' }],
    route
  };
}

function xrayOutbound({ name, server, port, uuid, net, tls, flow }) {
  const user = { id: uuid, encryption: 'none', flow };
  const settings = { vnext: [{ address: server, port, users: [user] }] };
  const streamSettings = { network: net.type, security: tls?.security || 'none' };
  if (tls) {
    const options = { serverName: tls.name, fingerprint: tls.fingerprint, alpn: tls.alpn };
    if (tls.key) {
      options.publicKey = tls.key;
      options.shortId = tls.id;
    }
    streamSettings[tls.security + 'Settings'] = options;
  }
  const { path, host, mode } = net;
  switch (net.type) {
    case 'ws': {
      const delimiter = path.includes('?') ? '&' : '?';
      const wsPath = net.early ? path + delimiter + 'ed=' + net.early : path;
      streamSettings.wsSettings = { path: wsPath, host };
      break;
    }
    case 'grpc':
      streamSettings.grpcSettings = { serviceName: net.service, multiMode: false };
      break;
    case 'xhttp':
      streamSettings.xhttpSettings = { path, host, mode };
      break;
    case 'httpupgrade':
      streamSettings.httpupgradeSettings = { path, host };
      break;
  }
  return { tag: name, protocol: 'vless', settings, streamSettings };
}

function xray(nodes, cn) {
  const listen = '127.0.0.1';
  const config = {
    log: { loglevel: 'warning' },
    inbounds: [
      { tag: 'socks-in', listen, port: 10808, protocol: 'socks', settings: { udp: true } },
      { tag: 'http-in', listen, port: 10809, protocol: 'http' }
    ],
    outbounds: [
      ...nodes.map(xrayOutbound),
      { tag: 'direct', protocol: 'freedom' },
      { tag: 'block', protocol: 'blackhole' }
    ]
  };
  if (cn) {
    config.routing = {
      domainStrategy: 'IPIfNonMatch',
      rules: [
        { type: 'field', ip: ['geoip:private', 'geoip:cn'], outboundTag: 'direct' },
        { type: 'field', domain: ['geosite:cn'], outboundTag: 'direct' }
      ]
    };
  }
  return config;
}

export function formatConfig(nodes, target, cn) {
  if (!nodes.length) return '';
  if (target === 'mihomo') return mihomo(nodes, cn);
  const config = target === 'singbox' ? singbox(nodes, cn) : xray(nodes, cn);
  return JSON.stringify(config, null, 2) + '\n';
}
