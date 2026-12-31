// Bridge the scene used by the live city to the native sky, terrain and
// lights. Keep the WebGL climate vector, season and sun direction authoritative.
import {Vector2,Vector4} from 'three';
import {drawCascades,shadowLayout,shadowUniforms} from './cascades.js';
import {skyUniforms} from './cloud-layers.js';
import {lampUniforms,updateLampGI} from './lamp-gi.js';
import {LampAtlas,lampShadowUniforms} from './lamp-shadows.js';
import {windUniforms,windAt} from './wind.js';
import {cruiseWind} from './sailing-rules.js';

export function nativeEnvironment(game){
  const {light}=game,u=light.u;
  Object.assign(u,shadowUniforms(),skyUniforms(),lampUniforms(),lampShadowUniforms(),windUniforms(),{
    celestialDir:{value:light.sun.clone()},dayHour:{value:9},cloudCover:{value:0},precipitation:{value:new Vector2()},
    twilight:{value:0},weatherTime:{value:0},clearSky:{value:1},lampCount:{value:0},
    pathLights:{value:Array.from({length:8},()=>new Vector4())}
  });
  game.lampAtlas=new LampAtlas(game.compact);
}

// Light.setQuality replaces the render target. WebGPU owns the actual
// depth texture, and uses the target's scissor and viewport as the tile key.
export function updateEnvironment(game){
  const {light,camera,settings,time,outlook}=game,{u,target}=light;
  if(game.native.sunTarget!==target){
    const {width,height,tiles}=shadowLayout(game.q,game.native.capabilities.maxTextureSize);
    target.setSize(width,height);
    tiles.forEach((t,i)=>u.cascadeTile.value[i].set(...t));
    game.native.sunTarget=target;light.last=null
  }
  const climate=u.climate.value;
  u.celestialDir.value.copy(light.sun);
  u.cloudCover.value=climate.x;u.twilight.value=climate.y;
  u.dayHour.value=Number.isFinite(settings.hour)?settings.hour:climate.y>.5?22:light.afternoon?17:9;
  u.clearSky.value=1-climate.x;u.weatherTime.value=time;
  u.precipitation.value.set(+(outlook?.falling==='rain'),+(outlook?.falling==='snow'));
  const eye=camera.position;
  const w=game.wind=windAt(time,eye.x,eye.z,game.wind),scale=settings.reduce?0:1/cruiseWind;
  u.plantWind.value.set(w.x*scale,w.z*scale,w.speed*scale);
  light.lampEye=eye;
  const lamps=game.nightLights?.still;
  let count=0;
  if(!game.interior&&climate.y>.01&&lamps)for(const [x,y,z,,,gain] of lamps){
    if(count===8||Math.hypot(x-eye.x,z-eye.z)>65)break;
    u.pathLights.value[count++].set(x,y,z,gain*climate.y)
  }
  u.lampCount.value=count;
  updateLampGI(game)
}

export function nativeShadows(game,pos,force){
  drawCascades(game.light,game.scene,pos,force);
  game.lampAtlas.update(game.light,game.scene,game.time)
}
