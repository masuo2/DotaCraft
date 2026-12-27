// Шукає в моделі ланцюжки кісток, які мають гойдатися: волосся, спідницю, плащ, хвіст.
const loose=/hair|bang|ponytail|braid|twin_?tail|skirt|cape|cloak|coat|scarf|ribbon|tail|sleeve|cloth/i,never=/bust|breast|boob|mune|oppai/i
const nameOf=o=>o.userData?.name||o.name||''
// skins — сітки зі скелетами, people — кістки людини, springs — кістки, які рухомими позначив автор VRM (або null).
export function findChains({skins,people,springs,room}){
  const weight=new Map(),swing=new Map()
  for(const o of skins){
    const {skinIndex:j,skinWeight:w}=o.geometry.attributes
    for(let i=0;i<j.count;i++)for(let k=0;k<4;k++){
      const v=w.getComponent(i,k)
      if(v>0){const b=o.skeleton.bones[j.getComponent(i,k)];weight.set(b,(weight.get(b)||0)+v)}
    }
  }
  const all=new Set(skins.flatMap(o=>o.skeleton.bones))
  // Росте від тіла, а не від кисті чи стопи.
  const hangs=o=>{
    for(let p=o;p;p=p.parent){
      if(people.has(p))return !/hand|foot|toe|thumb|finger|wrist|ankle/i.test(nameOf(p))
      if(never.test(nameOf(p)))return false
    }
    return false
  }
  const is=o=>!people.has(o)&&(springs?springs.has(o):loose.test(nameOf(o)))
  const kids=o=>o.children.filter(c=>(c.isBone||all.has(c))&&!people.has(c))
  const deepest=o=>{const next=kids(o).map(deepest).sort((a,b)=>b.length-a.length)[0];return [o,...next||[]]}
  const found=[]
  for(const o of all){
    if(!is(o)||o.parent&&is(o.parent)||!hangs(o))continue
    const path=deepest(o)
    if(path.length<2)continue
    const under=[]
    o.traverse(b=>under.push(b))
    const heavy=under.reduce((s,b)=>s+(weight.get(b)||0),0)
    if(!heavy)continue
    // Не більше п'яти суглобів на ланцюжок: решту кісток веде найближчий вище.
    const n=Math.min(5,path.length),picked=Array.from({length:n},(_,i)=>Math.round(i*(path.length-1)/(n-1)))
    found.push({root:o,path,under,picked,heavy})
  }
  found.sort((a,b)=>b.heavy-a.heavy)
  const chains=[]
  let left=room
  for(const {root,path,under,picked} of found){
    if(chains.length>=40||picked.length>left)continue
    left-=picked.length
    for(const b of under){
      let p=b
      while(!path.includes(p))p=p.parent
      const at=path.indexOf(p),k=picked.findLastIndex(i=>i<=at)
      swing.set(b,[chains.length,Math.min(k,picked.length-2)])
    }
    chains.push({root,points:picked.map(i=>path[i])})
  }
  return {chains,swing}
}
