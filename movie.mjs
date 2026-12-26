import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const run=promisify(execFile)
const max=20*1024*1024
export function checkVideo(file){
  const header=file.subarray(0,4096)
  if(file.length>max||file.length<64||file.readUInt32BE(0)!==0x1a45dfa3||!header.includes('webm')||!header.includes('V_VP8')||header.includes('A_OPUS')||header.includes('A_VORBIS'))
    throw Error('Потрібен WebM VP8 до 20 МіБ без аудіо.')
}
export async function transcode(req,cache){
  const limit=200*1024*1024
  if(Number(req.headers['content-length'])>limit)throw Error('Файл більший за 200 МіБ.')
  const folder=fs.mkdtempSync(path.join(cache,'video-'))
  const input=path.join(folder,'input'),output=path.join(folder,'wall.webm')
  try{
    const f=fs.openSync(input,'wx')
    try{
      let received=0
      for await(const part of req){
        received+=part.length
        if(received>limit)throw Error('Файл більший за 200 МіБ.')
        fs.writeFileSync(f,part)
      }
    }finally{fs.closeSync(f)}
    try{
      await run(process.env.FFMPEG||'ffmpeg',[
        '-nostdin','-v','error','-protocol_whitelist','file','-format_whitelist','gif,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi',
        '-i',input,'-map','0:v:0','-an','-sn','-dn','-map_metadata','-1','-t','60',
        '-vf','fps=24,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1',
        '-c:v','libvpx','-deadline','realtime','-cpu-used','6','-threads','4','-pix_fmt','yuv420p',
        '-b:v','2100k','-maxrate','2350k','-bufsize','4200k','-g','96',output
      ],{windowsHide:true,timeout:240000})
    }catch(e){
      if(e.code==='ENOENT')throw Error('Укажи шлях до FFmpeg у .env і перезапусти сервер.')
      console.error(e.stderr?.slice(-350))
      throw Error('Не вдалося обробити відео. Вибери GIF, MP4 або WebM.')
    }
    const result=fs.readFileSync(output)
    checkVideo(result)
    return result
  }finally{fs.rmSync(folder,{recursive:true,force:true,maxRetries:3})}
}

export function movieLayout(src,out,encoded,files,sources){
  const movie=Buffer.from(encoded,'base64')
  checkVideo(movie)
  const file='panorama/videos/dotacraft.webm'
  fs.mkdirSync(path.join(out,'panorama/videos'),{recursive:true})
  fs.writeFileSync(path.join(out,file),movie)
  const xml=path.join(src,'panorama/layout/dashboard_background_manager.xml')
  fs.mkdirSync(path.dirname(xml),{recursive:true})
  fs.writeFileSync(xml,`<root>
  <styles>
    <include src="s2r://panorama/styles/dotastyles.vcss" />
    <include src="s2r://panorama/styles/dashboard_background_manager.vcss" />
  </styles>
  <DOTADashboardBackgroundManager>
    <MoviePanel id="DotaCraftMovie" src="s2r://${file}" repeat="true" autoplay="onload" hittest="false" />
  </DOTADashboardBackgroundManager>
</root>`)
  sources.push(xml)
  files.push(file,'panorama/layout/dashboard_background_manager.vxml_c')
}
