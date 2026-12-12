/** Hammy "Steps H" mark. Original drawing; decorative when next to the wordmark. */
export default function HammyMark({size=40}:{size?:number}){
 return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="-4 -4 108 108" fill="currentColor"><rect x="0" y="0" width="22" height="100" rx="3"/><rect x="78" y="0" width="22" height="100" rx="3"/><path d="M22 52h28v-22h28v22v22H22z"/></svg>;
}
