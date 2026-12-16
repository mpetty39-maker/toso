/* Toso rules engine: shared by the server (authoritative) and the browser (display + legal-move hints). */
(function(root){
// ---------- Card data ----------
const COLORS=[['Green','#2f9e4f'],['Yellow','#f1c21b'],['Red','#d63a3a'],['Light blue','#5fc4ee'],['Dark purple','#5b2b86']];
const HEX=Object.fromEntries(COLORS);
const CN=COLORS.map(c=>c[0]);
const SH=['Square','Circle','Triangle','Rectangle','Skinny diamond'];
const LAY={A:[1,0,0,1],B:[1,0,1,0],C:[1,0,2,0],D:[1,1,2,0],E:[2,3,0,0],F:[1,1,0,0],G:[2,0,0,0],H:[1,1,1,1],W:[1,0,1,0]};
const CARDS=[];
CN.forEach((c,ci)=>SH.forEach((s,si)=>CARDS.push({id:CARDS.length,color:c,shape:s,wild:null,layout:'ABCDE'[(ci+si)%5]})));
CN.forEach((c,i)=>CARDS.push({id:CARDS.length,color:c,shape:SH[i],wild:null,layout:'G'}));
CN.forEach((c,i)=>CARDS.push({id:CARDS.length,color:c,shape:SH[(i+2)%5],wild:null,layout:'H'}));
CARDS.push({id:CARDS.length,color:null,shape:null,wild:'color',layout:'W'});
CARDS.push({id:CARDS.length,color:null,shape:null,wild:'shape',layout:'W'});
const TK=[...CN.map(c=>'color:'+c),...SH.map(s=>'shape:'+s)];

// ---------- Engine ----------
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const cname=id=>{const c=CARDS[id];if(c.wild)return c.wild==='color'?'Color wild':'Shape wild';if(c.color&&c.shape)return c.color+' '+c.shape;return c.color?c.color+' (color only)':c.shape+' (shape only)'};
const dots=(v,side)=>LAY[CARDS[v.id].layout][(side-v.rot+4)%4];
const nbrs=i=>{const r=i>>2,c=i&3,o=[];if(r>0)o.push(i-4);if(r<3)o.push(i+4);if(c>0)o.push(i-1);if(c<3)o.push(i+1);return o};
const effC=e=>{const c=CARDS[e.id];return c.color||(c.wild==='color'?e.as:null)};
const effS=e=>{const c=CARDS[e.id];return c.shape||(c.wild==='shape'?e.as:null)};
const hcount=(S,p,t,v)=>S.houses[p].filter(e=>(t==='color'?effC(e):effS(e))===v).length;
const split=k=>{const i=k.indexOf(':');return[k.slice(0,i),k.slice(i+1)]};
function tokenValue(V,key){
  const[t,val]=split(key);
  const m=i=>{const v=V[i];if(!v)return false;const c=CARDS[v.id];return t==='color'?(c.color===val||c.wild==='color'):(c.shape===val||c.wild==='shape')};
  const real=i=>{const c=CARDS[V[i].id];return t==='color'?c.color===val:c.shape===val};
  const seen=Array(16).fill(false);let best=0;
  for(let s=0;s<16;s++){
    if(seen[s]||!m(s))continue;
    const comp=[],q=[s];seen[s]=true;
    while(q.length){const i=q.pop();comp.push(i);for(const j of nbrs(i))if(!seen[j]&&m(j)){seen[j]=true;q.push(j)}}
    if(!comp.some(real))continue;
    const inC=new Set(comp);let v=0;
    for(const i of comp){
      if((i&3)<3&&inC.has(i+1))v+=dots(V[i],1)+dots(V[i+1],3);
      if(i<12&&inC.has(i+4))v+=dots(V[i],2)+dots(V[i+4],0);
    }
    best=Math.max(best,v);
  }
  return best;
}
const score=(S,p)=>TK.reduce((a,k)=>a+(S.tokens[k]===p?tokenValue(S.village,k):0),0);
const tcount=(S,p)=>TK.filter(k=>S.tokens[k]===p).length;
const log=(S,msg,cls)=>{if(!S.sim)S.log.unshift({msg,cls})};
const canDraw=(S,p)=>(S.step===1||S.hands[p].length<6)&&(S.deck.length+S.faceUp.length)>0;
const legalCells=S=>S.village.every(Boolean)?[]:[...Array(16).keys()].filter(i=>!S.village[i]&&nbrs(i).some(j=>S.village[j]));
function houseOpts(S,p,id){
  const c=CARDS[id];if(!c.wild)return[null];
  return[...new Set(S.houses[p].map(e=>c.wild==='color'?effC(e):effS(e)).filter(Boolean))];
}
function legalMoves(S,p){
  const cells=legalCells(S),out=[];
  for(const id of S.hands[p]){
    const rots=['B','W'].includes(CARDS[id].layout)?[0,1]:[0,1,2,3];
    for(const cell of cells)for(const rot of rots)out.push({type:'village',id,cell,rot});
    for(const as of houseOpts(S,p,id))out.push({type:'house',id,as});
  }
  return out;
}
const hasPlay=(S,p)=>S.hands[p].some(id=>!CARDS[id].wild)||legalMoves(S,p).length>0;
function trigger(S,reason){
  if(S.endTrigger)return;
  S.endTrigger={by:S.current,reason};
  const second=S.names[1-S.first];
  log(S,`End triggered: ${reason}. `+(S.current===S.first?`${S.names[S.current]} finishes this turn, then ${second} gets a final turn.`:`The game ends after this turn.`),'end');
}
function doPlay(S,p,m){
  S.hands[p]=S.hands[p].filter(x=>x!==m.id);
  if(m.type==='village'){
    S.village[m.cell]={id:m.id,rot:m.rot};S.lastCell=m.cell;
    log(S,`${S.names[p]} played ${cname(m.id)} to the Village (row ${(m.cell>>2)+1}, col ${(m.cell&3)+1}).`);
    if(S.village.every(Boolean))trigger(S,'the Village is full');
  }else{
    const e={id:m.id,as:m.as||null};S.houses[p].push(e);
    log(S,`${S.names[p]} played ${cname(m.id)}${e.as?' as '+e.as:''} to their House.`);
    for(const[t,v]of[['shape',effS(e)],['color',effC(e)]]){
      if(!v)continue;const k=t+':'+v;
      if(hcount(S,p,t,v)>hcount(S,1-p,t,v)&&S.tokens[k]!==p){
        const prev=S.tokens[k];S.tokens[k]=p;
        log(S,`${S.names[p]} takes the ${v} token${prev===null?'':' from '+S.names[prev]}.`);
      }
    }
    if(tcount(S,p)>=7)trigger(S,`${S.names[p]} has 7 dominance tokens`);
  }
}
function beginTurn(S){
  S.step=1;S.turn++;
  log(S,`Turn ${S.turn}: ${S.names[S.current]}`,'turn');
  if(S.deck.length===0)trigger(S,`${S.names[S.current]} can't draw from the deck`);
  normalize(S);
}
function normalize(S){
  for(let g=0;g<4&&S.phase==='play';g++){
    const p=S.current;
    if(S.step===1&&!canDraw(S,p)){log(S,`No cards left to draw.`);S.step=2;continue}
    if(S.step===2&&!canDraw(S,p)&&!hasPlay(S,p)){S.step=3;continue}
    if(S.step===3&&!hasPlay(S,p)){log(S,`${S.names[p]} has no legal play.`);endTurn(S);return}
    return;
  }
}
function endTurn(S){
  while(S.faceUp.length<2){if(S.deck.length)S.faceUp.push(S.deck.pop());else{trigger(S,'the face-up row can\'t be refilled');break}}
  if(S.endTrigger&&S.current!==S.first){finish(S);return}
  S.current=1-S.current;beginTurn(S);
}
function finish(S){
  const sc=[score(S,0),score(S,1)],tk=[tcount(S,0),tcount(S,1)];let w,why;
  if(sc[0]!==sc[1]){w=sc[0]>sc[1]?0:1;why='higher score'}
  else if(tk[0]!==tk[1]){w=tk[0]<tk[1]?0:1;why='tied on points, fewer dominance tokens'}
  else{w=1-S.first;why='full tie, so the second player wins'}
  S.phase='over';S.result={sc,tk,w,why};
  log(S,`Game over. ${S.names[w]} wins ${sc[w]} to ${sc[1-w]} (${why}).`,'end');
}
function act(S,a){
  const p=S.current;
  if(a.kind==='draw'){
    let id;
    if(a.src==='deck'){id=S.deck.pop();log(S,`${S.names[p]} drew from the deck.`)}
    else{id=S.faceUp.splice(a.src,1)[0];log(S,`${S.names[p]} took the face-up ${cname(id)}.`)}
    S.hands[p].push(id);
  }else doPlay(S,p,a.move);
  if(S.step===3)endTurn(S);else{S.step++;normalize(S)}
}
function newState(names,first){
  const deck=shuffle(CARDS.filter(c=>!c.wild).map(c=>c.id)),w=shuffle(CARDS.filter(c=>c.wild).map(c=>c.id));
  const hands=[[],[]];hands[first]=deck.splice(0,5);hands[1-first]=deck.splice(0,6);
  hands[0].push(w[0]);hands[1].push(w[1]);
  const tokens={};TK.forEach(k=>tokens[k]=null);
  return{first,current:first,phase:'opening',step:0,turn:0,deck,faceUp:deck.splice(0,2),hands,houses:[[],[]],village:Array(16).fill(null),tokens,endTrigger:null,picks:[null,null],log:[],names,lastCell:null,result:null};
}
function resolveOpening(S){
  const f=S.first,o=1-f;
  S.village[5]=S.picks[f];S.village[10]=S.picks[o];
  for(const p of[0,1])S.hands[p]=S.hands[p].filter(x=>x!==S.picks[p].id);
  log(S,`Opening: ${S.names[f]} revealed ${cname(S.picks[f].id)}, ${S.names[o]} revealed ${cname(S.picks[o].id)}.`);
  S.phase='play';beginTurn(S);
}


const api={CARDS,LAY,CN,SH,HEX,TK,cname,split,dots,nbrs,effC,effS,hcount,tokenValue,score,tcount,canDraw,legalCells,houseOpts,legalMoves,hasPlay,newState,resolveOpening,act,log};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TosoEngine=api;
})(this);
