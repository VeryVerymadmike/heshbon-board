/* Recorded Hebrew voice. voiceClips(text) -> ['audio/xxxxxxxx.mp3', ...] or null when a line has no recording.
   A clip's name is the FNV-1a hash of its trimmed text. "נכון." and "הנה הפתרון." are clips of their own, played before the rest. */
(()=>{
const id=t=>{let h=0x811c9dc5;for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,0x01000193)}return(h>>>0).toString(16).padStart(8,'0')};
const have=()=>window.VOICE_IDS||(window.VOICE_IDS=new Set((window.VOICE_LIST||'').split(' ')));
const HEAD=['נכון.','הנה הפתרון.'];
window.voiceId=id;
window.voiceClips=(text,base='audio/')=>{
  const f=t=>have().has(id(t))?base+id(t)+'.mp3':null;
  const t=String(text).trim(),one=f(t);if(one)return[one];
  for(const h of HEAD)if(t.startsWith(h+' ')){const a=f(h),b=f(t.slice(h.length+1));if(a&&b)return[a,b]}
  return null};
})();
