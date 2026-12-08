'use strict';
const TrackArt=(()=>{
const textures=['rata.webp'].map(url=>{let im=new Image();im.src=url;return im});
// The old track has decorative dashes inside the two driving lines.
// Reuse nearby bare asphalt and paint a single, continuous dashed centre line.
let twoLaneRoad;
const ready=Promise.all(textures.map(im=>im.decode())).then(()=>{
  const img=textures[0],tile=document.createElement('canvas');
  tile.width=img.naturalWidth;tile.height=img.naturalHeight;
  const g=tile.getContext('2d');g.drawImage(img,0,0);
  for(const s of [-1,1]){
    g.drawImage(img,760+s*124-7,0,14,tile.height,760+s*148-7,0,14,tile.height);
  }
  g.fillStyle='rgba(248,248,235,.84)';
  for(let y=2;y<3602;y+=144)g.fillRect(756,y+30,8,78);
  twoLaneRoad=tile
});
const paints=[
 ['#440d14','#91101b','#d21724','#f52b35','#ff635c','#ffaaa0'],
 ['#041c49','#074594','#006bdd','#178bf7','#51b6ff','#a2e3ff'],
 ['#713211','#a85b03','#ec9700','#ffbe05','#ffdf36','#fff6a0']
];
function auto(id,air=false){
 const cv=document.createElement('canvas');cv.width=320;cv.height=540;
 const c=cv.getContext('2d');c.scale(2,2);c.translate(80,134);
 const [shade,deep,base,body,bright,shine]=paints[id];
 const g=(x,y,u,v,...colors)=>{const a=c.createLinearGradient(x,y,u,v);colors.forEach((v,i)=>a.addColorStop(i/(colors.length-1),v));return a};
 const grad=(w,...colors)=>g(-w,0,w,0,...colors);
 const paint=(path,color,stroke,w=1)=>{const p=new Path2D(path);if(color){c.fillStyle=color;c.fill(p)}if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke(p)}};
 const both=fn=>{for(let k of [-1,1]){c.save();c.scale(k,1);fn();c.restore()}};
 const metal=grad(53,shade,base,bright,body,body,base,deep,shade),dark='#0b131b';
 const shell='M0 -111 Q29 -111 40 -105 C52 -100 53 -78 53 -59 Q53 -43 50 -30 L49 25 C51 41 55 49 55 68 L52 93 Q51 105 40 109 Q0 116 -40 109 Q-51 105 -52 93 L-55 68 C-55 49 -51 41 -49 25 L-50 -30 Q-53 -43 -53 -59 C-53 -78 -52 -100 -40 -105 Q-29 -111 0 -111Z';
 if(!air){
 c.save();c.shadowColor='#080c11ba';c.shadowBlur=22;c.shadowOffsetX=14;c.shadowOffsetY=19;paint(shell,'#04070b');c.restore();
 c.save();c.shadowColor='#090d14e0';c.shadowBlur=7;c.shadowOffsetY=4;paint(shell,dark,dark,5);c.restore();
 }
 both(()=>{
   paint('M43 -80 L54 -75 L54 -52 L44 -43 M43 45 L56 49 L56 78 L44 81',dark);
   paint('M47 -29 Q52 -25 63 -34 Q69 -35 67 -25 L53 -20 L46 -17Z',dark);
   paint('M52 -29 Q68 -39 67 -28 Q59 -25 54 -25Z',g(55,-34,57,-25,shine,body,deep));
 });
 paint(shell,metal,'#101720',1.8);
 paint('M-42 -102 Q-22 -110 0 -110 Q22 -110 42 -102 L32 -95 Q0 -101 -32 -95Z',g(0,-110,0,-94,deep,bright,body));
 paint('M-22 -108 Q0 -111 22 -108 L17 -104 L-17 -104Z',dark);
 paint('M-36 -91 Q0 -104 36 -91 L37 -48 Q0 -35 -37 -48Z',g(-8,-105,8,-39,bright,body,base,deep),deep,1);
 both(()=>{
   paint('M30 -94 Q45 -101 47 -90 L49 -64 Q48 -49 38 -39 L34 -46Z',g(31,0,50,0,base,shine,bright,base,deep));
   paint('M47 -84 Q52 -68 48 -46 L44 -23 L44 34 Q54 55 49 78 L42 91 L40 43 L42 -43Z',g(39,0,51,0,deep,body,bright,deep));
   paint('M28 -99 C37 -103 48 -101 47 -85 Q37 -86 32 -91Z',dark,'#ffffff8c',1);
   paint('M31 -98 Q44 -102 46 -88 L39 -91Z',g(34,-99,38,-90,'#e1faff','#7f9eaf','#273647'));
   paint('M32 -97 Q44 -100 45 -89',null,'#f4fcff',2.4);
   paint('M21 -90 L28 -86 L34 -57 L31 -57Z','#ffffff41');
   paint('M15 -72 Q19 -76 24 -76 L27 -62 L17 -65Z',deep);
   for(let j=0;j<3;j++){c.save();c.translate(0,j*3);paint('M16 -72 L24 -73 L25 -71 L17 -70Z','#11151e');c.restore()}
   paint('M40 -73 L44 -76 L42 -54 L39 -50Z','#231c2488');
   paint('M46 7 L52 31 L48 50 L41 48Z',shade);
   paint('M48 22 L51 31 L47 47 L45 40Z','#0a131c');
   paint('M45 37 Q54 46 53 73 Q53 89 43 99 L37 89Z',g(39,0,54,0,base,bright,body,deep));
 });
 paint('M-39 -44 Q0 -61 39 -44 Q45 -31 43 10 L41 38 Q34 69 23 78 L-23 78 Q-34 69 -41 38 L-43 10 Q-45 -31 -39 -44Z',dark,deep,2);
 paint('M-38 -42 Q0 -59 38 -42 L31 -14 Q0 -20 -31 -14Z',g(-20,-53,-10,-11,'#172636','#325067','#607990','#2c4056','#111c2a'),'#060f18',2);
 paint('M-37 -41 Q-11 -52 20 -47 L-29 -18 L-32 -18Z','#e7f6ff21');
 paint('M-38 -42 Q0 -59 38 -42',null,'#c7e7fa9c',1.7);
 paint('M-28 43 Q0 47 28 43 L34 65 Q0 80 -34 65Z',g(-30,43,20,73,'#162530','#34485c','#152330','#0a121b'),'#080f17',2);
 for(let i=0;i<5;i++){c.save();c.translate(0,4*i);paint('M-28 47 Q0 54 28 47',null,'#8ba4b345',1);c.restore()}
 both(()=>{
   paint('M40 -35 Q45 -4 40 32 L32 48 L32 -6Z',g(31,0,44,0,'#192934','#374e60','#07131d','#25394a'));
   paint('M41 -32 Q47 -4 41 35 L34 51',null,bright,2);
   paint('M32 13 L42 11 L42 15 L32 17Z',dark);
   paint('M47 -12 L47 2',null,'#fffffd80',1.8);
   paint('M45 5 L47 17',null,deep,2.4);
   paint('M38 -41 Q33 -32 29 -15 L31 37 Q34 59 41 74 L32 73 L25 31 L26 -13Z',metal);
 });
 paint('M-31 -11 Q-28 -18 0 -18 Q28 -18 31 -11 L30 37 Q28 46 0 46 Q-28 46 -30 37Z',grad(31,deep,bright,body,body,base,deep),shade,1);
 paint('M-29 -9 Q-29 -17 0 -16 Q23 -16 29 -11 Q0 -15 -25 -8 L-27 31Z','#ffffff5e');
 paint('M-41 70 Q0 79 41 70 L49 96 Q0 108 -49 96Z',g(0,72,0,104,base,body,deep));
 both(()=>{
   const stripe=grad(10,'#dedfd9','#fffef7','#dddddb');
   paint('M2 -101 L9 -101 L10 -53 L2 -53Z M2 -17 L10 -17 L10 45 L2 45Z M2 75 L10 74 L10 97 L2 97Z',stripe);
   paint('M13 -101 L14 -101 L15 -53 L14 -53Z M13 -17 L14 -17 L14 44 L13 44Z M13 74 L14 74 L14 97 L13 97Z','#fffbecba');
   paint('M45 89 L34 95 L13 96 L15 102 L40 101 L49 96Z',dark);
   paint('M45 92 L39 98 L17 99',null,'#ff3341',3);
   paint('M44 93 L38 97 L18 98',null,'#ffb4a1',1);
   paint('M25 108 L36 107 L35 112 L25 113Z','#9a9c9b',dark,2);
 });
 paint('M-49 78 Q0 84 49 78 L50 88 Q0 95 -50 88Z',g(0,78,0,91,'#101b25','#434d58','#080e13'),dark,1);
 paint('M-47 80 Q0 86 47 80',null,'#93a2a984',1.2);
 paint('M-51 76 L-47 78 L-48 92 L-52 90Z M51 76 L47 78 L48 92 L52 90Z',deep,dark,1);
 paint('M-16 106 L16 106 L13 112 L-13 112Z','#11171f');
 return cv
}
// Alternate bodies use the same axle locations, lane clearance and turbo
// outlets. All three are rendered at full size for the garage and on the road.
function customBody(id,kind,air){
 const cv=document.createElement('canvas');cv.width=320;cv.height=540;
 const c=cv.getContext('2d');c.scale(2,2);c.translate(80,134);
 const [shade,deep,base,body,bright,shine]=paints[id],ink='#08121c',steel='#728192',ivory='#f4f4ec';
 const grad=(x,y,u,v,...colors)=>{const a=c.createLinearGradient(x,y,u,v);colors.forEach((v,i)=>a.addColorStop(i/(colors.length-1),v));return a};
 const metal=w=>grad(-w,0,w,0,deep,bright,shine,body,body,base,deep);
 function path(d,fill,line,width=1){const p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p)}if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke(p)}}
 function box(x,y,w,h,r,fill,line,width=1){const p=new Path2D();p.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill(p);if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke(p)}}
 function disk(x,y,r,fill,line,width=1){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke()}}
 function both(fn){for(let k of [-1,1]){c.save();c.scale(k,1);fn();c.restore()}}
 function shadow(fn){if(!air){c.save();c.shadowColor='#03080ee3';c.shadowBlur=18;c.shadowOffsetX=13;c.shadowOffsetY=17;fn();c.restore()}}
 function tires(w,y,h,fat){
  const x=54-w/2;
  box(x-w/2,y-h/2,w,h,4,grad(x-w/2,0,x+w/2,0,'#06080a','#29303a','#171d23','#454953','#0b0e13'),ink,2);
  if(fat)for(let i=-h/2+3;i<h/2;i+=5){box(x-w/2+1,y+i,w*.45,2,1,'#0c1015');box(x+1,y+i+2,w*.4,2,1,'#121820')}
  else{for(let i of [-5,5])box(x+i,y-h/2+2,1,h-4,0,'#0a1119aa');box(x+w/2-3,y-h/2+2,1.3,h-4,0,bright)}
 }
 if(kind===1){
  shadow(()=>{box(-20,-109,40,216,9,ink);box(-49,-111,98,19,4,ink);box(-41,84,82,27,3,ink);
    box(-39,-17,78,82,12,ink);both(()=>{box(34,-88,23,42,4,ink);box(29,48,29,44,4,ink)})});
  box(-13,-100,26,202,5,'#18212b',ink,3);
  both(()=>{
    for(const s of [-1,1]){
     path('M7 '+(s*44)+' L45 '+(s*71)+' L45 '+(s*76)+' L7 '+(s*55)+'Z','#151c26',ink,2);
     path('M9 '+(s*86)+' L42 '+(s*63)+' L46 '+(s*67)+' L10 '+(s*91)+'Z','#394350',ink,2);
     path('M14 '+(s*65)+' H45',null,ink,4)
    }
    tires(22,-70,38,false);tires(26,69,44,false);
  });
  box(-47,-110,94,20,3,'#151e2a',ink,2);
  box(-46,-109,92,8,2,metal(48));
  both(()=>{
    path('M12 -98 L46 -101 L47 -95 L14 -93Z',ivory);
    box(46,-113,5,26,2,base,ink,1.3);
    path('M9 -97 L15 -46 Q17 -30 28 -21 L32 -2 L13 48 L3 72 L2 -97Z',grad(0,-100,0,45,bright,body,deep,shade),deep,1);
    path('M20 -28 Q39 -25 41 -11 L39 39 L18 71 L10 23Z',grad(14,0,40,0,shade,base,bright,deep),ink,2);
    path('M20 -23 Q38 -25 38 -10 L25 -7Z',ink,shine,1);
    path('M40 1 L38 16 L22 38 L24 26Z',ivory);
    path('M17 -26 L39 -33',null,ink,3);
    box(33,-37,12,6,2,bright,ink,1.5);
    for(let i=0;i<4;i++)path('M23 '+(i*4-1)+' l10 -3',null,shade,2)
  });
  path('M-7 -110 H7 L15 -35 Q26 -6 20 24 L12 76 H-12 L-20 24 Q-26 -6 -15 -35Z',metal(20),shade,1.2);
  path('M-3 -108 H3 L5 -34 H-5Z',ivory);
  path('M-10 -66 L0 -59 L10 -66 L10 -60 L0 -53 L-10 -60Z',ink);
  box(-15,-29,30,55,14,ink,bright,2);
  path('M-13 1 C-21 -31 21 -31 13 1 Q0 -11 -13 1Z',grad(-10,-24,8,0,'#8dcbe2','#30516d','#111c28'));
  disk(0,7,10,'#f1f3f5');disk(0,6,8,grad(-6,-2,6,14,shine,body,deep));
  path('M-7 4 Q0 -3 7 4 L8 8 Q0 4 -8 8Z',ink);
  path('M-17 15 Q-22 -13 0 -18 Q22 -13 17 15 M0 -18 V-27',null,'#050b10',4);
  path('M-15 24 Q0 13 15 24 L7 79 L0 88 L-7 79Z',metal(16),deep,1.5);
  path('M-11 27 Q0 19 11 27 L6 36 H-6Z',ink,bright);
  path('M-3 40 H3 L2 77 H-2Z',ivory);
  both(()=>box(13,79,6,27,1,ink,steel));
  box(-40,86,80,22,3,grad(0,86,0,108,bright,body,deep,ink),ink,2);
  box(-36,92,72,5,1,ivory);
  both(()=>box(37,82,5,30,2,base,ink,2));
  box(-5,105,10,5,1,'#ff3344',ink);
 }else{
  shadow(()=>{box(-52,-103,104,210,15,ink);both(()=>{box(40,-88,19,52,4,ink);box(40,40,19,52,4,ink)})});
  box(-48,-105,96,212,11,ink,ink,2);
  both(()=>{tires(20,-68,51,true);tires(20,66,51,true);box(38,-41,13,79,4,'#212a33',ink,2);
    for(let j=0;j<12;j++)box(46,-33+j*6,4,2,0,'#5e6772')});
  box(-40,-109,80,11,3,grad(0,-109,0,-98,'#a8b4bc','#35414f',ink),ink,2);
  box(-46,-100,92,199,9,metal(46),ink,2);
  box(-37,-96,74,56,7,grad(0,-96,0,-40,bright,body,base,deep),shade,1.6);
  box(-24,-94,48,43,4,metal(32),base);
  box(-15,-71,30,12,3,ink,deep,2);box(-12,-70,24,3,1,steel);
  both(()=>{
    for(let y of [-93,40]){
      box(38,y,15,49,6,grad(37,0,54,0,deep,body,bright,base,deep),ink,1.5);
      box(41,y+3,4,40,2,'#ffffff54');
    }
    box(27,-101,14,9,3,'#fffada',ink,1.6);box(29,-101,9,4,2,'#ffffff');
    box(40,-27,20,6,2,ink);box(52,-32,11,12,3,body,ink,2);
    path('M41 -32 L42 31 L33 39 L32 -16Z',grad(32,0,43,0,ink,'#5c7682',ink),ink,2);
    box(33,8,10,4,1,base);
    box(29,92,13,7,2,'#ff3737',ink,1.6)
  });
  box(-25,-102,50,6,1,ink);for(let i=-20;i<=20;i+=5)box(i,-101,2,4,1,steel);
  path('M-37 -42 Q0 -49 37 -42 L33 -14 H-33Z',grad(0,-44,0,-14,ink,'#638294','#243a50','#13212e'),ink,3);
  path('M-34 -40 H-14 L-30 -19Z','#b6ddf87a');
  box(-37,-17,74,78,7,metal(44),ink,2.4);
  box(-32,-13,64,69,4,'#202a33',ink,2);
  for(let i=-25;i<=25;i+=10)box(i,-9,4,61,1,'#485461');
  for(let j of [-7,36])box(-35,j,70,6,2,'#1c2430',ink,1.5);
  box(-32,-23,64,10,3,'#232a33',ink,2);
  for(let i=-26;i<=26;i+=13){disk(i,-18,5,ivory,ink,1.4);disk(i,-19,3,'#ffdc6a')}
  box(-25,1,50,30,4,grad(-25,0,25,30,bright,body,base),ink,1.6);
  both(()=>box(13,0,4,33,1,'#272c33'));
  box(-32,62,64,25,5,grad(0,62,0,87,ink,'#455968',ink),ink,2);
  box(-44,99,88,9,2,steel,ink,2);
  disk(0,85,25,'#10151d','#05090e',2);
  for(let j=0;j<20;j++){c.save();c.translate(0,85);c.rotate(j*Math.PI/10);box(-2.6,-26,5,7,1,'#393e44');c.restore()}
  disk(0,85,14,'#73808a',ink,2);disk(0,85,10,'#25313b');disk(0,85,5,bright,ink,1.5);
 }
 return cv
}
const bodies=[0,1,2].map(model=>[false,true].map(air=>[0,1,2].map(id=>model===0?auto(id,air):customBody(id,model,air))));
function portrait(canvas,id,model){
 canvas.width=320;canvas.height=540;
 canvas.getContext('2d').drawImage(bodies[model][0][id],0,0)
}

function makeBump(){
 const tile=document.createElement('canvas');tile.width=480;tile.height=108;
 const c=tile.getContext('2d');c.scale(2,2);c.translate(120,25);
 const bar=new Path2D();bar.roundRect(-101,-14,202,28,5);
 c.save();c.shadowColor='#080c14cf';c.shadowOffsetY=6;c.shadowBlur=10;c.fillStyle='#11151c';c.fill(bar);c.restore();
 c.save();c.clip(bar);
 c.fillStyle='#181b1e';c.fillRect(-102,-14,204,28);
 for(let x=-118;x<117;x+=29){
   c.fillStyle='#f9c82e';c.beginPath();c.moveTo(x,-14);c.lineTo(x+15,-14);c.lineTo(x+3,14);c.lineTo(x-12,14);c.fill();
 }
 const bevel=c.createLinearGradient(0,-14,0,14);
 for(const [k,col] of [[0,'#0009'],[.09,'#fff7'],[.23,'#fffae92e'],[.46,'#fff0'],[.8,'#0002'],[1,'#000d']])bevel.addColorStop(k,col);
 c.fillStyle=bevel;c.fillRect(-102,-14,204,28);c.restore();
 c.strokeStyle='#15171a';c.lineWidth=1.7;c.stroke(bar);
 for(let x=-94;x<=94;x+=47)for(const y of [-9,9]){
  c.beginPath();c.arc(x,y,1.3,0,2*Math.PI);c.fillStyle='#c9ccd0';c.fill();c.lineWidth=.6;c.stroke();
 }
 return tile
}
// Cached road markings are drawn in track units at every zoom.
function makeRoadItem(kind){
 const tile=document.createElement('canvas');tile.width=360;tile.height=360;
 const c=tile.getContext('2d');c.scale(3,3);c.translate(60,60);
 function circle(x,y,r,fill){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill()}
 if(kind==='oil'){
   const pool=new Path2D('M-34 -11 C-49 -27 -23 -40 -11 -34 C0 -31 9 -49 22 -35 C27 -29 22 -24 31 -21 C48 -17 47 -4 35 2 C26 8 44 21 29 28 C12 35 15 45 1 43 C-13 40 -7 29 -24 32 C-42 34 -43 21 -36 14 C-27 4 -53 2 -34 -11Z');
   const film=c.createLinearGradient(-18,-35,19,40);
   for(const [t,col] of [[0,'#00020b'],[.15,'#201936'],[.26,'#163540'],[.38,'#080817'],[.6,'#030510'],[.79,'#291737'],[.93,'#0e2531'],[1,'#040511']])film.addColorStop(t,col);
   c.shadowColor='#08051499';c.shadowBlur=10;c.shadowOffsetY=4;
   c.fillStyle=film;c.fill(pool);c.shadowColor='transparent';
   c.strokeStyle='#040513';c.lineWidth=2;c.stroke(pool);
   c.lineCap='round';
   for(const [path,color,w] of [
     ['M-34 -19 Q-32 -31 -15 -29 M-8 -30 Q4 -31 7 -36','#b0d7fe',2.8],
     ['M-39 -2 Q-25 -9 -27 -16 M-31 27 Q-22 24 -14 28','#6883d5',2],
     ['M13 30 Q31 24 31 17 M25 -17 Q42 -15 34 -6','#c988f4',2.3],
     ['M-24 -20 C-10 -16 -2 -32 15 -26','#3cbdcc',2.4]
   ]){c.strokeStyle=color;c.lineWidth=w;c.stroke(new Path2D(path))}
   for(const [x,y,r] of [[37,-32,4],[-28,-41,3],[-42,7,3],[38,32,4],[-17,42,5],[29,39,2]]){
     circle(x,y,r,'#090815');circle(x-r*.28,y-r*.35,r*.26,'#accaff')
   }
   const drop=new Path2D('M0 -19 Q-5 -9 -11 -1 A13 13 0 1 0 11 -1 Q4 -10 0 -19Z');
   c.fillStyle='#dbc0ff';c.fill(drop);c.lineWidth=1.6;c.strokeStyle='#fff';c.stroke(drop);
   c.strokeStyle='#613e9b';c.lineWidth=2.9;c.stroke(new Path2D('M-7 4 Q-8 9 -3 12'));
 }else{
   const ring=c.createLinearGradient(0,-37,0,37);
   for(const [t,col] of [[0,'#eeffff'],[.23,'#69faff'],[.75,'#14b8ff'],[1,'#0977c8']])ring.addColorStop(t,col);
   c.shadowColor='#29dfff';c.shadowBlur=28;circle(0,0,36,'#063b60');c.shadowColor='transparent';
   circle(0,0,35,ring);circle(0,0,30,'#082941');circle(0,0,27,'#0d4c73');
   const flash=new Path2D('M-3 -23 H15 L4 -6 H15 L-11 24 L-5 5 H-16 Z');
   c.lineJoin='round';c.lineWidth=3.1;c.strokeStyle='#fff4a8';c.stroke(flash);c.fillStyle='#ffda32';c.fill(flash);
   c.strokeStyle='#85f8ff';c.lineWidth=3;c.lineCap='round';
   for(const x of [-44,44]){c.beginPath();c.moveTo(x-3.5,0);c.lineTo(x+3.5,0);c.moveTo(x,-5);c.lineTo(x,5);c.stroke()}
 }
 return tile
}
const oilSprite=makeRoadItem('oil'),turboSprite=makeRoadItem('turbo');
const bumpSprite=makeBump();
const noteSprite=(()=>{
 const tile=document.createElement('canvas');tile.width=tile.height=300;
 const g=tile.getContext('2d');g.scale(3,3);g.translate(50,50);
 function disk(r,fill,y=0){
   g.beginPath();g.arc(0,y,r,0,Math.PI*2);g.fillStyle=fill;g.fill()
 }
 const halo=g.createRadialGradient(0,0,31,0,0,50);
 halo.addColorStop(0,'#ffb30096');halo.addColorStop(1,'#ffc50000');disk(50,halo);
 disk(36,'#4e2906',3);disk(35,'#c27b04',2);disk(35,'#fff2bb');
 const rim=g.createLinearGradient(-18,-31,17,28);
 ['#fff8cb','#ffcd32','#dc8605','#fff497'].forEach((col,i)=>rim.addColorStop(i/3,col));
 disk(33.5,rim);disk(29.8,'#b0740d');
 const face=g.createLinearGradient(-10,-27,10,26);
 face.addColorStop(0,'#fff9a7');face.addColorStop(.52,'#ffdc42');face.addColorStop(1,'#ffb410');
 disk(28,face);
 g.rotate(.12);g.fillStyle='#422504';g.beginPath();g.ellipse(-6,11,10.8,7.8,-.4,0,2*Math.PI);g.fill();
 g.fillRect(.3,-20,4.4,31);
 g.beginPath();g.moveTo(4,-20);g.bezierCurveTo(8,-10,24,-10,13,6);g.bezierCurveTo(16,-4,8,-3,3,-7);g.closePath();g.fill();
 g.fillStyle='#fffef1';g.fill(new Path2D('M-25 -37 L-22 -28 L-13 -25 L-22 -22 L-25 -13 L-28 -22 L-37 -25 L-28 -28 Z'));
 return tile
})();
const period=1800,ppm=18;
const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
function paint(canvas,car,vertical,base,road,showGrid){
 const {w,h,dpr,scale}=canvas._size;
 if(!w||!h)return;
 const W=Math.round(w*dpr),H=Math.round(h*dpr);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
 const c=canvas.getContext('2d',{alpha:false}); 
 const texture=twoLaneRoad||textures[0],meters=RACE_PPM;
 const shiftX=car.lateral*LANE_HALF;
 const height=h/scale,width=w/scale;
 const cy=height*vertical,offset=height*base+road*meters;
 const mid=()=>0;
 c.setTransform(dpr*scale,0,0,dpr*scale,W*.5,0);
 c.imageSmoothingEnabled=true;c.imageSmoothingQuality='medium';
 if(texture.width){
   const start=offset-period*Math.ceil(offset/period);
   const left=-380;
   for(let i=start;i<height;i+=period){
     c.drawImage(texture,left,i-1,760,period+2);
   }
 }else{c.fillStyle='#484b4f';c.fillRect(-width/2,0,width,height)}
 const Y=m=>cy+(car.x-m)*meters;
 function box(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
 function circle(x,y,r,col){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()}
 function stroke(x,y,a,b,w,col){c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
 function checker(y){
   if(y< -30||y>height+30)return;
   const x=mid(y);
   c.save();c.translate(x,y);c.globalAlpha=.91;
   box(-102,-10,204,20,'#edece5');
   for(let i=0;i<20;i++)box(-102+10.2*i,i%2?-10:0,10.25,10,'#202326');
   c.restore()
 }
 function local(y){
   c.translate(mid(y),y);
 }
 const y0=offset;
 if(showGrid&&y0>-100&&y0<height+260){
   checker(offset-5.4*ppm);c.save();local(y0);c.translate(-LANE_HALF,0);
   c.strokeStyle='#fffef2ce';c.lineWidth=3.3;
   c.beginPath();c.moveTo(-40,-39);c.lineTo(-40,-67);c.lineTo(40,-67);c.lineTo(40,-39);
   c.moveTo(-40,43);c.lineTo(-40,68);c.lineTo(-25,68);c.moveTo(40,43);c.lineTo(40,68);c.lineTo(25,68);c.stroke();
   c.fillStyle='#f8f6e5bb';c.textAlign='center';c.font='italic 800 29px Ralli, sans-serif';c.fillText(['H','A','G'][car.id],0,99);
   for(let i=0;i<2;i++){
    const t=-184+i*31;
    c.fillStyle='#ffffff63';c.beginPath();c.moveTo(-22,t+14);c.lineTo(0,t);c.lineTo(22,t+14);c.lineTo(22,t+21);c.lineTo(0,t+8);c.lineTo(-22,t+21);c.fill()
   }
   c.restore()
 }
 {
   checker(Y(car.level.distance));
   for(const item of car.course){
     const y=Y(item.at),x=item.side*LANE_HALF;
     if(y< -120||y>height+65)continue;
     if(item.type==='note'){
       if(!car.takenNotes.has(item)){
         const size=104+(reduceMotion.matches?0:3*Math.sin(car.t*5));
         c.drawImage(noteSprite,x-size/2,y-size/2,size,size)
       }
       continue
     }
     if(item.type==='turbo'){
       if(!car.collected.has(item)){
         const size=120+4*Math.sin(car.t*5);
         c.drawImage(turboSprite,x-size/2,y-size/2,size,size)
       }
       continue
     }
     if(item.type==='oil'){
       c.drawImage(oilSprite,x-60,y-60,120,120);
       continue
     }
     if(car.boost){
       c.save();c.shadowBlur=14*scale*dpr;c.shadowColor='#45f8ff';
       box(x-51,y-10,102,19,'#63f4ff');c.restore()
     }
     c.drawImage(bumpSprite,x-52.5,y-21,105,45);
     c.save();c.lineJoin='round';c.lineCap='round';
     for(let j=0;j<2;j++){
       const a=y+31+j*19;
       c.beginPath();c.moveTo(x-16,a+8);c.lineTo(x,a);c.lineTo(x+16,a+8);
       c.strokeStyle=car.boost?'#74f7ff':'#ffdc5a';c.lineWidth=4;c.stroke()
     }
     c.restore()
   }
 }
 // Roadside streaks follow distance, not frame rate. Keep both lanes clear.
 if(car.powered && !reduceMotion.matches && car.gain>0){
   const strength=Math.min(1,car.gain/65),edge=width/2;
   c.save();c.globalAlpha=.68*strength;
   for(const side of [-1,1])for(let i=0;i<9;i++){
     const x=side*(123+(edge-126)*((i*37+7)%91)/91);
     const span=height+180;
     const y=((car.x*meters*(2.2+i*.14)+i*137+side*32+span)%span)-110;
     const len=(42+(i%4)*19)*(car.flying?1.48:1)*strength;
     const color=i%3===0?'#ecffff':car.flying?'#fff095':'#65eaff';
     stroke(x,y,x,y+len,1.4+(i%3)*.65,color);
   }
   c.restore()
 }
 const crossing=car.crossing;
 if(!reduceMotion.matches&&crossing?.hit&&crossing.type==='note'&&car.t-crossing.at<.5){
   const u=(car.t-crossing.at)/.5;
   c.save();c.globalAlpha=1-u*u;
   for(let j=0;j<12;j++){
     const a=j*Math.PI/6+.22*u,r=33+u*(56+j%3*8);
     const x=shiftX+r*Math.cos(a),y=cy-23+r*Math.sin(a)-35*u;
     const radius=(1-u)*5+1;
     circle(x,y,radius,j%2?'#ffcd36':'#fff6bb')
   }
   c.restore()
 }
 if(crossing?.hit&&crossing.type==='turbo'&&car.t-crossing.at<.62){
   const u=(car.t-crossing.at)/.62;
   c.save();c.globalAlpha=(1-u)*.9;
   c.strokeStyle='#6bf5ff';c.lineWidth=4*(1-u)+.7;
   c.beginPath();c.arc(shiftX,cy,35+52*u,0,Math.PI*2);c.stroke();
   for(let i=0;i<12;i++){
     const a=i*Math.PI/6, r=42+u*(52+15*(i%3));
     circle(shiftX+r*Math.cos(a),cy+1.25*r*Math.sin(a),4-2*u,i%2?'#ffeb5f':'#9cffff')
   }
   c.restore()
 }
 c.save();local(cy);
 c.translate(shiftX,0);c.rotate(car.tilt)
 const lift=car.bounceHeight;
 if(lift>0){
   // The airborne sprite leaves a separate, widening shadow on the road.
   c.save();c.translate(3+lift*17,4+lift*19);
   c.shadowColor='#050e1dab';c.shadowBlur=(4+lift*10)*scale*dpr;
   c.fillStyle='rgba(7,12,17,'+(.61-.28*lift)+')';
   c.beginPath();c.roundRect(-26,-52,52,104,14);c.fill();c.restore();
   const progress=car.bounceProgress;
   if(car.flying){
     c.save();c.globalAlpha=.72*Math.sin(Math.PI*progress);
     for(const sign of [-1,1])for(let n=0;n<3;n++){
       const x=sign*(34+7*n),y=-22+((car.t*135+31*n)%80);
       stroke(x,y,x,y+34-6*n,2.4-n*.4,n===1?'#8afaff':'#f3ffff')
     }
     c.restore()
   }
   c.translate(-3*lift,car.flying?-21*lift:-12*lift);c.scale(1+.19*lift,1+.17*lift-.055*lift*Math.abs(1-2*progress));
   c.rotate(.036*lift*(1-2*progress));
 }
 if(car.powered){
   // Exhaust plumes follow the car, including its yaw during a lane change.
   c.save();c.globalCompositeOperation='lighter';
   for(let s of [-1,1]){
     const x=14*s,len=(car.flying?84:60)+6*Math.sin(car.t*38+s)+4*Math.cos(car.t*23);
     const glow=c.createLinearGradient(x,51,x,57+len);
     glow.addColorStop(0,'#defcff');glow.addColorStop(.14,'#53ebff');
     glow.addColorStop(.42,'#159bffbc');glow.addColorStop(1,'#335aff00');
     c.beginPath();c.moveTo(x-5,52);c.quadraticCurveTo(x-9,64,x,56+len);
     c.quadraticCurveTo(x+9,64,x+5,52);c.closePath();c.fillStyle=glow;
     c.shadowColor='#12d9ff';c.shadowBlur=10*scale*dpr;c.fill();
     stroke(x,54,x,66,2.4,'#e5ffffd9');
   }
   c.restore()
 }
 c.drawImage(bodies[car.model??0][lift>0?1:0][car.id],-38.4,-64.32,76.8,129.6);
 if(car.done&&!car.stopped){
   c.save();c.shadowColor='#ff132c';c.shadowBlur=10*scale*dpr;
   c.lineCap='round';
   if(car.model===1){
     stroke(-2.2,51,2.2,51,4,'#ff3344');stroke(-1.6,51,1.6,51,1.7,'#fff3ce')
   }else{
     for(const sign of [-1,1]){
       const tail=car.model===2?[15,46,19,46]:[9,47,19,46];
       const [x,y,a,b]=tail;
       stroke(x*sign,y,a*sign,b,4,'#ff1639');stroke(x*sign,y,a*sign,b,1.7,'#ffdfaa')
     }
   }
   c.restore()
 }
 c.restore();
 const by=cy-29-(car.flying?21:12)*lift;
 return {x:w/2+(mid(by)+shiftX)*scale+Math.max(51*scale,33*scale+14),y:by*scale}
}
return {paint,ready,ppm,portrait}
})();
