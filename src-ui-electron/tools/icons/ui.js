const fs=require('fs'),path=require('path');
const icon=(n,l)=>({n,l}),f=(d,c)=>[d,c,'none',1.5],s=(d,c,w)=>[d,'none',c,w||1.5],fs2=(d,c,sc,w)=>[d,c,sc,w];
function c(x,y,r){return 'M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+(2*r)+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0';}
function rr(x,y,w,h,r){return 'M'+(x+r)+' '+y+'h'+(w-2*r)+'a'+r+' '+r+' 0 0 1 '+r+' '+r+'v'+(h-2*r)+'a'+r+' '+r+' 0 0 1 '+(-r)+' '+r+'h'+(2*r-w)+'a'+r+' '+r+' 0 0 1 '+(-r)+' '+(-r)+'v'+(2*r-h)+'a'+r+' '+r+' 0 0 1 '+r+' '+(-r)+'z';}
function pt(r,a){var q=a*Math.PI/180;return (12+r*Math.cos(q)).toFixed(2)+' '+(12+r*Math.sin(q)).toFixed(2);}
function gear(){var o=[],k;for(k=0;k<8;k++){var a=k*45;o.push('M'+pt(6.5,a-13)+'L'+pt(10.3,a-9)+'L'+pt(10.3,a+9)+'L'+pt(6.5,a+13)+'z');}return o.join('');}
function star5(cx,cy,R,r){var o=[],k;for(k=0;k<10;k++){var q=(k*36-90)*Math.PI/180,rad=k%2?r:R;o.push((k?'L':'M')+(cx+rad*Math.cos(q)).toFixed(2)+' '+(cy+rad*Math.sin(q)).toFixed(2));}return o.join('')+'z';}
const U=n=>'url(#g'+n+')';
const lensRing=c(10.5,10.5,6.5), handle='M15.500 15.500L20.500 20.500';
const groups=[
['Playback',[
icon('Play',[f('M6.500 4.600v14.800a1.200 1.200 0 0 0 1.850 1l11.500-7.400a1.200 1.200 0 0 0 0-2L8.350 3.600a1.200 1.200 0 0 0-1.850 1z',U('Green'))]),
icon('Pause',[f(rr(5.5,4,4.8,16,1.4)+rr(13.7,4,4.8,16,1.4),U('Gold'))]),
icon('Stop',[f(rr(5,5,14,14,3),U('Red'))]),
icon('Back to start',[f(rr(4,5,3,14,1.2),'#93c5fd'),f('M20 5.600v12.800a1 1 0 0 1-1.600.800l-8.800-6.400a1 1 0 0 1 0-1.600l8.800-6.400a1 1 0 0 1 1.600.800z',U('Blue'))]),
icon('Jump to end',[f(rr(17,5,3,14,1.2),'#93c5fd'),f('M4 5.600v12.800a1 1 0 0 0 1.600.800l8.800-6.400a1 1 0 0 0 0-1.600L5.600 4.800A1 1 0 0 0 4 5.600z',U('Blue'))]),
icon('Step back',[f(rr(15.5,6,2.8,12,1.1),'#93c5fd'),f('M13 6.800v10.400a.900.900 0 0 1-1.450.700l-6.600-5.200a.900.900 0 0 1 0-1.400l6.600-5.200a.900.900 0 0 1 1.450.700z',U('Blue'))]),
icon('Step forward',[f(rr(5.7,6,2.8,12,1.1),'#93c5fd'),f('M11 6.800v10.400a.900.900 0 0 0 1.450.700l6.600-5.200a.900.900 0 0 0 0-1.400l-6.600-5.200a.900.900 0 0 0-1.450.700z',U('Blue'))]),
icon('Loop',[s('M5 11a7 7 0 0 1 12.500-4M19 13a7 7 0 0 1-12.500 4',U('Violet'),2.5),s('M18 2.800v4.500h-4.500M6 21.200v-4.500h4.500',U('Violet'),2.5)])]],
['File and edit',[
icon('Open show',[f('M3 6.500a2 2 0 0 1 2-2h4l2 2.500h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z','#b45309'),f('M3 10.500h18V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',U('Gold'))]),
icon('New sequence',[f('M6 3h8l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z','#f1f5f9'),f('M14 3l5 5h-5z','#cbd5e1'),f(c(16.5,17,4.6),U('Green')),s('M16.500 14.800v4.400M14.300 17h4.400','#ffffff',1.6)]),
icon('Save',[f('M4 6a2 2 0 0 1 2-2h10l4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',U('Blue')),f(rr(7.5,12.5,9,7.5,1),'#f8fafc'),f(rr(8,4,7,4.5,.8),'#1e3a8a')]),
icon('Undo',[s('M8 9h7a5 5 0 0 1 0 10h-4',U('Blue'),2.6),s('M9.500 4.500L5 9l4.500 4.500',U('Blue'),2.6)]),
icon('Redo',[s('M16 9H9a5 5 0 0 0 0 10h4',U('Blue'),2.6),s('M14.500 4.500L19 9l-4.500 4.500',U('Blue'),2.6)]),
icon('Cut',[s('M8.200 8.300L20 18M8.200 15.700L20 6','#cbd5e1',2),s(c(6,6.5,2.6)+c(6,17.5,2.6),U('Red'),2.2)]),
icon('Copy',[f(rr(8,3,12,14,2.2),'#94a3b8'),f(rr(4,7,12,14,2.2),'#f1f5f9'),s('M7 12h6M7 15.500h6','#94a3b8',1.3)]),
icon('Paste',[f(rr(5,4,14,17,2.5),'#b45309'),f(rr(7,7.5,10,11.5,1),'#f8fafc'),f(rr(8.5,2.5,7,4,1.3),'#cbd5e1'),s('M9.500 12h5M9.500 15h5','#94a3b8',1.2)]),
icon('Delete',[f('M6 8h12l-1 11.500a2 2 0 0 1-2 1.500H9a2 2 0 0 1-2-1.500z',U('Red')),f(rr(4.5,5,15,2.6,1.1),'#f87171'),f(rr(9.5,2.8,5,2.6,1),'#fca5a5'),s('M10 11.500v6M14 11.500v6','#ffffffb0',1.3)])]],
['Tools',[
icon('Select',[fs2('M6 3l12.500 9.500l-5.500 1l3 5.500l-2.500 1.300l-3-5.600L6.500 18.500z','#f8fafc','#334155',.8)]),
icon('Draw effect',[f('M4 20l1.200-4.500L16.500 4.200a1.800 1.800 0 0 1 2.600 0l.700.700a1.800 1.800 0 0 1 0 2.600L8.500 18.800z',U('Gold')),f('M4 20l1.200-4.500l3.300 3.300z','#fef3c7'),f('M15.300 5.400l3.300 3.300l1.200-1.200a1.800 1.800 0 0 0 0-2.600l-.700-.700a1.800 1.800 0 0 0-2.600 0z','#fb7185')]),
icon('Snap',[s('M6.500 6v6a5.500 5.500 0 0 0 11 0V6',U('Red'),4.6),s('M6.500 4.800v1.400M17.500 4.800v1.400','#f1f5f9',4.6)]),
icon('Lock',[s('M8 10.500V8a4 4 0 0 1 8 0v2.500','#cbd5e1',2.3),f(rr(5,10.5,14,10.5,2.5),U('Gold')),f(c(12,15.7,1.6),'#78350f')]),
icon('Zoom in',[f(c(10.5,10.5,6),'#60a5fa33'),s(handle,'#94a3b8',2.8),s(lensRing,U('Blue'),2.4),s('M10.500 7.800v5.400M7.800 10.500h5.400','#ffffff',1.7)]),
icon('Zoom out',[f(c(10.5,10.5,6),'#60a5fa33'),s(handle,'#94a3b8',2.8),s(lensRing,U('Blue'),2.4),s('M7.800 10.500h5.400','#ffffff',1.7)]),
icon('Zoom to fit',[s('M4 9V5.500A1.500 1.500 0 0 1 5.500 4H9M15 4h3.500A1.500 1.500 0 0 1 20 5.500V9M20 15v3.500a1.500 1.500 0 0 1-1.500 1.500H15M9 20H5.500A1.500 1.500 0 0 1 4 18.500V15',U('Blue'),2.4),f(rr(8,9,8,6,1.2),'#93c5fd')]),
icon('Search',[f(c(10.5,10.5,6),'#a78bfa33'),s(handle,'#94a3b8',2.8),s(lensRing,U('Violet'),2.4),s('M7.800 9.200a3 3 0 0 1 2-1.900','#ffffff',1.2)])]],
['Window',[
icon('Layout',[f(rr(3,4,18,16,2.5),'#1e293b'),f(rr(4.5,5.5,15,3,1),U('Green')),f(rr(4.5,10,6,8.5,1),U('Blue')),f(rr(12,10,7.5,8.5,1),U('Violet'))]),
icon('House preview',[f('M5 11h14v9.500H5z','#334155'),f('M2.500 11.500L12 3.500l9.500 8z',U('Red')),f(rr(6.5,13.2,2.8,2.8,.4)+rr(14.7,13.2,2.8,2.8,.4),'#fde047'),f(rr(10.5,14.500,3,6,.5),'#92400e'),f(c(6,9.800,.9)+c(9,7.200,.9)+c(12,4.700,.9)+c(15,7.200,.9)+c(18,9.800,.9),'#fef9c3')]),
icon('Own window',[f(rr(3,8,13,13,2.5),U('Blue')),f(rr(3,8,13,3,1.2),'#1e3a8a'),s('M12.500 11.500L20.500 3.500M15 3.500h5.500V9','#f8fafc',2.2)]),
icon('Help',[f(c(12,12,9.5),U('Violet')),s('M9.300 9.300a2.800 2.800 0 1 1 4.200 2.500c-.900.600-1.500 1.200-1.500 2.200','#ffffff',2.2),f(c(12,17.3,1.25),'#ffffff')]),
icon('Settings',[f(gear(),U('Steel')),f(c(12,12,7.4),U('Steel')),f(c(12,12,3),'#1e293b')]),
icon('Rendering',[s(c(12,12,8.5),'#334155',3),s('M12 3.500a8.500 8.500 0 0 1 8.500 8.500',U('Green'),3)]),
icon('Warning',[fs2('M12 4l9 15.500H3z','#fbbf24','#fbbf24',2),s('M12 10v4.500','#422006',2),f(c(12,17.2,1.1),'#422006')]),
icon('Info',[f(c(12,12,9.5),U('Blue')),s('M12 11v6','#ffffff',2.3),f(c(12,7.4,1.35),'#ffffff')])]],
['Timeline rows',[
icon('Model',[f(star5(12,12.5,9.5,4),U('Gold'))]),
icon('Group',[f(rr(9.5,3,11.5,11.5,2.5),U('Green')),f(rr(3,6.5,11.5,11.5,2.5),U('Blue')),f(rr(8,11,11.5,10.5,2.5),U('Violet'))]),
icon('Submodel',[f(rr(3,3,18,18,4),'#334155'),f(rr(11.5,11.5,7.5,7.5,2),U('Gold'))]),
icon('Strand',[s('M2.500 12h19','#475569',1.2),f(c(5,12,2),'#f87171'),f(c(9.7,12,2),'#fbbf24'),f(c(14.3,12,2),'#4ade80'),f(c(19,12,2),'#60a5fa')]),
icon('Timing track',[s('M4 5.500v12M9 10v7.500M14 5.500v12M19 10v7.500','#f8fafc',1.9),s('M3 18.500h18','#22d3ee',2.2)]),
icon('Audio',[s('M4 10v4M7.200 7v10M10.400 4v16M13.600 8v8M16.800 5.500v13M20 10v4',U('Violet'),2.2)]),
icon('Add layer',[s('M4 13l8 4l8-4','#60a5fa',1.9),f('M12 3.500l8 4l-8 4l-8-4z',U('Blue')),f(c(17.5,18,4.2),U('Green')),s('M17.500 16v4M15.500 18h4','#ffffff',1.5)]),
icon('Show or hide',[f('M2.500 12s3.500-6.500 9.500-6.500s9.500 6.500 9.500 6.500s-3.500 6.500-9.500 6.500S2.500 12 2.500 12z','#f1f5f9'),f(c(12,12,3.7),U('Blue')),f(c(12,12,1.6),'#0f172a')])]]
];
module.exports={groups};
if(require.main===module){
const defs=fs.readFileSync(path.join(__dirname,'defs.html'),'utf8');
const svg=(i,z)=>`<svg width="${z}" height="${z}" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${i.l.map(L=>`<path d="${L[0]}" fill="${L[1]}" stroke="${L[2]}" stroke-width="${L[3]}"/>`).join('')}</svg>`;
fs.writeFileSync(path.join(__dirname,'ui.html'),`<body style="margin:0;background:#0a0a0a;color:#ccc;font:12px sans-serif">${defs}<div style="padding:16px">${groups.map(g=>`<div style="margin:6px 0 4px;color:#fff;font-size:14px">${g[0]}</div><div style="display:grid;grid-template-columns:repeat(9,132px);gap:8px">${g[1].map(i=>`<div style="height:104px;background:#111;border:1px solid #262626;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px"><div style="display:flex;align-items:flex-end;gap:8px">${svg(i,56)}${svg(i,20)}</div>${i.n}</div>`).join('')}</div>`).join('')}</div>`);
console.log(groups.reduce((a,g)=>a+g[1].length,0),Math.max(...groups.flatMap(g=>g[1].map(i=>i.l.length))));}
