// Карта Доти в редакторі: показує землю, ліс, річку й будівлі та каже, на що натиснули.
import {parse} from './effects.mjs'

// Координати з самої карти гри (maps/dota.vpk). Мінікарта починається в точці -9472, 9472, а її бік — 18944.
const side=18944,edge=9472
const towers={radiant:[[-3952,-6112],[-4640,-4144],[-6592,-3408],[-360,-6256],[4860,-6379],[-3008,-2744],[-6501,-872],[-6336,1856],[-5712,-4864],[-5392,-5192],[-1234,-1232]],
  dire:[[4944,4776],[-128,6016],[-5275,6036],[2704,2272],[832,848],[6400,384],[6336,3032],[3552,5776],[4272,3759],[5280,4432],[6269,-2240]]}
export const buildings=[
  ...towers.radiant.map(at=>({at,id:'world-radiant_tower002',kind:'tower',color:'#8fe36b'})),...towers.dire.map(at=>({at,id:'world-dire_tower002',kind:'tower',color:'#ff7a63'})),
  {at:[-5920,-5352],id:'world-radiant_ancient001',kind:'base',color:'#8fe36b'},{at:[5528,5000],id:'world-dire_ancient_base001',kind:'base',color:'#ff7a63'}]
export const spot=([x,y],size)=>[(x+edge)/side*size,(edge-y)/side*size]
const none=0,river=1,forest=2,ground=3
// Що намальовано на мінікарті в цій точці: воду видно за синім, дерева темніші за землю.
export function kindOf(r,g,b){
  const light=(r*3+g*6+b)/10
  if(b>120&&b-r>70)return river
  if(light<14)return none
  return light<(b<g?95:62)&&g>=r?forest:ground
}
// Відтінки пори року: земля й дерева.
const tints={winter:[[214,226,240],[150,178,205]],autumn:[[176,128,62],[214,104,30]],spring:[[120,190,84],[236,140,184]],desert:[[222,186,122],[150,158,74]]}
const dressed=(r,g,b,[tr,tg,tb],k)=>{const l=(r*3+g*6+b)/2550*k;return [Math.min(255,tr*l),Math.min(255,tg*l),Math.min(255,tb*l)]}

export function mapView(canvas,image,{pick,hover}){
  const size=canvas.width=canvas.height=1024,ctx=canvas.getContext('2d'),base=document.createElement('canvas'),water=document.createElement('canvas')
  base.width=base.height=water.width=water.height=size
  const paint=base.getContext('2d',{willReadFrequently:true})
  paint.imageSmoothingQuality='high';paint.drawImage(image,0,0,size,size)
  const clean=paint.getImageData(0,0,size,size),kinds=new Uint8Array(size*size)
  for(let i=0;i<kinds.length;i++)kinds[i]=kindOf(clean.data[i*4],clean.data[i*4+1],clean.data[i*4+2])
  const mask=new ImageData(size,size)
  for(let i=0;i<kinds.length;i++)if(kinds[i]===river)mask.data[i*4+3]=255
  let land={},done=new Set(),picture=null,over='',key=''
  function dress(){
    const next=[land.ground,land.trees,land.river].join()
    if(next===key)return
    key=next
    const out=new ImageData(new Uint8ClampedArray(clean.data),size,size),d=out.data,wet=land.river&&parse(land.river)
    for(let i=0;i<kinds.length;i++){
      const k=kinds[i],o=i*4,style=k===ground?tints[land.ground]?.[0]:k===forest?tints[land.trees]?.[1]:null
      const c=style?dressed(d[o],d[o+1],d[o+2],style,k===forest?2.7:1.75):k===river&&wet?dressed(d[o],d[o+1],d[o+2],wet,1.6):null
      if(c)[d[o],d[o+1],d[o+2]]=c
    }
    paint.putImageData(out,0,0)
  }
  function mark({at,id,kind,color}){
    const [x,y]=spot(at,size),r=kind==='base'?25:14,hot=over===id
    ctx.beginPath()
    if(kind==='base'){for(let i=0;i<4;i++)ctx.lineTo(x+[0,r,0,-r][i],y+[-r,0,r,0][i]);ctx.closePath()}else ctx.arc(x,y,r,0,7)
    ctx.fillStyle=done.has(id)?color:'#10161ddd';ctx.fill()
    ctx.lineWidth=hot?8:4;ctx.strokeStyle=hot?'#fff':color;ctx.stroke()
  }
  function draw(){
    dress();ctx.drawImage(base,0,0)
    if(picture){
      const w=water.getContext('2d'),tile=land.picture.size/side*size
      w.globalCompositeOperation='source-over';w.putImageData(mask,0,0);w.globalCompositeOperation='source-in'
      const pattern=w.createPattern(picture,'repeat');pattern.setTransform(new DOMMatrix().scale(tile/picture.width));w.fillStyle=pattern;w.fillRect(0,0,size,size)
      ctx.drawImage(water,0,0)
    }
    for(const b of buildings)mark(b)
  }
  function at(e){
    const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*size,y=(e.clientY-box.top)/box.height*size
    const near=buildings.map(b=>{const [bx,by]=spot(b.at,size);return [Math.hypot(bx-x,by-y),b]}).sort((a,b)=>a[0]-b[0])[0]
    if(near[0]<(near[1].kind==='base'?32:24))return near[1].id
    // Мишка рідко влучає точно в дерево чи вузьку воду, тому дивимось навколо.
    const n=[0,0,0,0]
    for(let j=-6;j<7;j+=2)for(let i=-6;i<7;i+=2){const px=Math.round(x)+i,py=Math.round(y)+j;if(px>=0&&py>=0&&px<size&&py<size)n[kinds[py*size+px]]++}
    return n[river]>20?'river':n[forest]>15?'trees':n[ground]>10?'ground':''
  }
  canvas.onpointermove=e=>{const next=at(e);if(next===over)return;over=next;canvas.style.cursor=over?'pointer':'';hover(over);draw()}
  canvas.onpointerleave=()=>{over='';hover('');draw()}
  canvas.onclick=e=>{const id=at(e);if(id)pick(id)}
  return {
    // image: зменшена картинка річки або null.
    set(next,made,image){land=next;done=made;picture=image;draw()},
    focus(id){over=id;draw()}
  }
}

const sheet=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.imageSmoothingQuality='high';return [c,x]}
// Прозора картинка вміщується цілою, а звичайне фото заповнює плитку без щілин.
function place(ctx,img,w,h,size,whole){
  const k=whole?Math.min(size/w,size/h):Math.max(size/w,size/h)
  ctx.drawImage(img,(size-w*k)/2,(size-h*k)/2,w*k,h*k)
}
const hasHoles=(img,w,h)=>{const [,x]=sheet(64,64);x.drawImage(img,0,0,w,h,0,0,64,64);return x.getImageData(0,0,64,64).data.some((v,i)=>i%4===3&&v<200)}
const text=canvas=>canvas.toDataURL('image/png').split(',')[1]
// Файл стає картинкою 1024×1024. Вода в Доті не вміє програвати кадри, тому з гіфки береться перший.
export async function readRiverFile(file,bad){
  let img
  try{img=await createImageBitmap(file)}catch{throw Error(bad)}
  const [canvas,ctx]=sheet(1024,1024);place(ctx,img,img.width,img.height,1024,hasHoles(img,img.width,img.height));img.close()
  return {image:text(canvas)}
}
export async function riverPicture(picture){
  if(!picture)return null
  const img=new Image();img.src='data:image/png;base64,'+picture.image;await img.decode()
  const [canvas,ctx]=sheet(256,256);ctx.drawImage(img,0,0,256,256);return canvas
}
