import fs from 'node:fs'
import {movieLayout} from './movie.mjs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

export function menuSources({menu,src,out,cache,pak,vrf}){
  const files=[],sources=[]
  const background=menu.photo
  const banners=menu.hideTop || menu.hideBottom
  if(!background&&!menu.movie&&!banners)return {files,sources}
  const base=path.join(cache,'menu')
  const manager='dashboard_background_manager',front='frontpage_contents'
  const original=name=>path.join(base,'panorama/styles',name+'.css')
  if(![manager,front].every(name=>fs.existsSync(original(name)))){
    if(!vrf)throw Error('Потрібен Source2Viewer-CLI')
    fs.mkdirSync(base,{recursive:true})
    execFileSync(vrf,['-i',pak,'-f',[manager,front].map(name=>'panorama/styles/'+name+'.vcss_c').join(','),'-d','-o',base],{windowsHide:true})
  }
  function style(name,extra){
    const file=path.join(src,'panorama/styles',name+'.css')
    fs.writeFileSync(file,fs.readFileSync(original(name),'utf8')+'\n'+extra)
    sources.push(file)
    files.push('panorama/styles/'+name+'.vcss_c')
  }
  if(menu.movie){
    style(manager,`
#DotaCraftMovie { width: 100%; height: 100%; visibility: collapse; }
.OnHomePage #DotaCraftMovie { visibility: visible; }
.OnHomePage DOTADashboardBackgroundManager:not(.HideDashboardBackground) .DashboardBackground.ActiveBackground { visibility: collapse; }`)
    movieLayout(src,out,menu.movie,files,sources)
  }else if(background){
    const data=Buffer.from(background,'base64')
    if(data.length<24 || data.length>10000000 || data.readUInt32BE(0)!==0x89504e47 || data.readUInt32BE(16)!==1920||data.readUInt32BE(20)!==1080)throw Error('Невірний формат фону')
    fs.writeFileSync(path.join(src,'panorama/images/dotacraft_home.png'),data)
    files.push('panorama/images/dotacraft_home_png.vtex_c')
    style(manager,`
.OnHomePage DOTADashboardBackgroundManager {
  background-image: url("file://{images}/dotacraft_home.png");
  background-size: cover;
  background-position: center center;
}
.OnHomePage DOTADashboardBackgroundManager:not(.HideDashboardBackground) .DashboardBackground.ActiveBackground {
  visibility: collapse;
}`)
  }
  if(banners)style(front,['Top','Bottom'].filter(k=>menu['hide'+k]).map(k=>
    'DOTAFrontpageContents .FrontpageCell.'+k+'Cell { visibility: collapse; }').join('\n'))
  return {files,sources}
}

