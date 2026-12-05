'use strict';

// Orthographic camera: y is up, z increases towards the foreground.
const Parcel3D = (() => {
  const pitch = 23*Math.PI/180, yaw = 14*Math.PI/180;
  const cp=Math.cos(pitch), sp=Math.sin(pitch), cy=Math.cos(yaw), sy=Math.sin(yaw);
  const rad=Math.PI/180;
  const bounds = {
    x:[-35,115], z:[-65,90], h:[0,115], rx:[-180,180], ry:[-180,180], rz:[-180,180],
    opacity:[0,100], softness:[0,100], spread:[45,175], shadowX:[-45,45], shadowY:[-35,35]
  };
  const defaults = {x:0,z:0,h:0,rx:0,ry:0,rz:0,opacity:29,softness:58,spread:100,shadowX:4,shadowY:2};
  const key='lahjareki-yhteinen-pino-v1';
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const wrap=d=>Math.abs(d)<=180 ? d : ((d+180)%360+360)%360-180;
  function camera(x,y,z) {
    const near=sy*x+cy*z;
    return {x:cy*x-sy*z,y:sp*near-cp*y,d:cp*near+sp*y};
  }
  function floorDelta(dx,dy) {
    const near=dy/sp;
    return {x:cy*dx+sy*near,z:-sy*dx+cy*near};
  }
  function rotation(p) {
    const cx=Math.cos(p.rx*rad),sx=Math.sin(p.rx*rad);
    const ay=Math.cos(p.ry*rad),by=Math.sin(p.ry*rad);
    const cz=Math.cos(p.rz*rad),sz=Math.sin(p.rz*rad);
    return ([x,y,z])=>{
      const y1=y*cx-z*sx,z1=y*sx+z*cx,x2=x*ay+z1*by;
      return [x2*cz-y1*sz,x2*sz+y1*cz,-x*by+z1*ay];
    };
  }
  function loadLayout(value) {
    if (!value || Array.isArray(value) || typeof value!=='object') return null;
    const result={};
    for (const [k,[lo,hi]] of Object.entries(bounds)) {
      if (!Number.isFinite(value[k])) return null;
      result[k]=clamp(value[k],lo,hi);
    }
    return result;
  }
  function read() {
    try {
      const local=loadLayout(JSON.parse(localStorage.getItem(key)));
      if(local)return local;
    } catch {}
    return loadLayout(window.LAHJAREKI_ASETTELU)||{...defaults};
  }
  // Coordinates of 1.5's original four-column arrangement, in room space.
  function original(slot) {
    const row=Math.floor(slot/4);
    const x=62+24*(slot%4)+(row%2)*4;
    return [cy*x,(14.5+20*row)/cp,-sy*x];
  }
  function unproject(x,up,depth) {
    const near=-sp*up+cp*depth;
    return [cy*x+sy*near,cp*up+sp*depth,-sy*x+cy*near];
  }
  function screenVector(rotate,x,up,depth) {
    const p=camera(...rotate(unproject(x,up,depth)));
    return [p.x,-p.y,p.d];
  }

  // Build a small volume from the original front and side silhouettes.
  // The actual pixels of gifts.png supply the paper, ribbon and bow.
  class GiftArt {
    constructor(sheet) {
      this.sheet=sheet;
      const canvas=document.createElement('canvas');
      canvas.width=sheet.width;canvas.height=sheet.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(sheet,0,0);
      this.source=ctx.getImageData(0,0,sheet.width,sheet.height).data;
      this.masks=Array.from({length:4},(_,i)=>this.mask(i));
    }
    pixel(color,x,y) {return 4*(32*color+x+y*this.sheet.width);}
    mask(color) {
      const mask=new Uint8Array(32*32*20);
      for(let y=0;y<32;y++)for(let x=0;x<32;x++)for(let z=0;z<20;z++) {
        const front=this.pixel(color,x,y),side=this.pixel(color,Math.floor((z+.5)*32/20),y);
        mask[x+32*(y+32*z)]=Math.min(this.source[front+3],this.source[side+3]);
      }
      return mask;
    }
    rotated(color,rotate) {
      const canvas=document.createElement('canvas'),size=56;
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size);
      // The rows below form the inverse of the projected orthonormal rotation.
      const ax=screenVector(rotate,1,0,0),ay=screenVector(rotate,0,1,0),az=screenVector(rotate,0,0,1);
      const mask=this.masks[color],step=.75;
      for(let py=0;py<size;py++)for(let px=0;px<size;px++){
        const sx=px+.5-size/2,up=size/2-py-.5,front=27;
        let x=16+sx*ax[0]+up*ax[1]+front*ax[2];
        let y=16-sx*ay[0]-up*ay[1]-front*ay[2];
        let z=10+sx*az[0]+up*az[1]+front*az[2];
        for(let distance=0;distance<=54;distance+=step,x-=step*ax[2],y+=step*ay[2],z-=step*az[2]){
          if(x<0||x>=32||y<0||y>=32||z<0||z>=20)continue;
          const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
          const alpha=mask[ix+32*(iy+32*iz)];if(alpha<30)continue;
          const side=Math.abs(ax[2])>Math.abs(az[2]);
          const tx=side?Math.min(31,Math.floor((ax[2]>0?20-z:z)*32/20)):(az[2]<0?31-ix:ix);
          const src=this.pixel(color,tx,iy),dst=4*(py*size+px);
          const shade=side?.86:1;
          for(let k=0;k<3;k++)image.data[dst+k]=this.source[src+k]*shade;
          image.data[dst+3]=alpha;
          break;
        }
      }
      ctx.putImageData(image,0,0);return canvas;
    }
  }

  class Stack {
    constructor(layout,art=null) {
      this.layout={...layout};this.art=art;this.slots=[];this.total=0;this.sprites=[];
    }
    adjust(key,delta) {
      const value=this.layout[key]+delta;
      this.layout[key]=['rx','ry','rz'].includes(key)?wrap(value):clamp(value,...bounds[key]);
      this.total=0;
      if(['rx','ry','rz'].includes(key))this.sprites=[];
    }
    arrange(total) {
      if(total===this.total)return;
      this.total=total;
      const coords=Array.from({length:total},(_,i)=>original(i));
      const pivot=[0,0,0];
      for(const point of coords)for(let k=0;k<3;k++)pivot[k]+=point[k]/total;
      const t=this.layout;
      this.rotate=rotation(t);this.turned=!!(t.rx||t.ry||t.rz);
      this.slots=coords.map(point=>{
        const offset=this.rotate(point.map((v,k)=>v-pivot[k]));
        const x=pivot[0]+offset[0]+t.x,h=pivot[1]+offset[1]+t.h,z=pivot[2]+offset[2]+t.z;
        const p=camera(x,h,z);
        const floor=409+camera(x,0,z).y;
        return {x:p.x,y:409+p.y,d:p.d,floor,h};
      });
    }
    center(slot) {return this.slots[slot];}
    foot(slot) {return this.center(slot).floor;}
    pivot() {
      const n=this.slots.length;
      return this.slots.reduce((a,p)=>({x:a.x+p.x/n,y:a.y+p.y/n}),{x:0,y:0});
    }
    parcel(ctx,color,x,y,size,turned=this.turned) {
      if(turned){
        const sprite=this.sprites[color] ||= this.art.rotated(color,this.rotate);
        const width=sprite.width*size/32;
        ctx.drawImage(sprite,Math.round(x-width/2),Math.round(y-width/2),width,width);
      }else{
        ctx.drawImage(this.art.sheet,color*32,0,32,32,Math.round(x-size/2),Math.round(y-size/2),size,size);
      }
    }
    drawShadow(ctx,slots) {
      const t=this.layout;
      if(!slots.length||!t.opacity)return;
      // The footprint is rebuilt from the parcels still at the door, using their
      // ground positions. A raised box casts its shadow farther across the snow.
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const p of slots){
        const x=p.x+p.h*.15,y=p.floor+p.h*.065;
        left=Math.min(left,x-13);right=Math.max(right,x+13);
        top=Math.min(top,y-4);bottom=Math.max(bottom,y+4);
      }
      const x=(left+right)/2+t.shadowX,y=(top+bottom)/2+t.shadowY;
      const rx=(right-left)*t.spread/200,ry=(bottom-top)*t.spread/200;
      const blur=t.softness/100;
      ctx.save();ctx.translate(x,y);ctx.scale(rx+blur*10,ry+blur*6);
      const alpha=.01*t.opacity;
      const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
      gradient.addColorStop(0,'rgba(39,30,53,'+alpha+')');
      gradient.addColorStop(Math.max(.02,.985-.91*blur),'rgba(39,30,53,'+alpha+')');
      gradient.addColorStop(1,'rgba(39,30,53,0)');
      ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    draw(ctx,count) {
      const slots=this.slots.slice(0,count);
      this.drawShadow(ctx,slots);
      const ordered=slots.map((p,i)=>({p,i}));
      if(this.turned)ordered.sort((a,b)=>a.p.d-b.p.d||a.i-b.i);
      for(const {p,i} of ordered)this.parcel(ctx,GiftRound.giftAt(i),p.x,p.y,29);
    }
    hit(x,y) {return this.slots.some(p=>Math.abs(p.x-x)<17&&Math.abs(p.y-y)<17);}
  }
  return {Stack,GiftArt,read,key,bounds,defaults,clamp,wrap,camera,floorDelta,rotation,cp};
})();
