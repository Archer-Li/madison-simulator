// Validates real seated character riders in HotdogVehicle:
// lazy creation only for occupied seats, local character wear() support,
// remote peer character sync, first-person local-seat hiding, and clean disposal.
import assert from 'node:assert/strict';
import * as T from 'three';
import {HotdogVehicle,HOTDOG_SEATS} from '../src/hotdog-vehicle.js';

const mockLight={
  u:{
    sun:{value:new T.Vector3(0,1,0)},
    sunCol:{value:new T.Color(1,1,1)},
    amb:{value:new T.Color(.5,.5,.5)},
    fog:{value:new T.Color(.7,.8,.9)},
    fogD:{value:0},
    time:{value:0},
  },
  visitors:new Map(),
};
const mockWorld={floor:()=>5.42};
const scene=new T.Scene();
const hd=new HotdogVehicle(scene,mockWorld,mockLight);

// 1. Empty vehicle should not fail when light.visitors is empty and should track seats cleanly.
const player={
  state:{mode:'walk',x:526.74,z:301.53,foot:5.42,yaw:145},
  hotdogSeat:0,
  hotdogView:'third',
  hotdogTravel:0,
  turn:0,
};
hd.update(player,.05,false,[],null);
assert.equal(hd.occupiedBy,null,'parked vehicle has no driver');
assert.equal(hd.riders.length,HOTDOG_SEATS.length,'one rider controller per seat');
assert.equal(hd.riders.every(r=>r.mesh===null),true,'no meshes created when parked');

// 2. Local character wear() and driving seat assignment.
hd.wear('m06');
assert.equal(hd.localCharacter,'m06','wear() updates localCharacter');
player.state.mode='hotdog';
player.hotdogSeat=0;
player.hotdogView='third';
const remotePass={
  id:'peer-2',
  seat:1,
  character:'f09',
  motion:{samples:[{mode:'hotdog',interior:0,x:526.74,z:301.53,y:5.42,yaw:145,character:'f09'}]},
};
hd.update(player,.05,false,[remotePass],null);
assert.equal(hd.occupiedBy,'local','local player is driver');
assert.equal(hd.driverCharacter,'m06','driver character matches local wear()');
assert.deepEqual(hd.passengerIds,['peer-2'],'remote passenger tracked');
assert.deepEqual(hd.passengerCharacters,['f09'],'remote passenger character tracked');

// 3. Remote driver + local passenger sync preserves remote driver character and
//    assigns multiple remote passengers without dropping passengerCharacters[0].
player.hotdogSeat=1;
player.hotdogView='first';
const remoteDriver={
  id:'peer-1',
  seat:0,
  character:'m17',
  motion:{samples:[{mode:'hotdog',interior:0,x:526.74,z:301.53,y:5.42,yaw:145,character:'m17'}]},
};
const remotePassA={
  id:'peer-3',
  seat:2,
  character:'f09',
  motion:{samples:[{mode:'hotdog',interior:0,x:526.74,z:301.53,y:5.42,yaw:145,character:'f09'}]},
};
const remotePassB={
  id:'peer-4',
  seat:3,
  character:'m06',
  motion:{samples:[{mode:'hotdog',interior:0,x:526.74,z:301.53,y:5.42,yaw:145,character:'m06'}]},
};
hd.update(player,.05,false,[remoteDriver,remotePassA,remotePassB],null);
assert.equal(hd.occupiedBy,'peer-1','remote peer is driver');
assert.equal(hd.driverCharacter,'m17','remote driver character synced from peer');
assert.equal(hd.riders[0].visible,true,'remote driver visible from passenger seat');
assert.equal(hd.riders[1].visible,false,'local passenger hidden in first-person view');
assert.equal(hd.riders[2].visible,true,'first remote passenger occupies seat 2');
assert.equal(hd.riders[3].visible,true,'second remote passenger occupies seat 3');
assert.equal(hd.riders[4].visible,false,'unused seat 4 stays hidden');

// 4. Clean disposal does not throw and resets visible state.
hd.dispose();
assert.equal(hd.riders.every(r=>r.visible===false),true,'dispose resets visible flag');
console.log('hotdog-riders ok');
