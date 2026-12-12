function buildPic2(icon, f, s) {
function c(x, y, r) { return 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + (2 * r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + (-2 * r) + ' 0'; }
function rr(x, y, w, h, r) { return 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + r + 'h' + (2 * r - w) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + (-r) + 'v' + (2 * r - h) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + (-r) + 'z'; }
function sp(x, y, r) { var k = r * 0.26; return 'M' + x + ' ' + (y - r) + 'L' + (x + k) + ' ' + (y - k) + 'L' + (x + r) + ' ' + y + 'L' + (x + k) + ' ' + (y + k) + 'L' + x + ' ' + (y + r) + 'L' + (x - k) + ' ' + (y + k) + 'L' + (x - r) + ' ' + y + 'L' + (x - k) + ' ' + (y - k) + 'z'; }
var U = function (n) { return 'url(#g' + n + ')'; };
function pt(r, a) { var q = a * Math.PI / 180; return (12 + r * Math.cos(q)).toFixed(2) + ' ' + (12 + r * Math.sin(q)).toFixed(2); }
function blades(odd) { var o = [], k; for (k = 0; k < 8; k++) if ((k % 2 === 1) === odd) { var a = k * 45 - 90; o.push('M' + pt(3.4, a - 10) + 'L' + pt(10.5, a - 15) + 'A10.5 10.5 0 0 1 ' + pt(10.5, a + 15) + 'L' + pt(3.4, a + 10) + 'z'); } return o.join(''); }
function twirl(m) { var o = [], k; for (k = 0; k < 6; k++) if (k % 3 === m) o.push('M' + pt(9.3, k * 60) + 'Q' + pt(7.5, k * 60 + 80) + ' 12 12'); return o.join(''); }
function arch(list, r) { return list.map(function (a) { var q = a * Math.PI / 180; return c(+(12 + 9.3 * Math.cos(q)).toFixed(2), +(18.5 - 9.3 * Math.sin(q)).toFixed(2), r); }).join(''); }
function pinch(y) { var m = (12 + (y - 12) * 0.42).toFixed(2); return 'M4.5 ' + y + 'C9.5 ' + y + ' 9.5 ' + m + ' 12 ' + m + 'S14.5 ' + y + ' 19.5 ' + y; }
function sPos(d) { var R = 4.6, L = R * 250 * Math.PI / 180, q;
if (d <= L) { q = 20 * Math.PI / 180 + d / R; return [12 + R * Math.cos(q), 7.4 - R * Math.sin(q)]; }
q = Math.PI / 2 - (d - L) / R; return [12 + R * Math.cos(q), 16.6 - R * Math.sin(q)]; }
function sDots(list, r) { return list.map(function (i) { var p = sPos(i * 40.14 / 11); return c(+p[0].toFixed(2), +p[1].toFixed(2), r); }).join(''); }
function el(cx, cy, rx, ry, deg) { var q = deg * Math.PI / 180, dx = rx * Math.cos(q), dy = rx * Math.sin(q); var p = (cx - dx).toFixed(2) + ' ' + (cy - dy).toFixed(2), e = (cx + dx).toFixed(2) + ' ' + (cy + dy).toFixed(2); return 'M' + p + 'A' + rx + ' ' + ry + ' ' + deg + ' 1 0 ' + e + 'A' + rx + ' ' + ry + ' ' + deg + ' 1 0 ' + p + 'z'; }
function cells(k) { var C = [[8.9, 8.6, 1], [15.1, 15.4, 1], [17.6, 6.6, .5], [6.4, 17.6, .5]], R = [[5.3, 3.5], [4.2, 2.6], [3.1, 1.8], [1.9, 1]]; return C.map(function (c0) { return el(c0[0], c0[1], +(R[k][0] * c0[2]).toFixed(2), +(R[k][1] * c0[2]).toFixed(2), -38); }).join(''); }
var PL = [[236, 72, 153], [249, 115, 22], [253, 224, 71], [34, 211, 238], [59, 130, 246], [139, 92, 246]];
function plasmaH(rx, ry) { var time = 1, s5 = Math.sin(time / 5), c3 = Math.cos(time / 3), s2 = Math.sin(time / 2), cx = rx + .5 * s5, cy = ry + .5 * c3;
var v = Math.sin(rx * 10 + time) + Math.sin(10 * (rx * s2 + ry * c3) + time) + Math.sin(Math.sqrt(50 * (cx * cx + cy * cy) + time)) + Math.sin(rx + time) + Math.sin((ry + time) / 2) + Math.sin((rx + ry + time) / 2) + Math.sin(Math.sqrt(rx * rx + ry * ry) + time);
return (Math.sin(v / 2 * Math.PI + 2 * Math.PI / 3) + 1) * .5; }
function plasmaIn(x, y) { var r = 4.5, ax = Math.max(3 + r - x, x - (21 - r), 0), ay = Math.max(3 + r - y, y - (21 - r), 0); return ax * ax + ay * ay <= r * r; }
function plasmaBand(k) { var N = 96, st = 18 / N, o = [], i, j, s0;
for (j = 0; j < N; j++) { s0 = -1; for (i = 0; i <= N; i++) { var x = 3 + (i + .5) * st, y = 3 + (j + .5) * st, on = i < N && plasmaIn(x, y) && Math.min(7, Math.floor(plasmaH((i + .5) / N, (j + .5) / N) * 8)) === k;
if (on && s0 < 0) s0 = i; if (!on && s0 >= 0) { o.push('M' + (3 + s0 * st).toFixed(3) + ' ' + (3 + j * st).toFixed(3) + 'h' + ((i - s0) * st).toFixed(3) + 'v' + st.toFixed(4) + 'h-' + ((i - s0) * st).toFixed(3) + 'z'); s0 = -1; } } }
return o.join(''); }
function plasmaCol(k) { var n = (k + .5) / 8 * (PL.length - 1), i = Math.floor(n), q = n - i, a0 = PL[i], b0 = PL[Math.min(PL.length - 1, i + 1)]; return '#' + a0.map(function (v, m) { return ('0' + Math.round(v + q * (b0[m] - v)).toString(16)).slice(-2); }).join(''); }
function dots(lit) { var o = [], i, j; for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) if (((i + j) % 2 === 0) === lit) o.push(c(5.5 + 6.5 * i, 5.5 + 6.5 * j, lit ? 2.4 : 2)); return o.join(''); }
var bulb = 'M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z', cap = 'M9.5 17h5v2a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1z';
var gl = function (col) { var o = [], i, j; for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) if ((i + j) % 4 === col) o.push(rr(3 + 4.75 * i, 3 + 4.75 * j, 3.75, 3.75, 0.8)); return o.join(''); };
var life = function (live) { var o = [], i, j, on = { '1,0': 1, '2,1': 1, '0,2': 1, '1,2': 1, '2,2': 1 }; for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) if (!!on[i + ',' + j] === live) o.push(rr(3 + 4.75 * i, 3 + 4.75 * j, 3.75, 3.75, 0.8)); return o.join(''); };
return [
icon('Off', [f(bulb, '#273244'), s(bulb, '#64748b', 1.2), f(cap, '#64748b'), s('M4 4l16 16', '#94a3b8', 1.6)]),
icon('Adjust', [s('M4 6h16M4 12h16M4 18h16', '#475569', 2), f(c(9, 6, 2.7), U('Red')), f(c(15.5, 12, 2.7), U('Green')), f(c(7.5, 18, 2.7), U('Blue'))]),
icon('Candle', [f(c(12, 6.5, 6.5), U('Glow')), f(rr(8.5, 11, 7, 10, 1.2), '#fde68a'), f(rr(8.5, 11, 2.2, 10, 1), '#fef9c3'), s('M12 11V9.3', '#78350f', 1.2), f('M12 2.5c1.6 2.1 2.7 3.3 2.7 4.9a2.7 2.7 0 0 1-5.4 0c0-1.6 1.1-2.8 2.7-4.9z', '#fb923c'), f('M12 5.6c.7 1 1.2 1.6 1.2 2.4a1.2 1.2 0 0 1-2.4 0c0-.8.5-1.4 1.2-2.4z', '#fef9c3')]),
icon('Circles', [f(c(8, 9, 5.2), U('Red')), f(c(16.2, 10.5, 4.6), U('Blue')), f(c(10.5, 16.5, 4.4), U('Green')), f(c(18.5, 18.5, 2), U('Gold'))]),
icon('Curtain', [f('M3 3h8.5c-.5 7-2.5 12-5.5 18H3z', U('Red')), f('M21 3h-8.5c.5 7 2.5 12 5.5 18H21z', U('Red')), s('M6.3 4.5c0 6-.6 10-1.6 14.5M17.7 4.5c0 6 .6 10 1.6 14.5', '#7f1d1d', 1), s('M2 3h20', '#fbbf24', 2.2)]),
icon('DMX', [f(c(12, 12, 9.5), U('Steel')), f(c(12, 12, 7), '#1e293b'), f(c(8.8, 10.2, 1.4) + c(15.2, 10.2, 1.4) + c(12, 15.3, 1.4), '#fbbf24'), f('M11 3.2h2v2h-2z', '#1e293b')]),
icon('Duplicate', [f(rr(8, 3, 13, 13, 2.5), '#1d4ed8'), f(rr(3, 8, 13, 13, 2.5), U('Blue')), s('M9.5 11.5v6M6.5 14.5h6', '#ffffff', 1.7)]),
icon('Faces', [f(c(12, 12, 9.5), U('Gold')), f(c(8.6, 10, 1.3) + c(15.4, 10, 1.3), '#422006'), f('M8 14a4 4 0 0 0 8 0z', '#7f1d1d'), f('M9.6 16.6a2.6 2.6 0 0 1 4.8 0a4 4 0 0 1-4.8 0z', '#fb7185')]),
icon('Fan', [f(blades(false), U('Gold')), f(blades(true), '#f97316'), f(c(12, 12, 1.900), '#f8fafc')]),
icon('Fill', [f(rr(5, 3, 14, 18, 2.5), '#1e293b'), f('M5 12.5h14v6a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18.5z', U('Blue')), s(rr(5, 3, 14, 18, 2.5), '#94a3b8', 1.4), s('M12 10V5.2M9.8 7.2L12 5l2.2 2.2', '#ffffff', 1.5)]),
icon('Galaxy', [f(c(12, 12, 11), U('GlowP')), s('M12 12c0-3.2 4.2-4.2 6.2-1.6s1 7.2-3.2 8.8', '#c4b5fd', 2.2), s('M12 12c0 3.2-4.2 4.2-6.2 1.6s-1-7.2 3.2-8.8', '#f9a8d4', 2.2), f(c(12, 12, 2.2), '#ffffff'), f(c(4, 5, .8) + c(20, 19, .8) + c(19.5, 4.5, .6) + c(4.5, 19.5, .6), '#ffffff')]),
icon('Garlands', [s('M2 5.5c4 7.5 16 7.5 20 0', '#16a34a', 2), f(c(5, 11.3, 2), U('Red')), f(c(9.7, 13.6, 2), U('Gold')), f(c(14.3, 13.6, 2), U('Blue')), f(c(19, 11.3, 2), '#f472b6'), s('M5 9.3v-.9M9.7 11.6v-.9M14.3 11.6v-.9M19 9.3v-.9', '#94a3b8', 1.2)]),
icon('Glediator', [f(gl(0), '#ef4444'), f(gl(1), '#fbbf24'), f(gl(2), '#22c55e'), f(gl(3), '#3b82f6')]),
icon('Guitar', [s('M13 11L20 4', '#92400e', 2.6), f(c(8.8, 15.4, 5.6) + c(12.3, 11.7, 3.6), U('Gold')), f(c(9.3, 14.9, 1.7), '#422006'), s('M19 3l2 2', '#e2e8f0', 3), s('M7.6 16.6L20 4', '#fef3c7', .6)]),
icon('Kaleidoscope', [f('M12 12L12 2.5L20.2 7.25z', '#f472b6'), f('M12 12L20.2 7.25L20.2 16.75z', '#a78bfa'), f('M12 12L20.2 16.75L12 21.5z', '#60a5fa'), f('M12 12L12 21.5L3.8 16.75z', '#22d3ee'), f('M12 12L3.8 16.75L3.8 7.25z', '#4ade80'), f('M12 12L3.8 7.25L12 2.5z', '#fbbf24')]),
icon('Life', [f(life(false), '#1e293b'), f(life(true), U('Green'))]),
icon('Lightning', [f('M7 13a4 4 0 0 1 .5-8a5 5 0 0 1 9.6 1A3.5 3.5 0 0 1 17 13z', U('Steel')), f('M12.5 10.5L9 16h3l-1.5 5.5l5-7h-3l2-4z', '#fbbf24')]),
icon('Lines', [s('M4.500 6L12.500 2.500', '#22d3ee26', 2.2), s('M3.500 9.500L16 3.500', '#22d3ee4d', 2.3), s('M3 13.500L19 5.500', '#22d3ee80', 2.4), s('M3.500 18.500L21 9.500', '#22d3ee55', 6.5), s('M3.500 18.500L21 9.500', '#22d3ee', 2.8), s('M3.500 18.500L21 9.500', '#ffffff', .8)]),
icon('Liquid', [f('M12 3c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-11z', U('Blue')), s('M9 14a3 3 0 0 0 2 3', '#ffffff', 1.2), f(c(19.5, 6, 1.3) + c(4.5, 8, 1.1), '#7dd3fc')]),
icon('Marquee', [f(rr(3, 5, 18, 14, 2.5), '#1e293b'), f(c(5.5, 7.5, 1.3) + c(14.2, 7.5, 1.3) + c(18.5, 12, 1.3) + c(9.8, 16.5, 1.3) + c(18.5, 16.5, 1.3), U('Gold')), f(c(9.8, 7.5, 1.3) + c(18.5, 7.5, 1.3) + c(5.5, 12, 1.3) + c(5.5, 16.5, 1.3) + c(14.2, 16.5, 1.3), '#fef9c3'), s('M9.3 12h5.4', '#f472b6', 2.2)]),
icon('Morph', [f('M4.500 9.500v5L19 20V4z', U('Morph')), s('M4.500 9v6', '#60a5fa', 2.200), s('M19 3.500v17', '#ffffff', 2.600)]),
icon('Moving Head', [f('M12.400 9.200L16 1L23.200 8.200L14.800 11.600z', U('Beam')), f(rr(6.5, 19, 11, 2.5, 1), '#64748b'), s('M7.500 19v-7M16.500 19v-7', '#94a3b8', 1.900), f(c(12, 12.200, 4.400), U('Steel')), f(c(13.500, 10.700, 2), '#fef9c3')]),
icon('Music Effect', [s('M9 17V5.5l10-2.5v12', '#f472b6', 2), f(c(6.6, 17, 2.6) + c(16.6, 15, 2.6), U('Pink'))]),
icon('Piano', [f(rr(3, 4.5, 18, 15, 1.8), '#f8fafc'), f('M12.4 13h4.1v6.5h-4.1z', U('Blue')), s('M7.5 5v14M12 5v14M16.5 5v14', '#94a3b8', .8), f('M6 4.5h3V13H6zM10.5 4.5h3V13h-3zM15 4.5h3V13h-3z', '#0f172a')]),
icon('Pictures', [f(rr(3, 4, 18, 16, 2.5), U('Blue')), f(c(8, 9, 2.1), '#fde047'), f('M3.3 18.3l5.7-6.3l3.5 3.5l3-3l5.2 5.8a2.5 2.5 0 0 1-2.2 1.7h-13a2.5 2.5 0 0 1-2.2-1.7z', U('Green'))]),
icon('Plasma', [0, 1, 2, 3, 4, 5, 6, 7].map(function (b) { return [plasmaBand(b), plasmaCol(b), plasmaCol(b), .12]; })),
icon('Ripple', [s('M3 14.5a9 4.5 0 1 0 18 0a9 4.5 0 1 0-18 0', '#1d4ed8', 1.5), s('M6.5 14.5a5.5 2.7 0 1 0 11 0a5.5 2.7 0 1 0-11 0', '#38bdf8', 1.8), f('M10 14.5a2 1 0 1 0 4 0a2 1 0 1 0-4 0', '#e0f2fe'), f('M12 2.5c1.3 1.7 2.2 2.8 2.2 4.1a2.2 2.2 0 0 1-4.4 0c0-1.3.9-2.4 2.2-4.1z', U('Blue'))]),
icon('Servo', [f(rr(4, 10.5, 13, 9.5, 1.8), '#334155'), f('M2 13.500h2v2.500H2zM17 13.500h2v2.500h-2z', '#64748b'), s('M10.500 10.500L4 5.200', '#ffffff40', 3), s('M10.500 10.500L17.500 4.500', '#f8fafc', 3), f(c(10.5, 10.5, 2.8), '#94a3b8'), s('M7.500 2.800a9 9 0 0 1 6.500-.300M12.300 .900l1.900 1.600l-2.200 1.200', '#fbbf24', 1.400)]),
icon('Shader', [f(c(12, 12, 9.5), U('Sphere')), f(c(8.8, 8, 1.7), '#ffffffcc')]),
icon('Shape', [f('M9 20.5s-6.3-4-6.3-8.4a3.3 3.3 0 0 1 6.3-1.5a3.3 3.3 0 0 1 6.3 1.5c0 4.4-6.3 8.4-6.3 8.4z', U('Red')), f('M17 2.5l1.3 3.1l3.3.3l-2.5 2.2l.8 3.2L17 9.6l-2.9 1.7l.8-3.2l-2.5-2.2l3.3-.3z', U('Gold')), s(c(19, 17.5, 2.4), '#60a5fa', 1.7)]),
icon('Shimmer', [f(rr(3, 3, 18, 18, 4.5), U('Blue')), f('M3 12L12 3h4L3 16z', '#ffffff59'), f('M10 21L21 10v4l-7 7z', '#ffffff38'), f(rr(6, 6.5, 1.6, 1.6, .3) + rr(10.5, 11.5, 1.6, 1.6, .3) + rr(17, 13.5, 1.6, 1.6, .3) + rr(12.5, 17.5, 1.6, 1.6, .3) + rr(9.5, 5, 1.3, 1.3, .3) + rr(5, 12, 1.3, 1.3, .3), '#ffffffb0'), f(sp(16.5, 7.5, 3.8), '#ffffff'), f(sp(7.5, 17, 2.5), '#ffffff')]),
icon('Sketch', [s('M3 18.5c3-5 5 3 8-2', '#f472b6', 1.9), f('M13.4 12.2l6-6a1.7 1.7 0 0 1 2.4 2.4l-6 6z', U('Gold')), f('M13.4 12.2l2.4 2.4l-3.9 1.5z', '#fef3c7'), f('M19.4 6.2a1.7 1.7 0 0 1 2.4 2.4l-.9.9l-2.4-2.4z', '#fb7185')]),
icon('Snowstorm', [s('M3 8h10a2.5 2.5 0 1 0-2.5-2.5', '#bae6fd', 1.7), s('M3 13h15a2.5 2.5 0 1 1-2.5 2.5', '#7dd3fc', 1.7), s('M3 18h7', '#e0f2fe', 1.7), f(sp(19, 6.5, 2.4) + sp(13.5, 19.5, 2), '#ffffff')]),
icon('Spirograph', [s('M3 12a9 4 0 1 0 18 0a9 4 0 1 0-18 0', '#f472b6', 1.4), s('M7.5 4.2a9 4 60 1 0 9 15.6a9 4 60 1 0-9-15.6', '#22d3ee', 1.4), s('M16.5 4.2a9 4 -60 1 0-9 15.6a9 4 -60 1 0 9-15.6', '#fbbf24', 1.4), f(c(12, 12, 1.2), '#ffffff')]),
icon('State', [f(rr(7, 2, 10, 20, 3.5), '#1e293b'), s(rr(7, 2, 10, 20, 3.5), '#64748b', 1.2), f(c(12, 6.8, 2.4), '#7f1d1d'), f(c(12, 12, 2.4), '#713f12'), f(c(12, 17.2, 4.5), U('GlowG')), f(c(12, 17.2, 2.4), '#4ade80')]),
icon('Tendril', [f('M3 20.500c1.500-4 1.500-7 3-10s3.500-4.500 4-8c.500 4-1 6-2.500 8.500S5.500 17 3 20.500z', '#fbbf24'), f('M3 21c5 .500 8.500-1 11-3.500s4.500-3.500 7.500-3.500c-3 1-4.500 2.500-6.500 4.500S9 22.500 3 21z', U('Pink')), f('M2.500 21c4-.500 6-3.500 7.500-7s2.500-5.500 5-6.500s4-1.500 5.500-4.500c-.800 3.500-2.500 5-5 6s-3 2.500-4.500 6S7.500 21.500 2.500 21z', U('Tendril')), s('M2.500 21c4-.500 6-3.500 7.500-7s2.500-5.500 5-6.500s4-1.500 5.500-4.500c-.800 3.500-2.500 5-5 6s-3 2.500-4.500 6S7.500 21.500 2.500 21z', U('Tendril'), 1.2)]),
icon('Tree', [f(rr(10.5, 18.5, 3, 3.5, .6), '#92400e'), f('M12 2.5l4.5 6h-9zM12 6.5l6 7H6zM12 11l7.5 8h-15z', U('Green')), f(c(10.2, 11.5, 1.1), '#f87171'), f(c(14.6, 15.8, 1.1), '#fde047'), f(c(9, 16.5, 1.1), '#60a5fa'), f(sp(12, 2.6, 2.2), '#fde047')]),
icon('Video', [f(rr(2.5, 4.5, 19, 15, 3), U('Violet')), f(c(12, 12, 5), '#ffffff33'), f('M10.2 8.6v6.8l5.8-3.4z', '#ffffff')]),
icon('VU Meter', [f(rr(3, 13, 3.6, 8, 1) + rr(7.8, 7, 3.6, 14, 1) + rr(12.6, 4, 3.6, 17, 1) + rr(17.4, 10, 3.6, 11, 1), U('VU'))]),
icon('Warp', [f(rr(3, 3, 18, 18, 4.5), U('StripesA')), f(c(12, 12, 7.6), U('StripesB')), f(c(12, 12, 5.1), U('StripesA')), f(c(12, 12, 2.6), U('StripesB')), s(c(12, 12, 7.6) + c(12, 12, 5.1) + c(12, 12, 2.6), '#ffffffb0', .7), f('M3 7.500a4.500 4.500 0 0 1 4.500-4.500h9a4.500 4.500 0 0 1 4.500 4.500v2.500H3z', U('Sheen'))]),
icon('SingleStrand', [s('M16.320 5.830A4.600 4.600 0 1 0 12 12A4.600 4.600 0 1 1 7.680 18.170', '#475569', .9), f(sDots([0, 1, 2, 3, 8, 9, 10, 11], 1.25), '#64748b'), f(sDots([4], 1.3), '#1d4ed8'), f(sDots([5], 1.4), '#3b82f6'), f(sDots([6], 1.5), '#93c5fd'), f(sDots([7], 3.8), U('GlowB')), f(sDots([7], 1.7), '#ffffff')]),
icon('Shockwave', [f(c(12, 12, 11), U('GlowP')), s(c(12, 12, 9.5), '#7c3aed', 1.5), s(c(12, 12, 6.5), '#e879f9', 2), s(c(12, 12, 3.5), '#fde047', 2.3), f(c(12, 12, 1.2), '#ffffff')])
];
}
