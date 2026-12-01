'use strict';

const Campus = (() => {
  const data = typeof CampusData==='undefined' ? require('./campus-data.js') : CampusData;
  const {nodes,segments,places}=data;
  const seeded=[];
  const types={blocked:'Blocked path or ramp','ramp-step':'Ramp ends at a step',step:'Step on the path',curb:'Missing curb cut',steep:'Steep ramp',surface:'Slippery or uneven surface',clearance:'Narrow path or doorway',other:'Other barrier'};
  const alwaysBlocking=new Set(['ramp-step','step','curb']);
  const segmentById=Object.fromEntries(segments.map(segment=>[segment.id,segment]));
  const adjacency=new Map();
  for(const edge of segments) {
    for(const [from,to] of [[edge.from,edge.to],[edge.to,edge.from]]) {
      if(!adjacency.has(from)) adjacency.set(from,[]);
      adjacency.get(from).push({edge,from,to});
    }
  }

  function shortest(start,end,allow) {
    if(!adjacency.has(start)||!adjacency.has(end)) return null;
    const distances=new Map([[start,0]]), previous=new Map(), current=new Set([start]);
    while(current.size) {
      let first, best=Infinity;
      for(const node of current) {
        const known=distances.get(node);
        if(known<best){first=node;best=known;}
      }
      if(first===end) {
        const steps=[];
        for(let id=end;id!==start;id=previous.get(id).from) steps.unshift(previous.get(id));
        return {distance:best,steps};
      }
      current.delete(first);
      for(const step of adjacency.get(first)) {
        if(!allow(step.edge)) continue;
        const distance=best+step.edge.metres;
        if(distance>=(distances.get(step.to)??Infinity)) continue;
        distances.set(step.to,distance);
        previous.set(step.to,step);
        current.add(step.to);
      }
    }
    return null;
  }

  function plan(start,end,gentle,hazards,checked=null) {
    const from=nodes[start]?.routeNode, to=nodes[end]?.routeNode;
    const blocked=new Set(hazards.filter(h=>h.severity==='blocking'||alwaysBlocking.has(h.type)).map(h=>h.segment));
    const steep=new Set(hazards.filter(h=>h.type==='steep').map(h=>h.segment));
    const cautioned=new Set(hazards.filter(h=>h.severity==='caution').map(h=>h.segment));
    const slopeOkay=edge=>!gentle || ((edge.slope==null || edge.slope>=12) && !steep.has(edge.id));
    const allowed=edge=>!edge.barrier && !blocked.has(edge.id) && slopeOkay(edge) && (!checked||checked.has(edge.id));
    const nominal=shortest(from,to,edge=>!edge.barrier);
    const route=shortest(from,to,allowed);
    const avoided=(nominal?.steps ?? []).map(step=>step.edge).filter(edge=>blocked.has(edge.id)||!slopeOkay(edge));
    const cautions=route?.steps.map(step=>step.edge).filter(edge=>(edge.slope!=null&&edge.slope<12)||cautioned.has(edge.id))??[];
    return {route,avoided,cautions,detour:route ? route.distance-(nominal?.distance??route.distance) : 0};
  }

  function segmentPin(segment) {
    const {points}=segment;
    const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]));
    let remaining=lengths.reduce((sum,length)=>sum+length,0)/2;
    for(let i=0;i<lengths.length;i++) {
      if(remaining<=lengths[i]&&lengths[i]) {
        const fraction=remaining/lengths[i];
        return points[i].map((value,axis)=>value+(points[i+1][axis]-value)*fraction);
      }
      remaining-=lengths[i];
    }
    return points[0];
  }

  return {nodes,places,segments,segmentById,seeded,types,alwaysBlocking,plan,segmentPin};
})();

if (typeof module !== 'undefined') module.exports = Campus;
