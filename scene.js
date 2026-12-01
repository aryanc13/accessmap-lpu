'use strict';

const CampusScene = (() => {
  const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
  const geography=typeof CampusData==='undefined' ? require('./campus-data.js') : CampusData;
  const home = { x:geography.width/2, y:geography.height/2, yaw:.71, pitch:.85, distance:1260, offset:4 };
  const ground = (x,y,above=0) => [x,y,above];
  const roofs = ['#bb917e','#beaa9b','#aaa0b9','#c9b999','#9faea0','#b57c77'];
  const frameBounds=geography.boundaries.flat().reduce((bounds,[x,y])=>{
    const dx=x-home.x,dy=y-home.y;
    const along=dx*Math.sin(home.yaw)+dy*Math.cos(home.yaw);
    const relative=home.distance/(home.distance-along*Math.cos(home.pitch));
    const u=(dx*Math.cos(home.yaw)-dy*Math.sin(home.yaw))*relative;
    const v=along*Math.sin(home.pitch)*relative;
    return [Math.min(bounds[0],u),Math.min(bounds[1],v),Math.max(bounds[2],u),Math.max(bounds[3],v)];
  },[Infinity,Infinity,-Infinity,-Infinity]);

  function projection(width,height,camera) {
    const yawSin = Math.sin(camera.yaw), yawCos = Math.cos(camera.yaw);
    const pitchSin = Math.sin(camera.pitch), pitchCos = Math.cos(camera.pitch);
    const [minX,minY,maxX,maxY]=frameBounds;
    const fit=Math.max(.1,Math.min((width-54)/(maxX-minX),(height-91)/(maxY-minY)));
    const focal=fit*home.distance;
    const screenX=width/2-(minX+maxX)*fit/2;
    const screenY=height/2+19-(minY+maxY)*fit/2;
    return ([x,y,z]) => {
      const dx=x-camera.x, dy=y-camera.y, dz=z-2;
      const lateral=dx*yawCos-dy*yawSin;
      const along=dx*yawSin+dy*yawCos;
      const depth=camera.distance-along*pitchCos-dz*pitchSin;
      const scale=focal/Math.max(45,depth);
      return { x:screenX+lateral*scale, y:screenY+camera.offset+(along*pitchSin-dz*pitchCos)*scale, depth, scale };
    };
  }

  function makeTrack(route) {
    if (!route?.steps.length) return null;
    const pieces = [];
    let travelled = 0;
    for (const step of route.steps) {
      const points = step.from===step.edge.from ? step.edge.points : [...step.edge.points].reverse();
      const parts = points.slice(1).map((to,index) => {
        const from = points[index];
        return {from,to,units:Math.hypot(to[0]-from[0],to[1]-from[1])};
      }).filter(part => part.units>0);
      const units = parts.reduce((sum,part) => sum+part.units,0);
      for (const part of parts) {
        const distance=step.edge.metres * part.units / units;
        pieces.push({...part,start:travelled,end:travelled+distance,edge:step.edge});
        travelled+=distance;
      }
    }
    if (!pieces.length) return null;
    return { pieces, distance:route.distance };
  }

  function pointOnTrack(track,progress) {
    if (!track) return null;
    const distance=clamp(progress,0,1)*track.distance;
    const part=track.pieces.find(piece => piece.end>distance) ?? track.pieces.at(-1);
    const fraction=clamp((distance-part.start)/(part.end-part.start),0,1);
    return {
      x:part.from[0]+(part.to[0]-part.from[0])*fraction,
      y:part.from[1]+(part.to[1]-part.from[1])*fraction,
      angle:Math.atan2(part.to[1]-part.from[1],part.to[0]-part.from[0]),
      distance, edge:part.edge
    };
  }

  function pointsUntil(track,progress) {
    if(!track || progress<=0) return [];
    const endpoint=pointOnTrack(track,progress);
    const points=[track.pieces[0].from];
    for(const part of track.pieces) {
      if(part.end>=endpoint.distance) break;
      points.push(part.to);
    }
    points.push([endpoint.x,endpoint.y]);
    return points;
  }

  function ease(progress) {
    const p=clamp(progress,0,1);
    return p*p*(3-2*p);
  }

  function createCover(layout) {
    // Rotate the mapped footprints to fit the horizontal cover plate.
    const angle=.79;
    const compression=.47;
    const turn=([x,y])=>[x*Math.cos(angle)+y*Math.sin(angle),-x*Math.sin(angle)+y*Math.cos(angle)];
    const boundary=layout.boundaries.map(points=>points.map(turn));
    const grounds=layout.land.map(({kind,points})=>({kind,points:points.map(turn)}));
    const roads=layout.streets.map(({kind,points})=>({kind,points:points.map(turn)}));
    const buildings=layout.buildings.map(({points,height})=>({points:points.map(turn),height}));
    const [minX,minY,maxX,maxY]=boundary.flat().reduce(([left,top,right,bottom],[x,y])=>[
      Math.min(left,x),Math.min(top,y),Math.max(right,x),Math.max(bottom,y)
    ],[Infinity,Infinity,-Infinity,-Infinity]);
    buildings.sort((a,b)=>a.points[0][1]-b.points[0][1]);

    return (context,width,height) => {
      const scale=Math.min((width-34)/(maxX-minX),(height-20)/((maxY-minY)*compression));
      if(scale<=0) return;
      const centerX=(minX+maxX)/2, centerY=(minY+maxY)/2;
      const drawShape=(points,fill,stroke,lineWidth,raise=0,closed=true) => {
        context.beginPath();
        points.forEach(([x,y],index)=>{
          const u=width*.5+(x-centerX)*scale;
          const v=height*.52+(y-centerY)*scale*compression-raise*scale;
          if(index) context.lineTo(u,v);
          else context.moveTo(u,v);
        });
        if(closed) context.closePath();
        if(fill) { context.fillStyle=fill; context.fill(); }
        context.strokeStyle=stroke;
        context.lineWidth=lineWidth;
        context.stroke();
      };
      context.clearRect(0,0,width,height);
      context.fillStyle='#9d7885';
      for(let x=5;x<width;x+=12) for(let y=6;y<height;y+=12) context.fillRect(x,y,1,1);
      boundary.forEach(points=>drawShape(points,'#62434f','#d9a992',1));
      grounds.forEach(({kind,points})=>drawShape(points,kind==='water'?'#80a298':'#786754','#b28d77',.5));
      roads.forEach(({kind,points})=>{
        const color=kind==='highway'?'#f0be91':kind==='road'?'#c78f79':'#99717c';
        drawShape(points,null,color,kind==='highway'?1.6:.55,0,false);
      });
      buildings.forEach(({points,height},index)=>{
        const rise=Math.min(18,height)*.55;
        drawShape(points,'#473140','#473140',.5,rise-4);
        drawShape(points,index%7===0?'#edbd9b':roofs[index%roofs.length],'#593d51',.5,rise);
      });
    };
  }

  function createScene(layout) {
    const {boundaries,land,buildings,streets,rail,segments,segmentPin} = layout;
    const blocks = buildings.map(({points,height},index) => {
      const base=points.map(([x,y])=>ground(x,y));
      const roof=points.map(([x,y])=>ground(x,y,height));
      return {index,roof,base};
    });
    const surfaces=boundaries.map(points=>points.map(([x,y])=>ground(x,y)));
    const landscape=land.map(({kind,points})=>({kind,points:points.map(([x,y])=>ground(x,y,.4))}));
    const pathLines = segments.map(edge => ({edge,points:edge.points.map(([x,y]) => ground(x,y,1.4))}));
    const segmentIndex = new Map(pathLines.map(line => [line.edge.id,line]));
    const dimStreets=streets.map(({kind,points})=>({kind,points:points.map(([x,y])=>ground(x,y,.9))}));

    function draw(context,width,height,camera,state) {
      const project = projection(width,height,camera);
      const mapPoint = (x,y,above=0) => project(ground(x,y,above));
      const trace = (points,close=false) => {
        context.beginPath();
        points.forEach((point,index) => index ? context.lineTo(point.x,point.y) : context.moveTo(point.x,point.y));
        if (close) context.closePath();
      };
      const poly = (points,fill,stroke,lineWidth=1) => {
        trace(points,true);
        if (fill) { context.fillStyle=fill; context.fill(); }
        if (stroke) { context.strokeStyle=stroke; context.lineWidth=lineWidth; context.stroke(); }
      };
      const line = (points,color,lineWidth,dashes=[]) => {
        trace(points);
        context.lineWidth=lineWidth;
        context.strokeStyle=color;
        context.setLineDash(dashes);
        context.stroke();
        context.setLineDash([]);
      };
      const worldLine = (points,...style) => line(points.map(project),...style);
      const ellipse = (point,radius,fill,outline) => {
        context.beginPath(); context.arc(point.x,point.y,radius,0,Math.PI*2);
        if (fill) { context.fillStyle=fill; context.fill(); }
        if (outline) { context.lineWidth=1; context.strokeStyle=outline; context.stroke(); }
      };

      context.lineCap='round'; context.lineJoin='round';
      for (let coord=-360; coord<=1250; coord+=63) {
        worldLine([[coord,-390,-12],[coord,1090,-12]],'#66587060',.6);
        worldLine([[-390,coord,-12],[1090,coord,-12]],'#66587060',.6);
      }
      surfaces.forEach(points => poly(points.map(([x,y])=>mapPoint(x,y,-8)),'#181622','#67596c',1));
      surfaces.forEach(points => poly(points.map(project),'#383a46','#a093a1',1.1));
      landscape.forEach(({kind,points})=>poly(points.map(project),kind==='water'?'#425e6c':kind==='pitch'?'#65705b':'#535f53','#879184',.6));
      for (const {kind,points} of dimStreets) {
        if(kind==='highway') {worldLine(points,'#201d2b',6);worldLine(points,'#daa077',2.35);}
        else if(kind==='road') worldLine(points,'#928b9b',1.55);
        else worldLine(points,'#8d8591',.7);
      }
      rail.forEach(points=>worldLine(points.map(([x,y])=>ground(x,y,1)),'#b795b2',1,[3,4]));

      const faces = [];
      function addFace(points,fill,stroke) {
        const depth=points.reduce((mean,p) => mean+p.depth/points.length,0);
        faces.push({points,depth,fill,stroke});
      }
      blocks.forEach(block => {
        const upper=block.roof.map(project), lower=block.base.map(project);
        // The camera looks toward the outside of at most two vertical faces.
        const bounds=upper.reduce((out,p)=>[Math.min(out[0],p.x),Math.min(out[1],p.y),Math.max(out[2],p.x),Math.max(out[3],p.y)],[Infinity,Infinity,-Infinity,-Infinity]);
        if(bounds[0]>width+25||bounds[2]<-25||bounds[1]>height+25||bounds[3]<-25) return;
        for (let edge=0; edge<upper.length; edge++) {
          const next=(edge+1)%upper.length;
          const a=upper[edge], b=upper[next], c=lower[next];
          if ((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>=0) continue;
          addFace([a,b,c,lower[edge]],edge%2===0?'#63536b':'#766275','#41394e');
        }
        addFace(upper,roofs[block.index%roofs.length],'#e6cbbb');
      });
      faces.sort((a,b) => b.depth-a.depth).forEach(face => {
        poly(face.points,face.fill,face.stroke,.52);
      });

      const previous=pointsUntil(state.previousTrack??makeTrack(state.previous),1);
      if(previous.length>1) worldLine(previous.map(([x,y])=>ground(x,y,3.4)),'#ebc6f2',3,[4,5]);
      for (const hazard of state.hazards) {
        const edgeLine=segmentIndex.get(hazard.segment);
        if (!edgeLine) continue;
        const blocked=hazard.severity==='blocking';
        worldLine(edgeLine.points,blocked ? '#ff9b87':'#e5b65c',hazard.simulated ? 5 : 2.65,[5,6]);
        if (hazard.simulated) {
          const [x,y]=segmentPin(edgeLine.edge);
          const makeRing=radius=>Array.from({length:43},(_,i) => { const theta=i/42*Math.PI*2; return ground(x+Math.cos(theta)*radius,y+Math.sin(theta)*radius,2); });
          if (state.impact!=null) {
            context.save();
            for(const delay of [0,.2,.4]) {
              if(state.impact<delay) continue;
              const spread=(state.impact-delay)/(1-delay);
              context.globalAlpha=(1-spread)*.9;
              poly(makeRing(16+spread*103).map(project),spread<.2?'#ff876c22':null,'#ffad83',2.1);
            }
            context.restore();
          }
          const ring=makeRing(22);
          poly(ring.map(project),'#fe8a5328','#ffa57e',1.5);
        }
      }
      const reveal=state.reveal??1;
      const tracePoints=pointsUntil(state.track??makeTrack(state.route),reveal).map(([x,y])=>ground(x,y,3.4));
      if(tracePoints.length>1) {
        const drawnPath=tracePoints.map(project);
        line(drawnPath,'#211e2b',7.3);
        line(drawnPath,'#ffe084',4.2);
        if(reveal<1) {
          const tip=drawnPath.at(-1);
          ellipse(tip,8,'#241e35','#ffe084');
          ellipse(tip,4,'#ffe084');
        }
      }
      if (state.traveller && state.track) {
        const elapsed=state.traveller.distance;
        for (const piece of state.track.pieces) {
          if (elapsed<=piece.start) break;
          const end=elapsed>=piece.end ? piece.to : [state.traveller.x,state.traveller.y];
          worldLine([piece.from,end].map(([x,y])=>ground(x,y,3.4)),'#fff1bc',4);
        }
      }
      if (state.track) {
        for (let distance=42; distance<state.track.distance*reveal-16; distance+=60) {
          const point=pointOnTrack(state.track,distance/state.track.distance);
          const {x,y,angle} = point;
          const position = mapPoint(x,y,3.4);
          const span=mapPoint(x+Math.cos(angle)*8,y+Math.sin(angle)*8,3.4);
          if (position.scale<.47) continue;
          const theta=Math.atan2(span.y-position.y,span.x-position.x);
          const arrow=(len,direction) => ({x:position.x+Math.cos(theta+direction)*len,y:position.y+Math.sin(theta+direction)*len});
          line([arrow(5,2.5),arrow(3,0),arrow(5,-2.5)],'#493223',1.5);
        }
      }
      if (state.traveller) {
        const {x,y} = state.traveller;
        const anchor=mapPoint(x,y,5), dot=mapPoint(x,y,25);
        line([anchor,dot],'#ffe084',1.8);
        ellipse(anchor,5.5,'#fff0ad65','#ffe084');
        ellipse(dot,14,'#dfbe8535','#ffe08485');
        ellipse(dot,9.5,'#ffedab','#382237');
        ellipse({x:dot.x+1.4,y:dot.y-4.4},1.4,'#382237');
        context.beginPath();
        context.arc(dot.x-1.5,dot.y+2.1,3.6,0,Math.PI*1.6);
        context.strokeStyle='#382237'; context.lineWidth=1.25; context.stroke();
        line([{x:dot.x+.7,y:dot.y-2},{x:dot.x+.2,y:dot.y+.8},{x:dot.x+3.5,y:dot.y+.8},{x:dot.x+4.8,y:dot.y+3.5}],'#382237',1.25);
      }
      return mapPoint;
    }
    return {draw};
  }

  return {home,clamp,ease,projection,makeTrack,pointOnTrack,pointsUntil,createScene,createCover};
})();

if (typeof module !== 'undefined') module.exports=CampusScene;
