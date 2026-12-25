// R1 funnel: first order/build/villager/winter, local only
const KEY='townplace-funnel-v1';
export function funnelMark(name){
  try{
    const d=JSON.parse(localStorage.getItem(KEY)||'{}');
    if(!d[name]){d[name]=Date.now();localStorage.setItem(KEY,JSON.stringify(d));}
    return d;
  }catch{return {};}
}
export function funnelRead(){try{return JSON.parse(localStorage.getItem(KEY)||'{}');}catch{return{};}}
