'use strict';

class ParcelEditor {
  constructor(callbacks) {
    this.callbacks=callbacks;
    const get=id=>document.getElementById(id);
    this.dialog=get('layoutEditor');this.canvas=get('layoutCanvas');this.ctx=this.canvas.getContext('2d');
    this.axes=get('packageAxes');this.status=get('layoutStatus');
    this.move=get('moveTool');this.turn=get('rotateTool');this.shadow=get('shadowTool');this.tryButton=get('tryPickup');
    this.hint=get('gestureHint');
    this.colors=['#ff9b88','#a8e3b2','#8ecbff'];
    this.active=false;
    this.move.onclick=()=>this.tool('move');this.turn.onclick=()=>this.tool('rotate');
    this.shadow.onclick=()=>this.tool('shadow');
    this.tryButton.onclick=()=>this.tryPickup();
    get('layoutCancel').onclick=()=>this.dialog.close();
    this.dialog.addEventListener('close',()=>{
      this.active=false;this.preview=null;this.drag=null;this.callbacks.close();
    });
    get('layoutSave').onclick=()=>{
      let persistent=true;
      try{localStorage.setItem(Parcel3D.key,JSON.stringify(this.stack.layout));}catch{persistent=false;}
      this.callbacks.save(this.stack,persistent);this.dialog.close();
    };
    get('layoutExport').onclick=()=>this.export();
    this.canvas.addEventListener('pointerdown',e=>this.down(e));
    this.canvas.addEventListener('pointermove',e=>this.motion(e));
    for(const ev of ['pointerup','pointercancel','lostpointercapture']){
      this.canvas.addEventListener(ev,e=>{if(this.drag?.id===e.pointerId)this.drag=null;});
    }
    new ResizeObserver(()=>{this.dirty=true;}).observe(this.canvas);
  }
  open(saved,count) {
    this.stack=new Parcel3D.Stack(saved.layout,saved.art);this.count=count;this.active=true;
    this.stack.arrange(count);this.dialog.showModal();this.tool('move');this.move.focus();
  }
  tool(mode) {
    this.drag=null;this.preview=null;this.mode=mode;this.dirty=true;
    this.tryButton.textContent='Kokeile noutoa';
    this.status.textContent='';
    this.move.setAttribute('aria-pressed',mode==='move');this.turn.setAttribute('aria-pressed',mode==='rotate');
    this.shadow.setAttribute('aria-pressed',mode==='shadow');
    const tools={
      move:{hint:'Vedä koko pinoa lattiaa pitkin. Nosta kultaisesta kahvasta.',
        fields:[['x','Sivu'],['z','Syvyys'],['h','Korkeus']]},
      rotate:{hint:'Kierrä koko pinoa värirenkaasta sen keskipisteen ympäri.',
        fields:[['rx','Kallistus X'],['ry','Kääntö Y'],['rz','Kallistus Z']]},
      shadow:{hint:'Vedä kuvassa siirtääksesi varjoa lumen pinnalla.',
        fields:[['opacity','Voimakkuus'],['softness','Pehmeys'],['spread','Koko'],['shadowX','Sivusiirto'],['shadowY','Pystysiirto']]}
    };
    this.hint.textContent=tools[mode].hint;
    this.axes.replaceChildren();this.inputs=[];
    const fields=tools[mode].fields;
    fields.forEach(([key,name],i)=>{
      const label=document.createElement('label'),title=document.createElement('span');
      label.className='studio-axis';title.textContent=name;
      if(mode==='rotate')title.style.color=this.colors[i];
      const input=document.createElement('input'),out=document.createElement('output');
      input.type='range';input.step='1';input.setAttribute('aria-label',name);
      [input.min,input.max]=Parcel3D.bounds[key]||[-180,180];
      input.oninput=()=>{
        this.stopPreview();
        this.change({[key]:Number(input.value)-this.stack.layout[key]});
      };
      label.append(title,out,input);this.axes.append(label);this.inputs.push({key,input,out});
    });
    this.sync();
  }
  sync() {
    for(const {key,input,out} of this.inputs) {
      const current=Math.round(this.stack.layout[key]);
      const unit=this.mode==='rotate'?'°':['opacity','softness','spread'].includes(key)?'%':'';
      input.value=current;out.value=current+unit;
    }
  }
  change(deltas) {
    for(const [key,delta] of Object.entries(deltas))this.stack.adjust(key,delta);
    this.stack.arrange(this.count);
    this.dirty=true;this.sync();
  }
  tryPickup() {
    if(this.preview){this.stopPreview();return;}
    this.preview=new GiftRound(60,this.count);this.preview.advance(.001,[true,false,false]);
    this.drag=null;this.tryButton.textContent='Lopeta kokeilu';
    this.status.textContent='Tonttu hakee ensimmäisen paketin.';this.dirty=true;
  }
  stopPreview() {
    if(!this.preview)return;
    this.preview=null;this.tryButton.textContent='Kokeile noutoa';this.status.textContent='';this.dirty=true;
  }
  export() {
    const source='window.LAHJAREKI_ASETTELU = '+JSON.stringify(this.stack.layout,null,2)+';\n';
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    const a=document.createElement('a');a.href=url;a.download='pakettiasettelu.js';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    this.status.textContent='Korvaa pelihakemiston pakettiasettelu.js ladatulla tiedostolla.';
  }
  point(o) {return {x:(o.x-this.left)*this.zoom,y:(o.y-this.top)*this.zoom};}
  anchor() {return this.point(this.stack.pivot());}
  rings() {
    const pose=this.stack.layout,o=this.anchor(),r=49;
    return ['rx','ry','rz'].map((key,i)=>{
      // Euler X rotates before Y, then Z. Each ring follows its actual rotation axis.
      const rotate=Parcel3D.rotation({rx:0,ry:i===0?pose.ry:0,rz:i===2?0:pose.rz});
      const points=[];
      for(let j=0;j<=96;j++){
        const a=j*Math.PI/48,c=Math.cos(a),s=Math.sin(a);
        const v=i===0?[0,c,s]:i===1?[s,0,c]:[c,s,0];
        const p=Parcel3D.camera(...rotate(v));points.push({x:o.x+p.x*r,y:o.y+p.y*r});
      }
      return {key,points};
    });
  }
  drawControls(ctx) {
    const o=this.anchor(),rotating=this.mode==='rotate';
    ctx.lineJoin='round';ctx.lineCap='round';
    if(this.mode==='shadow')return;
    ctx.fillStyle='#ffe39c';ctx.strokeStyle='#513329';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(o.x,o.y,4,0,Math.PI*2);ctx.fill();ctx.stroke();
    if(rotating){
      this.rings().forEach(({points},i)=>{
        ctx.beginPath();points.forEach((p,j)=>j?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
        ctx.lineWidth=4.5;ctx.strokeStyle='#302635';ctx.stroke();
        ctx.lineWidth=2.3;ctx.strokeStyle=this.colors[i];ctx.stroke();
      });
    }else{
      ctx.strokeStyle='#513329';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(o.x,o.y-11);ctx.lineTo(o.x,o.y-48);ctx.stroke();
      ctx.strokeStyle='#ffe39c';ctx.lineWidth=2.8;ctx.stroke();
      ctx.fillStyle='#ffe39c';ctx.beginPath();ctx.moveTo(o.x,o.y-53);ctx.lineTo(o.x+8,o.y-44);ctx.lineTo(o.x,o.y-35);ctx.lineTo(o.x-8,o.y-44);ctx.closePath();ctx.fill();ctx.strokeStyle='#563a32';ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  frame(dt) {
    if(this.preview){
      this.preview.advance(Math.min(dt,.1),[false,false,false]);
      if(this.preview.elves[0].distance>=.36)this.stopPreview();
    }else if(!this.dirty)return;
    this.dirty=false;
    const c=this.canvas,ctx=this.ctx,w=c.clientWidth,h=c.clientHeight;
    if(!w||!h){this.dirty=true;return;}
    const dpr=Math.min(window.devicePixelRatio||1,2);
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){
      c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);
    }
    this.zoom=Math.min(w/280,h/273);this.left=0;
    this.top=Parcel3D.clamp(344-h/(2*this.zoom),0,Math.max(0,540-h/this.zoom));
    ctx.setTransform(c.width/w,0,0,c.height/h,0,0);ctx.clearRect(0,0,w,h);
    ctx.save();ctx.scale(this.zoom,this.zoom);ctx.translate(-this.left,-this.top);
    ctx.imageSmoothingEnabled=false;ctx.drawImage(this.callbacks.yard(),0,0,960,540);
    if(this.preview)this.callbacks.preview(ctx,this.preview,this.stack);
    else this.stack.draw(ctx,this.count);
    ctx.restore();
    if(!this.preview)this.drawControls(ctx);
  }
  cursor(e) {
    const b=this.canvas.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};
  }
  down(e) {
    if(e.button!==0||this.preview||this.drag||!this.active||!this.zoom)return;
    const p=this.cursor(e),o=this.anchor();
    let action=this.mode==='shadow'?'shadow':'floor',ringDrag;
    if(this.mode==='rotate'){
      let nearest=12;
      for(const {key,points} of this.rings())for(let j=1;j<points.length;j++){
        const a=points[j-1],b=points[j],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
        if(len<.2)continue;
        const u=Parcel3D.clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/len,0,1);
        const dist=Math.hypot(p.x-a.x-u*dx,p.y-a.y-u*dy);
        if(dist<nearest){
          nearest=dist;ringDrag={key,angle:(j-1+u)*Math.PI/48};action='ring';
        }
      }
    }else if(this.mode==='move' && Math.hypot(p.x-o.x,p.y-(o.y-44))<17)action='lift';
    if(action==='floor' && (this.mode==='rotate' || !this.stack.hit(this.left+p.x/this.zoom,this.top+p.y/this.zoom)))return;
    this.canvas.setPointerCapture(e.pointerId);e.preventDefault();
    this.drag={id:e.pointerId,action,p,ringDrag};
  }
  motion(e) {
    const d=this.drag;if(!d||d.id!==e.pointerId)return;
    const p=this.cursor(e),dx=p.x-d.p.x,dy=p.y-d.p.y;d.p=p;
    if(d.action==='floor')this.change(Parcel3D.floorDelta(dx/this.zoom,dy/this.zoom));
    else if(d.action==='shadow')this.change({shadowX:dx/this.zoom,shadowY:dy/this.zoom});
    else if(d.action==='lift')this.change({h:-dy/(this.zoom*Parcel3D.cp)});
    else{
      const ring=this.rings().find(r=>r.key===d.ringDrag.key);
      const n=((Math.floor(d.ringDrag.angle*48/Math.PI)%96)+96)%96;
      const a=ring.points[n],b=ring.points[n+1],tx=b.x-a.x,ty=b.y-a.y;
      const degrees=Parcel3D.clamp((dx*tx+dy*ty)*3.75/Math.max(1,tx*tx+ty*ty),-40,40);
      d.ringDrag.angle+=degrees*Math.PI/180;this.change({[ring.key]:degrees});
    }
    e.preventDefault();
  }
}
