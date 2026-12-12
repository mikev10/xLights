const fs=require('fs');
eval(fs.readFileSync(__dirname+'/pic.js','utf8')+';globalThis.buildPic=buildPic');
eval(fs.readFileSync(__dirname+'/pic2.js','utf8')+';globalThis.buildPic2=buildPic2');
const ORDER=["Off","On","Adjust","Bars","Butterfly","Candle","Circles","Color Wash","Curtain","DMX","Duplicate","Faces","Fan","Fill","Fire","Fireworks","Galaxy","Garlands","Glediator","Guitar","Kaleidoscope","Life","Lightning","Lines","Liquid","Marquee","Meteors","Morph","Moving Head","Music Effect","Piano","Pictures","Pinwheel","Plasma","Ripple","Servo","Shader","Shape","Shimmer","Shockwave","SingleStrand","Sketch","Snowflakes","Snowstorm","Spirals","Spirograph","State","Strobe","Tendril","Text","Tree","Twinkle","Video","VU Meter","Warp","Wave"];
const icon=(n,l)=>({n,l}),f=(d,c)=>[d,c,'none',1.5],s=(d,c,w)=>[d,'none',c,w||1.5];
const m={};for(const i of buildPic(icon,f,s))m[i.n]=i;for(const i of buildPic2(icon,f,s))m[i.n]=i;
const all=ORDER.map(n=>{if(!m[n])throw new Error('missing '+n);return m[n]});
module.exports={all,defs:fs.readFileSync(__dirname+'/defs.html','utf8')};
if(require.main===module){
const svg=(i,z)=>`<svg width="${z}" height="${z}" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${i.l.map(L=>`<path d="${L[0]}" fill="${L[1]}" stroke="${L[2]}" stroke-width="${L[3]}"/>`).join('')}</svg>`;
fs.writeFileSync(__dirname+'/preview.html',`<body style="margin:0;background:#0a0a0a;color:#ccc;font:12px sans-serif">${module.exports.defs}<div style="display:grid;grid-template-columns:repeat(8,150px);gap:10px;padding:20px">${all.map(i=>`<div style="height:140px;background:#111;border:1px solid #262626;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px"><div style="display:flex;align-items:flex-end;gap:10px">${svg(i,88)}${svg(i,22)}</div>${i.n}</div>`).join('')}</div>`);
console.log(all.length,Math.max(...all.map(i=>i.l.length)));}
