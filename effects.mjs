// Колір ефектів героя. Файл працює і на сервері, і в браузері, тож перегляд показує ті самі кольори, що й мод.
export function hsv([r,g,b]){
  const max=Math.max(r,g,b),d=max-Math.min(r,g,b)
  const h=!d?0:max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4
  return [h*60,max?d/max:0,max/255]
}
export const rgb=([h,s,v])=>[5,3,1].map(n=>{const k=(n+h/60)%6;return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1))))})
export const parse=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
export const isColor=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)
// Відтінок стає новим, а яскравість лишається, щоб ефект не втратив форму. Білі й сірі місця не чіпаємо.
export function shade(color,target,floor=0){
  const [,s,v]=hsv(color),[h,ts,tv]=hsv(target)
  if(s<.1||!v)return color
  const made=rgb([h,Math.min(1,s*ts),v*Math.max(.25,tv)]),low=Math.max(...made)*floor
  return made.map(c=>Math.round(Math.max(c,low)))
}
// Числові кольори частинок: m_ColorMin, m_ConstantColor, m_LiteralColor… Множники й дробові значення лишаються.
const field=/\b(m_\w*(?:Color|Tint)\w*\s*=\s*\[)([^\]]*)(\])/g
export function colorsOf(text){
  const out=[]
  for(const [,name,body] of text.matchAll(field)){const c=read(name,body);if(c)out.push(c.slice(0,3))}
  return out
}
function read(name,body){
  if(/^m_b|Scale|HSV/.test(name))return null
  const parts=body.split(',').map(s=>s.trim()).filter(Boolean)
  if(parts.length<3||parts.length>4||!parts.every(s=>/^\d+$/.test(s)))return null
  const c=parts.map(Number)
  return c.some(v=>v>255)?null:c
}
export function recolor(text,target){
  // MOD2X множить те, що під ефектом. Чистий колір там залив би пів екрана.
  const floor=/BLEND_MODE_MOD2X/.test(text)?.3:0
  let changed=0
  const made=text.replace(field,(all,name,body,end)=>{
    const c=read(name,body)
    if(!c)return all
    const next=shade(c.slice(0,3),target,floor)
    if(next.every((v,i)=>v===c[i]))return all
    changed++
    return name+' '+[...next,...c.slice(3)].join(', ')+' '+end
  })
  return {text:made,changed}
}
