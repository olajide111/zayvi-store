import type {CSSProperties} from 'react';
import s from './photo-placeholder.module.css';

/** Sizes that match the theme rules for a real product photo, so a missing photo keeps the layout. */
const SIZES={
 premiumCinema:s.premiumCinema,premiumCompare:s.premiumCompare,premiumScene:s.premiumScene,premiumMuseCard:s.premiumMuseCard,
 premiumStory:s.premiumStory,premiumTile:s.premiumTile,premiumTileCompact:s.premiumTileCompact,showroomRail:s.showroomRail,showroomFocus:s.showroomFocus,
 fill:s.fill,
} as const;
export type PlaceholderSize=keyof typeof SIZES;

export function productInitials(name:string):string{
 const words=name.match(/[\p{L}\p{N}]+/gu)||[];
 return words.slice(0,2).map(word=>word[0]).join('').toLocaleUpperCase()||'?';
}

/**
 * Shown when a product has no photograph. A neutral block with the product's initials and plain text,
 * never a broken image, a stock photo or an invented picture.
 */
export default function ProductPhotoPlaceholder({name,size='fill',style}:{name:string;size?:PlaceholderSize;style?:CSSProperties}){
 return <div className={`${s.placeholder} ${SIZES[size]}`} role="img" aria-label={`${name}: no photo available`} style={style}>
  <span className={s.initials} aria-hidden="true">{productInitials(name)}</span>
  <span className={s.label} aria-hidden="true">No photo</span>
 </div>;
}
